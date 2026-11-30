import test from "node:test";
import assert from "node:assert/strict";
import { createStudioPlantCombatProfile, validateStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";

test("Studio plant profiles own their seed packet recharge duration", () => {
  const behaviors = ["projectile", "blocker", "melee", "contact", "energy"];
  for (const behavior of behaviors) {
    const profile = createStudioPlantCombatProfile({
      behavior,
      projectile: behavior === "projectile" ? { id: "test-projectile", path: "/test-projectile.png" } : null,
      cooldownMs: 2400
    });
    assert.equal(profile.cooldownMs, 2400);
    assert.ok(profile.cooldownMs > 0);
  }
});

test("Studio rejects invalid plant recharge durations", () => {
  assert.equal(validateStudioPlantCombatProfile({ behavior: "melee", cooldownMs: 0 }).valid, false);
  assert.equal(validateStudioPlantCombatProfile({ behavior: "melee", cooldownMs: 30001 }).valid, false);
});

test("plant profile source contains no built-in plant recharge table", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const here = dirname(fileURLToPath(import.meta.url));
  const contract = await readFile(resolve(here, "../game/rules/phaseOneCombatContract.mjs"), "utf8");
  assert.doesNotMatch(contract, /PHASE_ONE_PLANTS|energyMushroom|pumpkin|pineapple|hazelnut|mango|snowThrower/);
});
