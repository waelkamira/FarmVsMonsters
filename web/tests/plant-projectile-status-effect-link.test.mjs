import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";
import { createMonsterStatusEffectProfile, resolveMonsterStatusEffect } from "../game/studio/monsterStatusEffects.mjs";

test("plant projectile status ID resolves to the same monster status profile", () => {
  const projectile = { id: "fire-seed", path: "/assets/projectiles/fire-seed.png" };
  const plantCombat = createStudioPlantCombatProfile({
    behavior: "projectile",
    projectile,
    statusEffectId: "burn"
  });
  const monsterProfile = createMonsterStatusEffectProfile();
  const resolved = resolveMonsterStatusEffect(monsterProfile, plantCombat.statusEffectId);
  assert.equal(plantCombat.statusEffectId, "burn");
  assert.equal(resolved.id, "burn");
  assert.equal(resolved.stateId, "burn");
  assert.equal(resolved.enabled, true);
  const mineCombat = createStudioPlantCombatProfile({
    behavior: "projectile", projectile, statusEffectId: "mine"
  });
  assert.equal(mineCombat.statusEffectId, "mine");
  assert.equal(resolveMonsterStatusEffect(monsterProfile, mineCombat.statusEffectId).id, "mine");
});

test("plant projectile carries the canonical status ID through the impact effect list", async () => {
  const source = await readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  const api = await readFile(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
  const studio = await readFile(new URL("../app/studio/page.js", import.meta.url), "utf8");
  assert.match(api, /statusEffectId:form\.get\("statusEffectId"\)\?\?previous\?\.statusEffectId\?\?null/);
  assert.match(studio, /type==="plant"&&behavior==="projectile"/);
  assert.match(studio, /statusEffectId,energyCost/);
  assert.match(studio, /asset\.combat\?\.statusEffectId/);
  assert.match(source, /profile\.statusEffectId\s*\?\s*\[profile\.statusEffectId\]\s*:\s*\[\]/);
  assert.match(source, /shot\.projectileEffects\s*\|\|\s*\[\]/);
  assert.match(source, /this\.applyMonsterStatusEffects\(monster, incoming\)/);
  assert.match(source, /playMonsterStatusEffectVisuals\(monster, statusEffectIds, effectPoint, effectSourcePoint\)/);
  assert.match(source, /getEffect\(binding\.visualEffectId\)/);
  assert.match(source, /visual\.offsetX/);
  assert.match(source, /visual\.offsetY/);
  assert.match(source, /statusEffectSourcePoint: \{ x: launchPoint\.x, y: launchPoint\.y \}/);
  assert.match(source, /src: sourcePoint \|\| \{ x: point\.x - 350, y: point\.y \}/);
  assert.match(source, /freezeStageDecayMs = Math\.max\(0, Number\(options\.decayMs \?\? 5000\) \|\| 0\)/);
  assert.match(source, /freezeRequiredHits = requiredHits/);
  assert.match(source, /freezeRecoveryIntervalMs = Math\.max\(100, Number\(options\.recoveryIntervalMs\) \|\| 400\)/);
  assert.match(source, /const freezeSpeedByStage = \[0\.8, 0\.6, 0\.4, 0\.2\]/);
  assert.match(source, /fullHoldMs: binding\.fullHoldMs/);
  assert.match(source, /requiredHits: binding\.cumulativeHits/);
  assert.match(source, /statusEffectModifiers = statusModifiers/);
});
