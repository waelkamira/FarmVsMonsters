import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";


const here = dirname(fileURLToPath(import.meta.url));
const publicRoot = resolve(here, "../public");
const catalogThumb = readFileSync(resolve(here, "../app/components/CatalogThumb.js"), "utf8");
const battleScene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const storyAssets = JSON.parse(readFileSync(resolve(here, "../game/data/phase-one-story-assets.json"), "utf8"));
const assetManifest = JSON.parse(readFileSync(resolve(here, "../public/assets/asset-manifest.json"), "utf8"));
const assetAudit = JSON.parse(readFileSync(resolve(here, "../public/assets/asset-audit.json"), "utf8"));
const studioRegistry = JSON.parse(readFileSync(resolve(here, "../game/data/studioAssetRegistry.json"), "utf8"));

function publicAssetExists(path) {
  return existsSync(resolve(publicRoot, path.replace(/^\//, "")));
}

test("all plant runtime assets and combat profiles come from the Studio registry", () => {
  const plants = studioRegistry.assets.filter(asset => asset.type === "plant");
  assert.ok(plants.length > 0);
  for (const plant of plants) {
    if (plant.path) assert.ok(publicAssetExists(plant.path), plant.id + " Studio art must exist");
    if (plant.combat?.mode) {
      assert.ok(Number.isFinite(plant.combat.energyCost), plant.id + " needs a Studio energy cost");
      assert.ok(Number.isFinite(plant.combat.hp) && plant.combat.hp > 0, plant.id + " needs Studio HP");
      assert.ok(Number.isFinite(plant.combat.cooldownMs) && plant.combat.cooldownMs > 0, plant.id + " needs a Studio cooldown");
    }
  }
  assert.equal(plants.some(plant => ["radish", "electric-mushroom"].includes(plant.id)), false);
});

test("legacy static plant catalogs and projectile design tables are absent", () => {
  assert.equal(existsSync(resolve(here, "../game/data/stageOnePlants.mjs")), false);
  assert.equal(existsSync(resolve(here, "../game/data/projectileDesigns.mjs")), false);
  assert.doesNotMatch(catalogThumb, /LOCAL_PLANT_ICONS|SPRITE_SHEET_PLANTS|plant-icons\//);
  assert.doesNotMatch(battleScene, /radish|electric-mushroom|pineapple-level-1|hazelnut-level-1|snow-thrower-level-1/);
});

test("missing Phase 1 story art remains documented but is not requested by the Phaser loader", () => {
  assert.equal(storyAssets.runtimeEnabled, false);
  const preload = battleScene.slice(battleScene.indexOf("  preload() {"), battleScene.indexOf("  create() {"));
  for (const asset of storyAssets.assets) {
    assert.equal(asset.runtimeEnabled, false);
    assert.equal(asset.status, "awaiting-art");
    assert.equal(publicAssetExists(asset.path), false);
    assert.equal(preload.includes(asset.path), false);
  }
});


test("committed asset manifest contains no missing public files", () => {
  assert.equal(assetManifest.assetCount, assetManifest.assets.length);
  assert.equal(assetAudit.assetCount, assetManifest.assetCount);
  assert.equal(assetAudit.totalBytes, assetManifest.totalBytes);
  const manifestUrls = new Set(assetManifest.assets.map((asset) => asset.url));
  for (const asset of assetManifest.assets) {
    assert.ok(publicAssetExists(asset.url), "manifest points to missing public asset: " + asset.url);
  }
  for (const group of Object.values(assetManifest.groups)) {
    for (const asset of group) assert.ok(manifestUrls.has(asset.url), "group contains an asset missing from the canonical manifest: " + asset.url);
  }
});
