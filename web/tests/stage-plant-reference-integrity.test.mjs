import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateStagePlantReferences} from "../game/studio/stagePlantReferences.mjs";

const root = new URL("..", import.meta.url);
const readJson = (relative) => JSON.parse(readFileSync(new URL(relative, root), "utf8"));

test("stage plant references reject legacy built-ins and accept only Studio registry entries", () => {
  const config = { stages: {
    "1": { plants: [
      { id: "radish" },
      { id: "energy-mushroom" },
      { id: "pumpkin-level-1" },
      { id: "bamboo-throwing-level-1" },
      { id: "pepper-flamethrower-level-1" }
    ] }
  } };
  const assets = [
    { id: "mushroom", type: "plant", status: "testing" },
    { id: "bamboo-throwing-level-1", type: "plant", status: "draft" },
    { id: "pepper-flamethrower-level-1", type: "plant", status: "published" }
  ];
  assert.deepEqual(validateStagePlantReferences(config, assets), [
    { stageId: "1", id: "radish", enabled: true },
    { stageId: "1", id: "energy-mushroom", enabled: true },
    { stageId: "1", id: "pumpkin-level-1", enabled: true }
  ]);
});

test("stage plant references reject missing and archived assets even when disabled", () => {
  const config = { stages: {
    "3": { plants: [
      { id: "deleted-plant", enabled: true },
      { id: "archived-plant", enabled: false }
    ] }
  } };
  const issues = validateStagePlantReferences(config, [
    { id: "archived-plant", type: "plant", status: "archived" }
  ]);
  assert.deepEqual(issues, [
    { stageId: "3", id: "deleted-plant", enabled: true },
    { stageId: "3", id: "archived-plant", enabled: false }
  ]);
});

test("the committed stage plant roster resolves only against Studio registry entries", () => {
  const config = readJson("game/data/stageEncounterConfig.json");
  const registry = readJson("game/data/studioAssetRegistry.json");
  assert.deepEqual(validateStagePlantReferences(config, registry.assets), []);
});

test("stage save validates plant and monster references before writing the shared config", () => {
  const route = readFileSync(new URL("../app/api/studio/stage-encounters/route.js", import.meta.url), "utf8");
  assert.match(route, /PUBLISHED_PLANT_CATALOG_PATH="web\/public\/assets\/studio-plant-catalog\.json"/);
  assert.match(route, /async function readPlantAssets\(\)/);
  assert.match(route, /validateStagePlantReferences\(config,await readPlantAssets\(\)\)/);
  assert.match(route, /invalidPlantReferences/);
  assert.ok(route.indexOf("validateStagePlantReferences") < route.indexOf("await writeLocal(config,body.sha)"));
});
