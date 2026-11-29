import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateStagePlantReferences} from "../game/studio/stagePlantReferences.mjs";

const root = new URL("..", import.meta.url);
const readJson = (relative) => JSON.parse(readFileSync(new URL(relative, root), "utf8"));

test("stage plant references require Studio registry entries and accept their canonical aliases", () => {
  const config = { stages: {
    "1": { plants: [
      { id: "radish" },
      { id: "energy-mushroom" },
      { id: "hazelnut" },
      { id: "bamboo-throwing-level-1" }
    ] }
  } };
  const assets = [
    { id: "mushroom", type: "plant", status: "testing" },
    { id: "hazelnut-level-1", type: "plant", status: "testing" },
    { id: "bamboo-throwing-level-1", type: "plant", status: "draft" }
  ];
  assert.deepEqual(validateStagePlantReferences(config, assets), [
    { stageId: "1", id: "radish", enabled: true }
  ]);
});

test("stage plant references reject missing, archived, tombstoned and non-Studio entities", () => {
  const config = { stages: {
    "3": { plants: [
      { id: "deleted-plant", enabled: true },
      { id: "archived-plant", enabled: false },
      { id: "tombstoned-plant" },
      { id: "electric-mushroom" }
    ] }
  } };
  const issues = validateStagePlantReferences(config, [
    { id: "archived-plant", type: "plant", status: "archived" },
    { id: "tombstoned-plant", type: "plant", status: "published", tombstoned: true }
  ]);
  assert.deepEqual(issues, [
    { stageId: "3", id: "deleted-plant", enabled: true },
    { stageId: "3", id: "archived-plant", enabled: false },
    { stageId: "3", id: "tombstoned-plant", enabled: true },
    { stageId: "3", id: "electric-mushroom", enabled: true }
  ]);
});

test("the committed stage plant roster resolves exclusively against the Studio registry", () => {
  const config = readJson("game/data/stageEncounterConfig.json");
  const registry = readJson("game/data/studioAssetRegistry.json");
  const assets = (registry.assets || []).map(asset => ({ ...asset, type: asset.type || "plant" }));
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
