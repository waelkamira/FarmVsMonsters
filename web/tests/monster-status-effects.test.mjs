import assert from "node:assert/strict";
import test from "node:test";
import {
  MONSTER_STATUS_EFFECT_DEFINITIONS,
  createMonsterStatusEffectProfile,
  resolveMonsterStatusEffect,
  resolveMonsterStatusEffectId
} from "../game/studio/monsterStatusEffects.mjs";
import { computeMonsterConfigHash, getRequiredMonsterTestScenarios } from "../game/studio/monsterLifecycle.mjs";

test("the shared status catalog exposes all 23 identifiers from the monster effects source", () => {
  assert.equal(MONSTER_STATUS_EFFECT_DEFINITIONS.length, 23);
  assert.deepEqual(MONSTER_STATUS_EFFECT_DEFINITIONS.map((item) => item.id), [
    "electric", "chill", "freeze", "burn", "poison", "fume", "butter", "sap",
    "hypno", "shrink", "knock", "splash", "explode", "squash", "mine", "chomp",
    "blow", "magnet", "spikes", "stun", "laser", "plasma", "tangle"
  ]);
});

test("plant effect aliases resolve to the same monster status and sprite state", () => {
  const profile = createMonsterStatusEffectProfile();
  const electric = resolveMonsterStatusEffect(profile, "electric");
  const legacyElectric = resolveMonsterStatusEffect(profile, "electric-shock");
  assert.equal(resolveMonsterStatusEffectId("electric-shock"), "electric");
  assert.equal(electric.stateId, "electric-shock");
  assert.equal(electric.durationMs, 1800);
  assert.equal(electric.instantDamage, 20);
  assert.equal(electric.damagePerSecond, 8);
  assert.equal(legacyElectric.stateId, electric.stateId);
  assert.equal(resolveMonsterStatusEffect(profile, "burn").stateId, "burn");
  assert.equal(resolveMonsterStatusEffect(profile, "poison").stateId, "poison");
  assert.equal(resolveMonsterStatusEffect(profile, "burn").movementMultiplier, 1.4);
  assert.equal(resolveMonsterStatusEffect(profile, "fume").ignoreArmor, true);
  assert.equal(resolveMonsterStatusEffect(profile, "shrink").scaleMultiplier, 0.55);
  assert.equal(resolveMonsterStatusEffect(profile, "knock").knockbackDistance, 120);
  assert.equal(resolveMonsterStatusEffect(profile, "magnet").pullStrength, 14);
  assert.equal(resolveMonsterStatusEffect(profile, "freeze").cumulativeHits, 5);
  assert.equal(resolveMonsterStatusEffect(profile, "freeze").fullHoldMs, 2500);
  assert.equal(resolveMonsterStatusEffect(profile, "hypno").charmed, true);
  assert.equal(resolveMonsterStatusEffect(profile, "hypno").durationMs, 0);
  assert.equal(resolveMonsterStatusEffect(profile, "stun-stars").stateId, "stun-stars");
});

test("status settings are bounded and disabled effects cannot be applied", () => {
  const profile = createMonsterStatusEffectProfile({
    effects: {
      burn: { enabled: true, durationMs: 999999, damagePerSecond: 9999, movementMultiplier: -4, attackMultiplier: 8, priority: 999 },
      chill: { enabled: false }
    }
  });
  assert.equal(profile.effects.burn.durationMs, 60000);
  assert.equal(profile.effects.burn.damagePerSecond, 1000);
  assert.equal(profile.effects.burn.movementMultiplier, 0);
  assert.equal(profile.effects.burn.attackMultiplier, 2);
  assert.equal(profile.effects.burn.priority, 200);
  assert.equal(resolveMonsterStatusEffect(profile, "chill"), null);
  assert.equal(resolveMonsterStatusEffect(profile, "not-a-status"), null);
});

test("enabled status effects add matching status scenarios to monster readiness tests", () => {
  const profile = createMonsterStatusEffectProfile();
  const scenarios = getRequiredMonsterTestScenarios({
    singleImageProfile: { states: {} },
    monsterStatusEffects: profile,
    monsterBehavior: { attacks: [], events: {} },
    combat: { mode: "melee" }
  });
  for (const scenario of ["status-effect-electric", "status-effect-freeze", "status-effect-burn", "status-effect-poison", "status-effect-stun", "status-effect-hypno", "status-effect-sap", "status-effect-knock"]) {
    assert.ok(scenarios.includes(scenario), scenario);
  }
});

test("status-effect settings participate in the monster production configuration hash", () => {
  const baseline = createMonsterStatusEffectProfile();
  const changed = createMonsterStatusEffectProfile({
    effects: { ...baseline.effects, electric: { ...baseline.effects.electric, durationMs: 2000 } }
  });
  assert.notEqual(
    computeMonsterConfigHash({ monsterStatusEffects: baseline }),
    computeMonsterConfigHash({ monsterStatusEffects: changed })
  );
});
