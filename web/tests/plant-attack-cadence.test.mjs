import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizePlantAttackCooldowns,
  advancePlantAttackCooldowns,
  findReadyPlantAttackIndex
} from "../game/studio/plantAttackCadence.mjs";

test("legacy plants normalize to one independent attack slot", () => {
  assert.deepEqual(normalizePlantAttackCooldowns({ cooldownMs: 1200 }), [1800]);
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
  const afterAnother700 = advancePlantAttackCooldowns(after600, 700);
  assert.deepEqual(afterAnother700, [0, 0, 1100]);
  assert.equal(findReadyPlantAttackIndex(afterAnother700), 0);
});

test("plant attack slots are bounded to the supported Atlas count and cooldown range", () => {
  assert.equal(normalizePlantAttackCooldowns({ attackCount: 99 }).length, 8);
  assert.deepEqual(normalizePlantAttackCooldowns({
    attackCount: 2,
    attackCooldownsMs: [1, 200000]
  }), [100, 120000]);
});
