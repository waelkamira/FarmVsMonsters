import test from "node:test";
import assert from "node:assert/strict";
import { importManifestFarmers, importManifestAssets } from "../game/studio/assetLibraryImport.mjs";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const farmerStates = ["idle", "run", "walk", "jump", "plant", "collect", "uproot", "attack", "hit", "death"];
const farmerManifest = {
  groups: {
    "characters/farmer": farmerStates.map((state) => ({
      key: "farmer-" + state,
      url: "/assets/characters/farmer/farmer-" + state + ".png",
      group: "characters/farmer",
      type: "spritesheet",
      frameConfig: { frameWidth: 540, frameHeight: 360 },
      width: 1080,
      height: 720
    }))
  }
};

test("the existing split farmer animation sheets are registered as one complete built-in farmer", () => {
  const result = importManifestFarmers({ version: 1, assets: [] }, farmerManifest, "2026-12-29T00:00:00.000Z");
  assert.equal(result.imported, 1);
  const [farmer] = result.registry.assets;
  assert.equal(farmer.id, "farmer-default");
  assert.equal(farmer.type, "farmer");
  assert.equal(farmer.builtin, true);
  assert.equal(farmer.schemaVersion, 1);
  assert.equal(farmer.farmerProfile.schemaVersion, 1);
  assert.equal(farmer.atlasFormat, "split-spritesheet-manifest");
  assert.deepEqual(Object.keys(farmer.farmerAnimationSheets).sort(), [...farmerStates].sort());
  assert.equal(farmer.path, "/assets/characters/farmer/farmer-idle.png");
  assert.equal(farmer.rows, 2);
  assert.equal(farmer.columns, 2);
  assert.equal(farmer.frameCount, 4);
  assert.equal(farmer.spriteSheet, true);
  assert.equal(importManifestFarmers(result.registry, farmerManifest).imported, 0);
});

test("incomplete or tombstoned built-in farmer sheets are not silently re-created", () => {
  const incomplete = { groups: { "characters/farmer": farmerManifest.groups["characters/farmer"].slice(0, 3) } };
  assert.equal(importManifestFarmers({ assets: [] }, incomplete).imported, 0);
  const deleted = importManifestFarmers({ assets: [], deletedAssetIds: ["farmer-default"] }, farmerManifest);
  assert.equal(deleted.imported, 0);
  assert.deepEqual(deleted.skippedDeleted, ["farmer-default"]);
});

test("the combined manifest importer includes farmers without replacing existing user records", () => {
  const existing = { id: "farmer-default", type: "farmer", name: "Custom name", status: "draft", customField: { keep: true } };
  const result = importManifestAssets({ assets: [existing] }, farmerManifest, { plants: [], monsters: [] });
  assert.equal(result.importedByType.farmers, 0);
  assert.deepEqual(result.registry.assets[0], existing);
});

test("stage roster libraries load independently of stage encounter settings", () => {
  const manager = read("../app/studio/StageRosterManager.jsx");
  assert.match(manager, /const EMPTY_ASSETS=\[\]/);
  assert.match(manager, /initialAssets=EMPTY_ASSETS/);
  assert.match(manager, /Promise\.allSettled\(\[/);
  assert.match(manager, /const resolvedAssets=nextAssets\.length\?nextAssets:/);
  assert.match(manager, /setAssets\(resolvedAssets\)/);
  assert.match(manager, /assetResult\.status==="fulfilled"/);
  assert.match(manager, /stageResult\.status==="fulfilled"/);
  assert.match(manager, /stageConfigLoaded/);
  assert.match(manager, /if\(!stageConfigLoaded\)throw Error/);
  assert.match(manager, /farmerAnimationSheets\?\.idle\?\.path/);
});

test("split farmer records are accepted by stage reads and use their own animation sheet paths", () => {
  const api = read("../app/api/studio/stage-encounters/route.js");
  const battle = read("../game/scenes/BattleScene.js");
  assert.match(api, /asset\.atlasFormat==="split-spritesheet-manifest"&&asset\.farmerAnimationSheets/);
  assert.match(battle, /splitFarmerReady/);
  assert.match(battle, /const splitSheets = selectedFarmer\.farmerAnimationSheets/);
  assert.match(battle, /this\.load\.spritesheet\("farmer-" \+ state, sheet\.path/);
  assert.match(battle, /sheet\.frameConfig\.frameWidth/);
  assert.match(battle, /this\.load\.spritesheet\("farmer-run", "\/assets\/characters\/farmer\/farmer-run\.png"/);
});

test("manifest import reports farmer imports and protects built-in farmer source assets", () => {
  const api = read("../app/api/studio/assets/route.js");
  const studio = read("../app/studio/page.js");
  assert.match(api, /importManifestFarmers/);
  assert.match(api, /BUILTIN_ASSET_PROTECTED/);
  assert.match(studio, /a\.builtin===true/);
});

test("release integrity audit includes every split built-in farmer animation sheet", () => {
  const readiness = read("../game/studio/assetReadiness.mjs");
  assert.match(readiness, /Object\.values\(asset\?\.farmerAnimationSheets \|\| \{\}\)\.map\(\(state\) => state\?\.path\)/);
});
