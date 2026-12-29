import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { STAGE_ONE_PLANTS } from "../game/data/stageOnePlants.mjs";
import { PLANT_PROJECTILE_DESIGNS } from "../game/data/projectileDesigns.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const publicRoot = resolve(here, "../public");
const battleScene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const storyAssets = JSON.parse(readFileSync(resolve(here, "../game/data/phase-one-story-assets.json"), "utf8"));
const registry = JSON.parse(readFileSync(resolve(here, "../game/data/studioAssetRegistry.json"), "utf8"));
const encounters = JSON.parse(readFileSync(resolve(here, "../game/data/stageEncounterConfig.json"), "utf8"));
const plantCatalog = JSON.parse(readFileSync(resolve(here, "../public/assets/studio-plant-catalog.json"), "utf8"));
const monsterCatalog = JSON.parse(readFileSync(resolve(here, "../public/assets/studio-monster-catalog.json"), "utf8"));
const manifest = JSON.parse(readFileSync(resolve(here, "../public/assets/asset-manifest.json"), "utf8"));
const audit = JSON.parse(readFileSync(resolve(here, "../public/assets/asset-audit.json"), "utf8"));

function publicAssetExists(path) {
  return existsSync(resolve(publicRoot, path.replace(/^\//, "")));
}

test("unpublished testing assets stay isolated from player-facing source-of-truth data", () => {
  assert.deepEqual(STAGE_ONE_PLANTS, []);
  assert.deepEqual(PLANT_PROJECTILE_DESIGNS, {});
  assert.ok(Array.isArray(registry.assets));
  assert.deepEqual(registry.assets.filter((asset) => asset.status === "published"), []);
  assert.equal(new Set(registry.assets.map((asset) => asset.id)).size, registry.assets.length);
  assert.equal(new Set(registry.assets.map((asset) => asset.path)).size, registry.assets.length);
  assert.deepEqual(plantCatalog.plants, []);
  assert.deepEqual(monsterCatalog.monsters, []);
  assert.ok(Array.isArray(encounters.stages["1"].plants));
  assert.ok(Array.isArray(encounters.stages["1"].monsters));
  assert.equal(encounters.stages["1"].plantsConfigured, true);
  assert.equal(encounters.stages["1"].monstersConfigured, true);
});

test("retired experimental files stay removed while Monster 01 is restored only in Studio testing", () => {
  const removed = [
    "/assets/plants/mushroom.png", "/assets/plants/pumpkin.png",
    "/assets/plants/pineapple-level-1.png", "/assets/plants/pineapple-level-1-bomb.png",
    "/assets/plants/hazelnut-level-1.png", "/assets/plants/hazelnut-level-1-bomb.png",
    "/assets/plants/mango-level-1.png", "/assets/plants/mango-level-1-bomb.png",
    "/assets/plants/Snow-thrower-level-1.png", "/assets/plants/Snow-thrower-bomb-level-1.png",
    "/assets/plants/bamboo-level-1.png", "/assets/plants/bamboo-throwing-level-1.png",
    "/assets/plants/corn_monster.png", "/assets/plants/corn_monster.json",
    "/assets/plants/pepper-flamethrower-level-1.png",
    "/assets/plant-icons/pea-shooter.svg", "/assets/plant-icons/thorn-wall.svg",
    "/assets/plant-icons/sunflower.svg", "/assets/plant-icons/ice-bloom.svg",
    "/assets/plant-icons/explosive-berry.svg", "/assets/plant-icons/pumpkin-guard.svg",
    "/assets/plant-icons/mushroom.svg",
    "/assets/projectiles/plants/bamboo-throwing-level-1-projectile.png",
    "/assets/projectiles/plants/bamboo-throwing-level-1-projectile-cbedc31ec96279864eaf335cd3f9594a067d085445f913348b6a7475e97fc27c.png",
    "/assets/projectiles/plants/pepper-flamethrower-level-1-projectile-30572f40a67eec42f4ceec6b79ed9017a0313f2a524dcf916a2226301990a207.png"
  ];
  for (const path of removed) assert.equal(publicAssetExists(path), false, path + " must be deleted");
  const monster01 = registry.assets.find((asset) => asset.id === "01" && asset.type === "monster");
  assert.ok(monster01);
  assert.equal(monster01.status, "testing");
  assert.equal(publicAssetExists(monster01.path), true);
  assert.deepEqual(monsterCatalog.monsters, []);
  const preload = battleScene.slice(battleScene.indexOf("  preload() {"), battleScene.indexOf("  create() {"));
  assert.doesNotMatch(preload, /\/assets\/plants\//);
  assert.doesNotMatch(preload, /\/assets\/characters\/monsters\/01/);
});

test("story art remains disabled and is never requested by Phaser", () => {
  assert.equal(storyAssets.runtimeEnabled, false);
  const preload = battleScene.slice(battleScene.indexOf("  preload() {"), battleScene.indexOf("  create() {"));
  for (const asset of storyAssets.assets) {
    assert.equal(asset.runtimeEnabled, false);
    assert.equal(asset.status, "awaiting-art");
    assert.equal(publicAssetExists(asset.path), false);
    assert.equal(preload.includes(asset.path), false);
  }
});

test("asset manifest and audit totals are synchronized and all grouped files exist", () => {
  assert.equal(manifest.assetCount, manifest.assets.length);
  assert.equal(audit.assetCount, manifest.assetCount);
  assert.equal(audit.totalBytes, manifest.totalBytes);
  const manifestUrls = new Set(manifest.assets.map((asset) => asset.url));
  for (const asset of manifest.assets) assert.ok(publicAssetExists(asset.url), "missing asset: " + asset.url);
  for (const group of Object.values(manifest.groups)) {
    for (const asset of group) assert.ok(manifestUrls.has(asset.url), "group entry missing from canonical manifest: " + asset.url);
  }
  const backgroundBytes = manifest.assets.filter((entry) => entry.group === "backgrounds").reduce((sum, entry) => sum + entry.bytes, 0);
  assert.equal(audit.groups.backgrounds.totalBytes, backgroundBytes);
  assert.equal(manifest.assets.some((asset) => /plants\/|plant-icons\/|projectiles\/plants\/|characters\/monsters\/01/.test(asset.url)), false);
});
