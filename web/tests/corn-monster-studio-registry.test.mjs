import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const registry = JSON.parse(readFileSync(new URL("../game/data/studioAssetRegistry.json", import.meta.url), "utf8"));
const encounters = JSON.parse(readFileSync(new URL("../game/data/stageEncounterConfig.json", import.meta.url), "utf8"));

test("experimental Corn Monster is absent from the Studio registry and public assets", () => {
  assert.equal(registry.assets.some((asset) => /corn[-_]monster/i.test(asset.id + " " + asset.path)), false);
  assert.equal(existsSync(new URL("../public/assets/plants/corn_monster.png", import.meta.url)), false);
  assert.equal(existsSync(new URL("../public/assets/plants/corn_monster.json", import.meta.url)), false);
});

test("Stage 1 preserves its authored local Studio plant and monster roster", () => {
  const stage = encounters.stages["1"];
  assert.ok(stage.plants.some((entry) => entry.id === "fire-pepper"));
  assert.deepEqual(stage.monsters.map((entry) => entry.id), ["01", "01", "01", "01", "01"]);
  assert.equal(stage.plantsConfigured, true);
  assert.equal(stage.monstersConfigured, true);
});
