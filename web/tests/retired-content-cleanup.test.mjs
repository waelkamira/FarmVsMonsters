import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PHASE_ONE_PLANTS } from "../game/rules/phaseOneCombatContract.mjs";
import { STAGE_ONE_PLANTS } from "../game/data/stageOnePlants.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(resolve(here, path), "utf8");

test("retired plant identities are absent from active game and Studio data", () => {
  const stage = JSON.parse(read("../game/data/stageEncounterConfig.json")).stages["1"];
  const registry = JSON.parse(read("../game/data/studioAssetRegistry.json"));
  const catalog = JSON.parse(read("../public/assets/studio-plant-catalog.json"));
  const manifest = JSON.parse(read("../public/assets/asset-manifest.json"));
  const retired = /radish|electric-mushroom/i;
  assert.equal(stage.plants.some((item) => retired.test(item.id)), false);
  assert.equal(registry.assets.some((item) => retired.test(JSON.stringify(item))), false);
  assert.equal(catalog.plants.some((item) => retired.test(JSON.stringify(item))), false);
  assert.equal(manifest.assets.some((item) => retired.test(JSON.stringify(item))), false);
  assert.equal(STAGE_ONE_PLANTS.some((item) => retired.test(item.id)), false);
  assert.equal(Object.hasOwn(PHASE_ONE_PLANTS, "radish"), false);
  assert.equal(Object.hasOwn(PHASE_ONE_PLANTS, "electric-mushroom"), false);
});

test("retired artwork and legacy engine project folders are absent", () => {
  for (const path of [
    "../../Assets", "../../Packages", "../../ProjectSettings", "../../godot",
    "../public/assets/plants/radish-level-1.png",
    "../public/assets/plants/radish-level-1-bomb.png",
    "../public/assets/plant-icons/radish.svg",
    "../public/assets/plant-icons/double-radish.svg"
  ]) assert.equal(existsSync(resolve(here, path)), false, path);
});

test("the replacement starter roster retains an attacker, energy producer, and blocker", () => {
  const stage = JSON.parse(read("../game/data/stageEncounterConfig.json")).stages["1"];
  const ids = new Set(stage.plants.map((item) => item.id));
  assert.equal(ids.has("pineapple-level-1"), true);
  assert.equal(ids.has("mushroom"), true);
  assert.equal(PHASE_ONE_PLANTS.pumpkin.blocksMonsters, true);
});
