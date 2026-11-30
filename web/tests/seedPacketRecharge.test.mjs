import test from "node:test";
import assert from "node:assert/strict";
import { createStudioPlantCombatProfile, validateStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";

test("Studio-authored plant cooldown is retained as the plant's recharge value", () => {
  const profile = createStudioPlantCombatProfile({ behavior: "melee", cooldownMs: 4250 });
  assert.equal(profile.cooldownMs, 4250);
});

test("Studio plant cooldown validation rejects values outside the supported range", () => {
  assert.equal(validateStudioPlantCombatProfile({ behavior: "melee", cooldownMs: 100 }).valid, false);
  assert.equal(validateStudioPlantCombatProfile({ behavior: "melee", cooldownMs: 30001 }).valid, false);
});
