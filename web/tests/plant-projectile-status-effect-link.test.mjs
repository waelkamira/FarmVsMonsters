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
  assert.match(source, /const stagedSpeed = \[1, 0\.8, 0\.6, 0\.4, 0\.2, 0\]\[stage\]/);
  assert.match(source, /expiresAt = now \+ \(stage >= 5 \? binding\.durationMs : 5000\)/);
});
