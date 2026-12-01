import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const config = JSON.parse(readFileSync(new URL("../game/data/stageEncounterConfig.json", import.meta.url), "utf8"));

test("Stage 1 preserves its explicitly authored local plant and monster roster", () => {
  const stage = config.stages?.["1"];
  assert.ok(stage);
  assert.ok(stage.plants.some((entry) => entry.id === "nut-shooter-level-1"));
  assert.ok(stage.monsters.some((entry) => entry.id === "monster-1"));
  assert.equal(stage.plantsConfigured, true);
  assert.equal(stage.monstersConfigured, true);
  assert.equal(stage.published, false);
});
