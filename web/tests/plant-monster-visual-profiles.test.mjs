import test from "node:test";
import assert from "node:assert/strict";
import {
  PLANT_ANIMATION_PROFILES, MONSTER_REACTION_PROFILES,
  PLANT_EVOLUTION_PROFILES, MONSTER_EVOLUTION_PROFILES,
  getPlantAnimationProfile, getPlantIdleMotionTransform,
  getMonsterReactionProfile, getPlantEvolutionProfile, getMonsterEvolutionProfile
} from "../game/visuals/PlantMonsterVisualProfiles.mjs";

test("plant animation and evolution profiles contain no built-in plant identities", () => {
  assert.deepEqual(PLANT_ANIMATION_PROFILES, {});
  assert.deepEqual(PLANT_EVOLUTION_PROFILES, {});
  for (const id of ["mushroom", "pumpkin", "pineapple", "hazelnut", "mango", "snow-thrower"]) {
    assert.equal(getPlantAnimationProfile(id), null);
    assert.equal(getPlantEvolutionProfile(id), null);
    assert.equal(getPlantIdleMotionTransform(id, 500), null);
  }
});

test("monster rendering keeps a neutral fallback but no Monster 01 evolution identity", () => {
  assert.deepEqual(Object.keys(MONSTER_REACTION_PROFILES), ["standard"]);
  assert.deepEqual(MONSTER_EVOLUTION_PROFILES, {});
  assert.equal(getMonsterEvolutionProfile("monster-01"), null);
  const reaction = getMonsterReactionProfile("any-studio-monster");
  assert.ok(reaction.recoilPx >= 0);
  assert.ok(reaction.hitDurationMs > 0);
  assert.ok(reaction.glowRadius > 0);
  assert.equal(reaction.personality, "balanced-and-readable");
});
