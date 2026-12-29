import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const config = JSON.parse(readFileSync(new URL("../game/data/stageEncounterConfig.json", import.meta.url), "utf8"));

test("Stage 1 preserves its explicitly authored local plant and monster roster", () => {
  const stage = config.stages?.["1"];
  assert.ok(stage);
  assert.ok(stage.plants.some((entry) => entry.id === "fire-pepper"));
  assert.deepEqual(stage.monsters.map((entry) => entry.id), ["01", "01", "01", "01", "01"]);
  assert.deepEqual(stage.monsters.map((entry) => entry.count), [3, 5, 6, 7, 9]);
  assert.equal(stage.plantsConfigured, true);
  assert.equal(stage.monstersConfigured, true);
  assert.equal(stage.published, false);
});
