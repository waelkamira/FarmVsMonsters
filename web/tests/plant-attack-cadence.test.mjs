import test from "node:test";
import assert from "node:assert/strict";
import { createStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";
import {
  normalizePlantAttackCooldowns,
  advancePlantAttackCooldowns,
  findReadyPlantAttackIndex
} from "../game/studio/plantAttackCadence.mjs";

test("legacy plants normalize to one independent attack slot", () => {
  assert.deepEqual(normalizePlantAttackCooldowns({ defaultCooldownMs: 1200 }), [1200]);
});

test("plant attack count creates one independently timed slot per attack", () => {
  assert.deepEqual(normalizePlantAttackCooldowns({
    attackCount: 3,
    attackCooldownsMs: [500, 1200, 2400],
    defaultCooldownMs: 1800
  }), [500, 1200, 2400]);
});

test("plant attack cooldowns advance independently and expose each ready slot", () => {
  const timers = normalizePlantAttackCooldowns({
    attackCount: 3,
    attackCooldownsMs: [500, 1200, 2400]
  });
  const after600 = advancePlantAttackCooldowns(timers, 600);
  assert.deepEqual(after600, [0, 600, 1800]);
  assert.equal(findReadyPlantAttackIndex(after600), 0);
  after600[0] = 2000; // the first slot fired and started its own cooldown
  const afterAnother700 = advancePlantAttackCooldowns(after600, 700);
  assert.deepEqual(afterAnother700, [1300, 0, 1100]);
  assert.equal(findReadyPlantAttackIndex(afterAnother700), 1);
});

test("plant attack slots are bounded to the supported Atlas count and cooldown range", () => {
  assert.equal(normalizePlantAttackCooldowns({ attackCount: 99 }).length, 8);
  assert.deepEqual(normalizePlantAttackCooldowns({
    attackCount: 2,
    attackCooldownsMs: [1, 200000]
  }), [100, 120000]);
});

test("plant combat profiles preserve attack count, per-slot cooldowns, and Atlas range", () => {
  const profile = createStudioPlantCombatProfile({
    behavior: "melee",
    attackCount: 3,
    attackCooldownsMs: [600, 1200, 2400],
    cooldownMs: 1800,
    rangeStage: 6
  });
  assert.equal(profile.attackCount, 3);
  assert.deepEqual(profile.attackCooldownsMs, [600, 1200, 2400]);
  assert.equal(profile.rangeStage, 6);
});

test("plant combat profile rejects invalid attack counts and per-attack cooldowns", () => {
  assert.throws(() => createStudioPlantCombatProfile({ attackCount: 0 }), /attackCount/);
  assert.throws(() => createStudioPlantCombatProfile({
    attackCount: 2, attackCooldownsMs: [500, 20]
  }), /cooldown/);
  assert.throws(() => createStudioPlantCombatProfile({
    attackCount: 2, attackCooldownsMs: "500,1200"
  }), /must be an array/);
});
