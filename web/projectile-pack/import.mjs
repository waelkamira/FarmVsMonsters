// الاستخدام: ضع مجلد projectile-pack داخل web ثم من داخل web:  node projectile-pack/import.mjs
import { readFile, writeFile, mkdir, copyFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const pack = path.dirname(fileURLToPath(import.meta.url));
const web = process.cwd();
const load = (file) => import(pathToFileURL(path.join(web, file)).href);
const registryPath = path.join(web, "game/data/studioAssetRegistry.json");
await access(registryPath).catch(() => { console.error("شغّل الأمر من داخل مجلد web"); process.exit(1); });

const { readLocalRegistrySnapshot, writeLocalRegistryAtomically, withLocalStudioStateLock } = await load("game/studio/localRegistryStore.mjs");
const { createImmutableAssetPath } = await load("game/studio/immutableAssetPath.mjs");
const { ensureStudioLibrarySortOrders, nextStudioAssetSortOrder } = await load("game/studio/studioAssetOrdering.mjs");
const { getEffect } = await load("game/vfx/effects/effectLibrary.mjs");
const list = JSON.parse(await readFile(path.join(pack, "projectiles.json"), "utf8"));

async function run() {
  const { registry, sha } = await readLocalRegistrySnapshot(registryPath);
  const assets = ensureStudioLibrarySortOrders(registry.assets);
  const taken = new Set([...assets.map((a) => a.id), ...(registry.deletedAssetIds || []).map((e) => e?.id ?? e)]);
  let added = 0;
  for (const item of list) {
    if (taken.has(item.id)) continue;
    const effects = [...item.fire, ...item.hit];
    const unknown = effects.filter((id) => !getEffect(id));
    if (unknown.length) throw new Error(`تأثير غير معروف في ${item.id}: ${unknown.join(", ")}`);
    const source = path.join(pack, "images", item.id + ".png");
    const bytes = await readFile(source);
    const relative = createImmutableAssetPath("projectiles/shared", item.id, ".png", bytes);
    const target = path.join(web, "public/assets", relative);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target);

    const lob = item.flight === "l", spin = item.flight === "s";
    const impactType = /freeze|chill|electric|sparkle|laser/.test(item.hit.join()) ? "spark"
      : /splash|juice|poison|sap/.test(item.hit.join()) ? "splash" : "puff";
    const projectile = {
      source: "sheet", scale: 1, speed: lob ? 0.48 : 0.9, arc: lob ? 0.34 : 0.08, spin: spin ? 6 : 0,
      trail: { enabled: true, rate: lob ? 34 : 18, color: item.color, size: lob ? [0.025, 0.06] : [0.012, 0.035], life: lob ? [220, 420] : [120, 260], alpha: [0.72, 0] },
      impact: { enabled: true, type: impactType, count: lob ? 22 : 12, color: item.color, size: lob ? [0.04, 0.11] : [0.02, 0.06], life: lob ? [260, 560] : [150, 320], speed: lob ? 1 : 0.75 }
    };
    const now = new Date().toISOString();
    assets.push({
      id: item.id, type: "projectile", name: item.name,
      sortOrder: nextStudioAssetSortOrder("projectile", assets),
      filename: item.id + ".png", path: "/assets/" + relative,
      rows: 1, columns: 1, frameCount: 1, spriteSheet: true, flipX: Boolean(item.mirrored),
      effects, projectileProfile: { version: 1, presetId: null, projectile, effects },
      status: "testing", releaseRequest: null, publishedAt: null, testingAt: now, archivedAt: null, restoredFromVersion: null,
      createdAt: now, updatedAt: now, revision: 1, versions: []
    });
    added++;
  }
  if (added) {
    await writeFile(path.join(pack, "registry-backup.json"), await readFile(registryPath), { flag: "wx" }).catch(() => {});
    await writeLocalRegistryAtomically(registryPath, { ...registry, assets }, sha);
  }
  console.log(`أضيفت ${added} قذيفة، وتخطيت ${list.length - added} موجودة مسبقاً.`);
}
await withLocalStudioStateLock(run);
