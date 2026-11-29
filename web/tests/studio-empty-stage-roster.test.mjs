import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const config = JSON.parse(readFileSync(new URL("../game/data/stageEncounterConfig.json", import.meta.url), "utf8"));

test("Stage 1 starts with no experimental plant or monster roster", () => {
  const stage = config.stages?.["1"];
  assert.ok(stage);
  assert.deepEqual(stage.plants, []);
  assert.deepEqual(stage.monsters, []);
  assert.equal(stage.plantsConfigured, true);
  assert.equal(stage.monstersConfigured, true);
  assert.equal(stage.published, false);
});
