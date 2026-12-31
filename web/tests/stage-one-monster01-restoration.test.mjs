import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { getStageDifficultyRecipe } from "../game/studio/stageDifficultyRecipes.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const registry = JSON.parse(readFileSync(resolve(root, "../game/data/studioAssetRegistry.json"), "utf8"));
const config = JSON.parse(readFileSync(resolve(root, "../game/data/stageEncounterConfig.json"), "utf8"));

test("Stage 1 uses the restored Studio-managed Monster 01 asset, never m007", () => {
  const monster = registry.assets.find((asset) => asset.id === "01" && asset.type === "monster");
  assert.ok(monster);
  assert.equal(monster.status, "testing");
  assert.equal(monster.monsterProfile.baseArchetype, "standard");
  assert.equal(monster.rows, 3);
  assert.equal(monster.columns, 4);
  assert.equal(monster.frameCount, 12);
  assert.equal(existsSync(resolve(root, "../public", monster.path.slice(1))), true);
  assert.equal(registry.assets.some((asset) => asset.id === "m007" && asset.type === "monster"), true);
  assert.equal(config.stages["1"].monsters.every((entry) => entry.id === "01"), true);
});

test("Stage 1 recipe and saved roster preserve the authoritative five-wave 30-monster schedule", () => {
  const recipe = getStageDifficultyRecipe(1);
  const groups = config.stages["1"].monsters;
  assert.equal(recipe.targetWaveCount, 5);
  assert.deepEqual(groups.map((entry) => entry.wave), [1, 2, 3, 4, 5]);
  assert.deepEqual(groups.map((entry) => entry.count), [3, 5, 6, 7, 9]);
  assert.equal(groups.reduce((sum, entry) => sum + entry.count, 0), 30);
  assert.equal(groups.every((entry) => entry.enabled === true), true);
  assert.equal(getStageDifficultyRecipe(2).difficulty, "stage-2");
  assert.ok(getStageDifficultyRecipe(24).plant.damageMultiplier > getStageDifficultyRecipe(2).plant.damageMultiplier);
});

test("restoring Monster 01 preserves Stage 1 plants and farmer assignment", () => {
  const stage = config.stages["1"];
  assert.deepEqual(stage.plants.map(({ id, count }) => ({ id, count })), [
    { id: "fire-pepper", count: 22 },
    { id: "p002", count: 6 },
    { id: "p008", count: 5 },
    { id: "p009", count: 7 }
  ]);
  assert.equal(stage.farmerId ?? null, null);
  assert.equal(stage.published, false);
});
