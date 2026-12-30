import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";

const apiRoute = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const monsterEditorPage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
const projectileLibrary = readFileSync(new URL("../app/fx-studio/FxProjectileLibrary.jsx", import.meta.url), "utf8");
const syncScript = readFileSync(new URL("../scripts/sync-studio-source-assets.mjs", import.meta.url), "utf8");
const studioPage = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
const stageRosterManager = readFileSync(new URL("../app/studio/StageRosterManager.jsx", import.meta.url), "utf8");
import {
  ensureStudioLibrarySortOrders,
  getStudioAssetLibraryKey,
  nextStudioAssetSortOrder,
  sortStudioAssetsByLibraryOrder
} from "../game/studio/studioAssetOrdering.mjs";

test("legacy plant, monster, and farmer records receive independent ascending order values", () => {
  const assets = [
    { id: "m-old", type: "monster" },
    { id: "p-old", type: "plant" },
    { id: "f-old", type: "farmer" },
    { id: "m-next", type: "monster" },
    { id: "p-next", type: "plant" },
    { id: "f-next", type: "farmer" }
  ];
  const ordered = ensureStudioLibrarySortOrders(assets);
  assert.deepEqual(ordered.map((asset) => asset.sortOrder), [1, 1, 1, 2, 2, 2]);
  assert.deepEqual(assets.map((asset) => asset.sortOrder), [undefined, undefined, undefined, undefined, undefined, undefined]);
});

test("farmers have an independent ordered library alongside plants, monsters, and projectiles", () => {
  assert.equal(getStudioAssetLibraryKey("farmer"), "farmers");
  const ordered = ensureStudioLibrarySortOrders([
    { id: "f-a", type: "farmer" },
    { id: "f-b", type: "farmer", sortOrder: 4 },
    { id: "m-a", type: "monster", sortOrder: 7 }
  ]);
  assert.deepEqual(ordered.map((asset) => asset.sortOrder), [5, 4, 7]);
  assert.equal(nextStudioAssetSortOrder("farmer", ordered), 6);
});

test("shared, plant, and monster projectiles belong to one ordered projectile library", () => {
  assert.equal(getStudioAssetLibraryKey("projectile"), "projectiles");
  assert.equal(getStudioAssetLibraryKey("plantProjectile"), "projectiles");
  assert.equal(getStudioAssetLibraryKey("monsterProjectile"), "projectiles");
  const ordered = ensureStudioLibrarySortOrders([
    { id: "p-shot", type: "plantProjectile" },
    { id: "shared-shot", type: "projectile" },
    { id: "m-shot", type: "monsterProjectile" }
  ]);
  assert.deepEqual(ordered.map((asset) => asset.sortOrder), [1, 2, 3]);
});

test("existing explicit order values are preserved and legacy entries are appended after them", () => {
  const ordered = ensureStudioLibrarySortOrders([
    { id: "m-legacy", type: "monster" },
    { id: "m-explicit", type: "monster", sortOrder: 8 },
    { id: "m-archived", type: "monster", status: "archived" }
  ]);
  assert.deepEqual(ordered.map((asset) => asset.sortOrder), [9, 8, 10]);
});

test("duplicate or invalid order values are repaired without changing asset identities", () => {
  const ordered = ensureStudioLibrarySortOrders([
    { id: "p-a", type: "plant", sortOrder: 2 },
    { id: "p-b", type: "plant", sortOrder: 2 },
    { id: "p-c", type: "plant", sortOrder: 0 }
  ]);
  assert.deepEqual(ordered.map((asset) => asset.sortOrder), [2, 3, 4]);
  assert.deepEqual(ordered.map((asset) => asset.id), ["p-a", "p-b", "p-c"]);
});

test("the next order is allocated independently and includes archived records", () => {
  const assets = [
    { id: "m-a", type: "monster", sortOrder: 4, status: "archived" },
    { id: "p-a", type: "plant", sortOrder: 7 },
    { id: "fx-a", type: "monsterProjectile", sortOrder: 12, status: "archived" }
  ];
  assert.equal(nextStudioAssetSortOrder("monster", assets), 5);
  assert.equal(nextStudioAssetSortOrder("plant", assets), 8);
  assert.equal(nextStudioAssetSortOrder("projectile", assets), 13);
});

test("library sorting is numeric, grouped by library, and stable for unrelated asset types", () => {
  const sorted = sortStudioAssetsByLibraryOrder([
    { id: "other-a", type: "background" },
    { id: "m-2", type: "monster", sortOrder: 2 },
    { id: "f-2", type: "farmer", sortOrder: 2 },
    { id: "p-2", type: "plant", sortOrder: 2 },
    { id: "fx-2", type: "plantProjectile", sortOrder: 2 },
    { id: "p-1", type: "plant", sortOrder: 1 },
    { id: "m-1", type: "monster", sortOrder: 1 },
    { id: "f-1", type: "farmer", sortOrder: 1 },
    { id: "fx-1", type: "monsterProjectile", sortOrder: 1 },
    { id: "other-b", type: "effect" }
  ]);
  assert.deepEqual(sorted.map((asset) => asset.id), [
    "p-1", "p-2", "m-1", "m-2", "f-1", "f-2", "fx-1", "fx-2", "other-a", "other-b"
  ]);
});

test("unknown asset types are left unchanged and do not consume a library order", () => {
  const ordered = ensureStudioLibrarySortOrders([
    { id: "effect-a", type: "effect" },
    { id: "plant-a", type: "plant" },
    { id: "audio-a", type: "audio" }
  ]);
  assert.equal(ordered[0].sortOrder, undefined);
  assert.equal(ordered[1].sortOrder, 1);
  assert.equal(ordered[2].sortOrder, undefined);
});


test("Studio registry writes and reads persist ascending order for all four libraries", () => {
  assert.match(apiRoute, /ensureStudioLibrarySortOrders/);
  assert.match(apiRoute, /sortStudioAssetsByLibraryOrder/);
  assert.match(apiRoute, /nextStudioAssetSortOrder\(type,registry\.assets\)/);
  assert.match(apiRoute, /nextStudioAssetSortOrder\(type,old\.assets\)/);
  assert.match(apiRoute, /cloneSortOrder=nextStudioAssetSortOrder/);
  assert.match(monsterEditorPage, /sortStudioAssetsByLibraryOrder/);
  assert.match(projectileLibrary, /sortStudioAssetsByLibraryOrder/);
  assert.match(studioPage, /studio-library-tabs/);
  assert.match(studioPage, /a.type==="farmer"/);
  assert.match(studioPage, /مكتبة المزارعين فارغة حالياً/);
  assert.match(studioPage, /استخدم زر «استيراد صريح من الفهرس المحلي» لتجميعها في أصل مزارع واحد/);
  assert.match(studioPage, /اختبار المزارع داخل اللعبة/);
  assert.match(stageRosterManager, /stage-roster-farmer-library/);
  assert.match(stageRosterManager, /farmerChoices.map\(asset=>/);
});

test("source sync compares raw asset content before repairing duplicate library order", () => {
  const remoteAssets = [
    { id: "p004", type: "plant", sortOrder: 6, revision: 1 },
    { id: "p007", type: "plant", sortOrder: 7, revision: 1 },
    { id: "p008", type: "plant", sortOrder: 6, revision: 1 },
    { id: "m005", type: "monster", sortOrder: 4, revision: 2 },
    { id: "m007", type: "monster", sortOrder: 4, revision: 9 }
  ];
  const localAssets = [
    { id: "p008", type: "plant", sortOrder: 6, revision: 1 },
    { id: "m007", type: "monster", sortOrder: 4, revision: 9 }
  ];
  const rawRemoteById = new Map(remoteAssets.map((asset) => [asset.id, asset]));
  for (const local of localAssets) {
    const remote = rawRemoteById.get(local.id);
    assert.deepEqual(
      { id: remote.id, type: remote.type, sortOrder: remote.sortOrder, revision: remote.revision },
      { id: local.id, type: local.type, sortOrder: local.sortOrder, revision: local.revision }
    );
  }

  const repairedRemote = sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(remoteAssets));
  assert.equal(repairedRemote.find((asset) => asset.id === "p008").sortOrder, 8);
  assert.equal(repairedRemote.find((asset) => asset.id === "m007").sortOrder, 5);
  assert.equal(remoteAssets.find((asset) => asset.id === "p008").sortOrder, 6);
  assert.equal(remoteAssets.find((asset) => asset.id === "m007").sortOrder, 4);

  const conflictCheck = syncScript.indexOf("fingerprint(existing, false, false)");
  const normalization = syncScript.indexOf("branchRegistry.assets = sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(branchRegistry.assets))");
  assert.ok(conflictCheck > 0, "content conflict check must exclude sortOrder");
  assert.ok(normalization > conflictCheck, "remote ordering must be normalized after raw conflict comparison");
  assert.match(syncScript, /includeSortOrder = true/);
  assert.match(syncScript, /sortOrder: includeSortOrder \? asset\?\.sortOrder : undefined/);
  assert.match(syncScript, /existingFingerprint !== nextFingerprint && !hasOpenReleaseRequest/);
  assert.match(syncScript, /const hasOpenReleaseRequest = existing\.releaseRequest\?\.number/);
  assert.match(syncScript, /createStudioCatalogRecord\(syncedAsset, closure/);
});

test("published catalog records preserve the numeric library order", () => {
  const record = createStudioCatalogRecord({
    id: "p007", type: "plant", name: "Plant 7", path: "/assets/plants/p007.png", sortOrder: 7
  });
  assert.equal(record.sortOrder, 7);
  const farmerRecord = createStudioCatalogRecord({
    id: "farmer-01", type: "farmer", name: "Farmer 01", path: "/assets/farmers/farmer-01.png", sortOrder: 3
  });
  assert.equal(farmerRecord.sortOrder, 3);
  assert.match(syncScript, /sortStudioAssetsByLibraryOrder/);
  assert.match(syncScript, /sort\(\(left, right\) => Number\(left\.sortOrder/);
});

test("non-library catalog records do not receive a fake sequence", () => {
  const record = createStudioCatalogRecord({
    id: "background-1", type: "background", name: "Background", path: "/assets/backgrounds/field.png"
  });
  assert.equal(Object.hasOwn(record, "sortOrder"), false);
});


test("the existing in-game Studio roster has persisted numeric order without changing IDs or asset paths", () => {
  const registry = JSON.parse(readFileSync(new URL("../game/data/studioAssetRegistry.json", import.meta.url), "utf8"));
  const existingPlantIds = ["fire-pepper", "p002", "p008", "p009"];
  const plants = existingPlantIds.map((id) => registry.assets.find((asset) => asset.id === id));
  assert.ok(plants.every((asset) => asset?.type === "plant"));
  const monsters = registry.assets.filter((asset) => asset.type === "monster");
  const projectiles = registry.assets.filter((asset) => ["projectile", "plantProjectile", "monsterProjectile"].includes(asset.type));
  assert.deepEqual(plants.map((asset) => asset.sortOrder), [2, 5, 6, 7]);
  assert.deepEqual(Object.fromEntries(monsters.map((asset) => [asset.id, asset.sortOrder])), { "01": 1, m007: 4 });
  assert.deepEqual(projectiles.map((asset) => asset.sortOrder), Array.from({ length: projectiles.length }, (_, index) => index + 1));
  for (const asset of [...plants, ...monsters, ...projectiles]) {
    assert.ok(asset.path.startsWith("/assets/"));
    if (asset.id === "01") assert.equal(asset.path, "/assets/characters/monsters/01/01.png");
    else assert.ok(asset.path.split("/").at(-1).startsWith(asset.id + "-"));
  }
  for (const character of [...plants, ...monsters]) {
    const linkedProjectile = character.combat?.projectile;
    if (linkedProjectile?.path) {
      assert.ok(linkedProjectile.path.split("/").at(-1).startsWith(linkedProjectile.id + "-"));
    }
    for (const animation of character.animationStates || []) {
      assert.ok(animation.path.split("/").at(-1).startsWith(character.id + "-"));
    }
    for (const animation of Object.values(character.stateAnimations || {})) {
      if (animation?.path) assert.ok(animation.path.split("/").at(-1).startsWith(character.id + "-"));
    }
  }
});


test("all active character and dependent asset paths exist and identities are unique", () => {
  const registry = JSON.parse(readFileSync(new URL("../game/data/studioAssetRegistry.json", import.meta.url), "utf8"));
  const ids = new Set();
  const referencedPaths = [];
  const publicAssetExists = (assetPath) => {
    assert.equal(typeof assetPath, "string");
    assert.ok(assetPath.startsWith("/assets/"));
    assert.ok(!assetPath.includes(".."));
    assert.ok(existsSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/assets", assetPath.slice("/assets/".length)) ), assetPath);
    referencedPaths.push(assetPath);
  };

  for (const asset of registry.assets) {
    assert.ok(!ids.has(asset.id), "Duplicate active asset ID: " + asset.id);
    ids.add(asset.id);
    if (asset.path) publicAssetExists(asset.path);
    if (asset.atlasMetadataPath) publicAssetExists(asset.atlasMetadataPath);
    if (asset.atlasAnimationMetadataPath) publicAssetExists(asset.atlasAnimationMetadataPath);
    for (const animation of Object.values(asset.stateAnimations || {})) {
      if (animation?.path) publicAssetExists(animation.path);
    }
    for (const animation of asset.animationStates || []) {
      if (animation?.path) publicAssetExists(animation.path);
    }
    if (asset.combat?.projectile?.path) publicAssetExists(asset.combat.projectile.path);
    if (asset.ownerAssetId) {
      const owner = registry.assets.find((candidate) => candidate.id === asset.ownerAssetId);
      assert.ok(owner && ["plant", "monster"].includes(owner.type), "Missing character owner for " + asset.id);
    }
  }
  assert.ok(referencedPaths.length > 0);
});
