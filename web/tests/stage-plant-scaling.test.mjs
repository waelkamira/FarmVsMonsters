import test from "node:test";
import assert from "node:assert/strict";
import { getAllStageDifficultyRecipes, getStageDifficultyRecipe } from "../game/studio/stageDifficultyRecipes.mjs";
import { resolveStagePlantCombatProfile } from "../game/studio/stagePlantScaling.mjs";
import { validateStageEncounterConfig } from "../game/studio/stageEncounterConfig.mjs";
import { resolvePlantProjectileRangeStage } from "../game/studio/attackRangeCells.mjs";

test("all 24 stages have complete, monotonic monster and plant recipes", () => {
  const recipes = getAllStageDifficultyRecipes();
  assert.equal(recipes.length, 24);
  assert.equal(getStageDifficultyRecipe(1).targetWaveCount, 5);
  assert.equal(getStageDifficultyRecipe(1).monster.hpMultiplier, 1);
  assert.equal(getStageDifficultyRecipe(1).plant.hpMultiplier, 1);
  assert.equal(getStageDifficultyRecipe(1).plant.damageMultiplier, 1);
  for (let index = 1; index < recipes.length; index += 1) {
    const previous = recipes[index - 1];
    const current = recipes[index];
    for (const field of ["hpMultiplier", "speedMultiplier", "damageMultiplier"]) {
      assert.ok(current.monster[field] >= previous.monster[field], "monster " + field + " must not regress");
    }
    for (const field of ["hpMultiplier", "damageMultiplier", "energyCostMultiplier", "energyAmountMultiplier"]) {
      assert.ok(current.plant[field] >= previous.plant[field], "plant " + field + " must not regress");
    }
    assert.ok(current.plant.attackIntervalMultiplier <= previous.plant.attackIntervalMultiplier);
    assert.ok(current.plant.cooldownMultiplier <= previous.plant.cooldownMultiplier);
    assert.ok(current.plant.energyIntervalMultiplier <= previous.plant.energyIntervalMultiplier);
    assert.ok(current.plant.rangeMultiplier >= previous.plant.rangeMultiplier);
    assert.ok(current.plant.projectileSpeedMultiplier >= previous.plant.projectileSpeedMultiplier);
    assert.ok(current.plant.rangeStageBonus >= previous.plant.rangeStageBonus);
  }
  assert.equal(getStageDifficultyRecipe(24).targetWaveCount, 10);
});

test("plant stage scaling changes combat strength without mutating the library profile", () => {
  const base = Object.freeze({
    mode: "projectile", hp: 150, damage: 30, attackCount: 1, energyCost: 60, cooldownMs: 1800,
    attackCooldownsMs: [1800, 2400], range: 500, rangeStage: 8, rangeStageUserEdited: false, projectileSpeed: 280,
    energyAmount: 15, energyIntervalMs: 12000
  });
  const stageOne = resolveStagePlantCombatProfile(base, getStageDifficultyRecipe(1).plant);
  const stageTwentyFour = resolveStagePlantCombatProfile(base, getStageDifficultyRecipe(24).plant);
  assert.deepEqual(stageOne, base);
  assert.ok(stageTwentyFour.hp > base.hp);
  assert.ok(stageTwentyFour.damage > base.damage);
  assert.equal(stageTwentyFour.attackCount, 2);
  assert.ok(stageTwentyFour.energyCost > base.energyCost);
  assert.ok(stageTwentyFour.cooldownMs < base.cooldownMs);
  assert.ok(stageTwentyFour.attackCooldownsMs[0] < base.attackCooldownsMs[0]);
  assert.ok(stageTwentyFour.energyAmount > base.energyAmount);
  assert.equal(resolveStagePlantCombatProfile({ ...base, rangeStage: 1, rangeStageUserEdited: true }, getStageDifficultyRecipe(24).plant).rangeStage, 3);
  assert.equal(resolveStagePlantCombatProfile({ ...base, rangeStage: 4, rangeStageUserEdited: false }, getStageDifficultyRecipe(24).plant).rangeStage, 8);
  assert.ok(stageTwentyFour.energyIntervalMs < base.energyIntervalMs);
  assert.equal(base.hp, 150);
  assert.equal(base.damage, 30);
});

test("plant stage scaling materializes and scales every attack cooldown independently", () => {
  const scaled = resolveStagePlantCombatProfile({ mode: "projectile", attackCount: 3, cooldownMs: 1800 }, {
    attackCountMultiplier: 1, attackIntervalMultiplier: 0.5, cooldownMultiplier: 2
  });
  assert.equal(scaled.cooldownMs, 3600, "card recharge remains independent");
  assert.deepEqual(scaled.attackCooldownsMs, [900, 900, 900], "every missing attack slot inherits the unscaled base cooldown before interval scaling");
});

test("scaled projectile range is not widened by the legacy runtime normalizer", () => {
  for (const [multiplier, expected] of [[0.5, 4], [0.625, 5]]) {
    const scaled = resolveStagePlantCombatProfile({ mode: "projectile", rangeStage: 8, rangeStageUserEdited: false }, {
      rangeMultiplier: multiplier, rangeStageBonus: 0
    });
    assert.equal(scaled.rangeStage, expected);
    assert.equal(resolvePlantProjectileRangeStage(scaled), expected);
  }
});

test("plant range multiplier affects the grid range consumed by battle runtime", () => {
  const base = {
    mode: "projectile", range: 320, rangeStage: 2, rangeStageUserEdited: true
  };
  const scaled = resolveStagePlantCombatProfile(base, {
    rangeMultiplier: 1.5, rangeStageBonus: 0
  });
  assert.equal(scaled.rangeStage, 3);
  assert.equal(scaled.range, 480);
  assert.equal(resolveStagePlantCombatProfile({
    ...base, rangeStage: 8
  }, { rangeMultiplier: 2, rangeStageBonus: 2 }).rangeStage, 8,
  "plant range must never exceed the eight-column battlefield");
});

test("stage plant scaling overrides are validated and stage-one roster remains unchanged", () => {
  const config = {
    version: 1,
    stages: { "1": { monsters: [], plants: [{
      id: "fire-pepper", count: 22, visible: true, enabled: true, unlocked: true,
      hpMultiplier: 1, damageMultiplier: 1, attackIntervalMultiplier: 1,
      energyCostMultiplier: 1, cooldownMultiplier: 1, rangeMultiplier: 1, rangeStageBonus: 0,
      projectileSpeedMultiplier: 1, energyAmountMultiplier: 1, energyIntervalMultiplier: 1
    }] } }
  };
  const validated = validateStageEncounterConfig(config);
  assert.equal(validated.stages["1"].plants[0].count, 22);
  assert.equal(validated.stages["1"].plants[0].damageMultiplier, 1);
  assert.throws(() => validateStageEncounterConfig({
    ...config,
    stages: { "1": { ...config.stages["1"], plants: [{ ...config.stages["1"].plants[0], hpMultiplier: 0 }] } }
  }), /outside the allowed range/);
});
