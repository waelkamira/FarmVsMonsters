import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateStagePlantReferences} from "../game/studio/stagePlantReferences.mjs";

const root = new URL("..", import.meta.url);
const readJson = (relative) => JSON.parse(readFileSync(new URL(relative, root), "utf8"));

test("stage plant references accept only active Studio assets with exact IDs", () => {
  const config = { stages: {
    "1": { plants: [
      { id: "bamboo-throwing-level-1" },
      { id: "pepper-flamethrower-level-1" }
    ] }
  } };
  const assets = [
    { id: "bamboo-throwing-level-1", type: "plant", status: "published" },
    { id: "pepper-flamethrower-level-1", type: "plant", status: "testing" }
  ];
  assert.deepEqual(validateStagePlantReferences(config, assets), []);
});

test("stage plant references reject built-ins, missing and archived assets even when disabled", () => {
  const config = { stages: {
    "3": { plants: [
      { id: "mushroom", enabled: true },
      { id: "deleted-plant", enabled: true },
      { id: "archived-plant", enabled: false }
    ] }
  } };
  const issues = validateStagePlantReferences(config, [
    { id: "archived-plant", type: "plant", status: "archived" }
  ]);
  assert.deepEqual(issues, [
    { stageId: "3", id: "mushroom", enabled: true },
    { stageId: "3", id: "deleted-plant", enabled: true },
    { stageId: "3", id: "archived-plant", enabled: false }
  ]);
});

test("the committed stage plant roster resolves against the published Studio catalog", () => {
  const config = readJson("game/data/stageEncounterConfig.json");
  const registry = readJson("game/data/studioAssetRegistry.json");
  const assets = (registry.assets || []).map(asset => ({ ...asset, type: asset.type || "plant", status: asset.status || "testing" }));
  assert.deepEqual(validateStagePlantReferences(config, assets), []);
});

test("stage save validates plant and monster references before writing the shared config", () => {
  const route = readFileSync(new URL("../app/api/studio/stage-encounters/route.js", import.meta.url), "utf8");
  assert.match(route, /PUBLISHED_PLANT_CATALOG_PATH="web\/public\/assets\/studio-plant-catalog\.json"/);
  assert.match(route, /async function readPlantAssets\(\)/);
  assert.match(route, /validateStagePlantReferences\(config,await readPlantAssets\(\)\)/);
  assert.match(route, /invalidPlantReferences/);
  assert.ok(route.indexOf("validateStagePlantReferences") < route.indexOf("await writeLocal(config,body.sha)"));
});
