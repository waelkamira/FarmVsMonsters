import path from "node:path";
import { resolvePlantSpriteMetadata } from "./spriteSheetGrid.mjs";
import { normalizeStudioIdentity } from "./studioAssetIdentity.mjs";

function manifestEntries(source) {
  return [
    ...(Array.isArray(source?.assets) ? source.assets : []),
    ...(Array.isArray(source?.plants) ? source.plants.map((asset) => ({ ...asset, group: "plants" })) : []),
    ...Object.entries(source?.groups || {}).flatMap(([group, items]) =>
      (Array.isArray(items) ? items : []).map((asset) => ({ ...asset, group }))
    )
  ];
}

function idFromUrl(url) {
  return path.basename(url || "").replace(/\.[^.]+$/, "").toLowerCase()
    .replace(/-[a-f0-9]{64}$/i, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function deletedIdSet(registry) {
  return new Set((Array.isArray(registry?.deletedAssetIds) ? registry.deletedAssetIds : [])
    .map((entry) => normalizeStudioIdentity(typeof entry === "string" ? entry : entry?.id))
    .filter(Boolean));
}

/** Import missing manifest/catalog plants without mutating existing records. */
export function importManifestPlants(registry, manifest, catalog, now = new Date().toISOString()) {
  const next = { ...(registry || {}), version: registry?.version || 1, assets: [...(registry?.assets || [])] };
  const known = new Set(next.assets.map((asset) => normalizeStudioIdentity(asset.id)));
  const deleted = deletedIdSet(next);
  const catalogItems = Array.isArray(catalog?.plants) ? catalog.plants : [];
  const catalogPlants = new Map(catalogItems.map((plant) => [plant.id, plant]));
  const catalogByPath = new Map(catalogItems.filter((plant) => plant?.path).map((plant) => [plant.path, plant]));
  const tombstones = Array.isArray(next.deletedAssetIds) ? next.deletedAssetIds : [];
  const tombstonesByPath = new Map(tombstones.filter((entry) => typeof entry === "object" && entry?.path).map((entry) => [entry.path, entry]));
  const candidates = new Map();

  for (const source of [...manifestEntries(manifest), ...manifestEntries(catalog)]) {
    if (source?.group !== "plants" && !source?.path?.startsWith("/assets/plants/")) continue;
    const url = source.url || source.path;
    if (typeof url !== "string" || !url.startsWith("/assets/plants/") || /-bomb(?:-|\.)/i.test(url)) continue;
    const publishedRecord = catalogByPath.get(url);
    const tombstone = tombstonesByPath.get(url);
    const id = publishedRecord?.id || tombstone?.id || idFromUrl(url);
    if (id && !candidates.has(id)) candidates.set(id, { ...source, url, publishedRecord, tombstoned: Boolean(tombstone) });
  }

  let imported = 0;
  for (const [id, source] of candidates) {
    if (known.has(normalizeStudioIdentity(id)) || deleted.has(normalizeStudioIdentity(id)) || source.tombstoned) continue;
    const published = source.publishedRecord || catalogPlants.get(id);
    const metadata = resolvePlantSpriteMetadata(source, published);
    next.assets.push({
      ...(published || {}),
      ...source,
      id,
      type: "plant",
      name: published?.name || id,
      filename: path.basename(source.url),
      path: source.url,
      ...metadata,
      status: published ? "published" : "draft",
      createdAt: published?.publishedAt || now,
      updatedAt: now
    });
    known.add(normalizeStudioIdentity(id));
    imported += 1;
  }
  return { registry: next, imported, skippedDeleted: [...candidates.keys()].filter((id) => deleted.has(normalizeStudioIdentity(id))) };
}

/** Import missing manifest/catalog monsters without mutating existing records. */
export function importManifestMonsters(registry, manifest, catalog, now = new Date().toISOString()) {
  const next = { ...(registry || {}), version: registry?.version || 1, assets: [...(registry?.assets || [])] };
  const known = new Set(next.assets.map((asset) => normalizeStudioIdentity(asset.id)));
  const deleted = deletedIdSet(next);
  const catalogItems = Array.isArray(catalog?.monsters) ? catalog.monsters : [];
  const catalogById = new Map(catalogItems.map((monster) => [monster.id, monster]));
  const catalogByPath = new Map(catalogItems.filter((monster) => monster?.path).map((monster) => [monster.path, monster]));
  const tombstones = Array.isArray(next.deletedAssetIds) ? next.deletedAssetIds : [];
  const tombstonesByPath = new Map(tombstones.filter((entry) => typeof entry === "object" && entry?.path).map((entry) => [entry.path, entry]));
  const candidates = new Map();

  for (const source of [...manifestEntries(manifest), ...manifestEntries(catalog)]) {
    if (source?.group !== "monsters" && !source?.path?.startsWith("/assets/monsters/")) continue;
    const url = source.url || source.path;
    if (typeof url !== "string" || !url.startsWith("/assets/monsters/")) continue;
    const publishedRecord = catalogByPath.get(url);
    const tombstone = tombstonesByPath.get(url);
    const id = publishedRecord?.id || tombstone?.id || idFromUrl(url);
    if (id && !candidates.has(id)) candidates.set(id, { ...source, url, publishedRecord, tombstoned: Boolean(tombstone) });
  }

  let imported = 0;
  for (const [id, source] of candidates) {
    if (known.has(normalizeStudioIdentity(id)) || deleted.has(normalizeStudioIdentity(id)) || source.tombstoned) continue;
    const published = source.publishedRecord || catalogById.get(id);
    const metadata = resolvePlantSpriteMetadata(source, published);
    next.assets.push({
      ...(published || {}),
      ...source,
      id,
      type: "monster",
      name: published?.name || id,
      filename: path.basename(source.url),
      path: source.url,
      ...metadata,
      status: published ? "published" : "draft",
      createdAt: published?.publishedAt || now,
      updatedAt: now
    });
    known.add(normalizeStudioIdentity(id));
    imported += 1;
  }
  return { registry: next, imported, skippedDeleted: [...candidates.keys()].filter((id) => deleted.has(normalizeStudioIdentity(id))) };
}


/** Register the built-in farmer as one character backed by its existing split animation sheets. */
export function importManifestFarmers(registry, manifest, now = new Date().toISOString()) {
  const next = { ...(registry || {}), version: registry?.version || 1, assets: [...(registry?.assets || [])] };
  const id = "farmer-default";
  const identity = normalizeStudioIdentity(id);
  const known = new Set(next.assets.map((asset) => normalizeStudioIdentity(asset.id)));
  const deleted = deletedIdSet(next);
  const tombstones = Array.isArray(next.deletedAssetIds) ? next.deletedAssetIds : [];
  const tombstonedPaths = new Set(tombstones.filter((entry) => typeof entry === "object" && entry?.path).map((entry) => entry.path));
  if (known.has(identity)) return { registry: next, imported: 0, skippedDeleted: [] };
  const requiredStates = ["idle", "run", "walk", "jump", "plant", "collect", "uproot", "attack", "hit", "death"];
  const entries = manifestEntries(manifest).filter((entry) => entry?.group === "characters/farmer");
  const sheets = Object.fromEntries(entries.map((entry) => {
    const state = String(entry.key || "").replace(/^farmer-/, "");
    return [state, { path: entry.url || entry.path, frameConfig: entry.frameConfig, width: entry.width, height: entry.height }];
  }).filter(([state, sheet]) => requiredStates.includes(state) && typeof sheet.path === "string" &&
    sheet.path.startsWith("/assets/characters/farmer/") &&
    Number(sheet.frameConfig?.frameWidth) > 0 && Number(sheet.frameConfig?.frameHeight) > 0));
  if (deleted.has(identity) || requiredStates.some((state) => !sheets[state] || tombstonedPaths.has(sheets[state].path))) {
    return { registry: next, imported: 0, skippedDeleted: deleted.has(identity) ? [id] : [] };
  }
  const idle = sheets.idle;
  const idleFrameWidth = Number(idle.frameConfig.frameWidth);
  const idleFrameHeight = Number(idle.frameConfig.frameHeight);
  const columns = Math.max(1, Math.floor(Number(idle.width) / idleFrameWidth));
  const rows = Math.max(1, Math.floor(Number(idle.height) / idleFrameHeight));
  next.assets.push({
    id, type: "farmer", name: "المزارع الأساسي", filename: path.basename(idle.path), path: idle.path,
    schemaVersion: 1, status: "published", builtin: true, atlasFormat: "split-spritesheet-manifest",
    rows, columns, frameCount: rows * columns, spriteSheet: true, atlasFrameConfig: idle.frameConfig,
    farmerAnimationSheets: sheets, farmerProfile: { schemaVersion: 1, sizePercent: 100 }, createdAt: now, updatedAt: now
  });
  return { registry: next, imported: 1, skippedDeleted: [] };
}

export function importManifestAssets(registry, manifest, catalog, now) {
  const plants = importManifestPlants(registry, manifest, catalog, now);
  const monsters = importManifestMonsters(plants.registry, manifest, catalog, now);
  const farmers = importManifestFarmers(monsters.registry, manifest, now);
  return {
    registry: farmers.registry,
    imported: plants.imported + monsters.imported + farmers.imported,
    importedByType: { plants: plants.imported, monsters: monsters.imported, farmers: farmers.imported },
    skippedDeleted: [...new Set([...plants.skippedDeleted, ...monsters.skippedDeleted, ...farmers.skippedDeleted])]
  };
}
