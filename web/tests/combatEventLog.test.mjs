import test from "node:test";
import assert from "node:assert/strict";
import { createStudioMonsterProfile, resolveStudioMonsterRuntimeProfile } from "../game/studio/monsterProfiles.mjs";
import {
  appendCombatEvent,
  createCombatEventLog,
  validateCombatEventLog
} from "../game/rules/combatEventLog.mjs";

const profile = { mode: "projectile", energyCost: 60, hp: 150, cooldownMs: 1800, damage: 20, projectileSpeed: 300, projectileCollisionRadius: 18 };

test("Studio plant IDs support placement and uproot events when the combat profile is recorded", () => {
  for (const plantType of ["bamboo-level-1", "slingshot-walnut-plant-level-1", "custom-studio-plant"]) {
    const placed = appendCombatEvent(
      createCombatEventLog({ seed: 1, rulesVersion: "test" }),
      { tick: 0, type: "plant_placed", payload: { type: plantType, col: 0, row: 0, combatProfile: profile } }
    );
    const uprooted = appendCombatEvent(placed, {
      tick: 1, type: "plant_uprooted", payload: { type: plantType, col: 0, row: 0 }
    });
    assert.equal(uprooted.events[0].payload.type, plantType);
    assert.equal(validateCombatEventLog(uprooted), true);
  }
});

test("plant events reject invalid IDs, missing combat profiles, and invalid board cells", () => {
  const base = createCombatEventLog({ seed: 1, rulesVersion: "test" });
  assert.throws(
    () => appendCombatEvent(base, {
      tick: 0, type: "plant_placed",
      payload: { type: "Unknown Plant!", col: 0, row: 0, combatProfile: profile }
    }),
    { message: "INVALID_STUDIO_PLANT_EVENT" }
  );
  assert.throws(
    () => appendCombatEvent(base, {
      tick: 0, type: "plant_placed",
      payload: { type: "bamboo-level-1", col: 0, row: 0 }
    }),
    { message: "INVALID_STUDIO_PLANT_EVENT" }
  );
  assert.throws(
    () => appendCombatEvent(base, {
      tick: 0, type: "plant_placed",
      payload: { type: "bamboo-level-1", col: 8, row: 0, combatProfile: profile }
    }),
    { message: "INVALID_STUDIO_PLANT_EVENT" }
  );
});

test("energy plants must include a positive production amount and interval", () => {
  const base = createCombatEventLog({ seed: 7, rulesVersion: "studio-test" });
  assert.throws(
    () => appendCombatEvent(base, {
      tick: 0, type: "plant_placed",
      payload: { type: "energy-plant", col: 3, row: 2, combatProfile: { mode: "energy", energyCost: 50, hp: 80, cooldownMs: 8000 } }
    }),
    { message: "INVALID_STUDIO_PLANT_EVENT" }
  );
});

test("monster spawn events require a Studio monster ID and combat profile snapshot", () => {
  const base = createCombatEventLog({ seed: 1, rulesVersion: "studio-test" });
  const monsterProfile = createStudioMonsterProfile({ hp: 240, speed: 10, plantDamage: 18, attackIntervalMs: 900 });
  const combatProfile = resolveStudioMonsterRuntimeProfile(monsterProfile);
  const event = appendCombatEvent(base, {
    tick: 0, type: "monster_spawned",
    payload: {
      monsterId: "monster-1", studioMonsterId: "new-studio-monster",
      wave: 1, spawnIndex: 0, row: 2,
      monsterProfile, combatProfile, hp: combatProfile.hp, speed: combatProfile.speed, localX: 238.4115
    }
  });
  assert.equal(validateCombatEventLog(event), true);
  assert.equal(event.events[0].payload.studioMonsterId, "new-studio-monster");
  assert.throws(() => appendCombatEvent(base, {
    tick: 0, type: "monster_spawned",
    payload: { monsterId: "monster-1", studioMonsterId: "bad id", wave: 1, spawnIndex: 0, row: 2, monsterProfile, combatProfile, hp: 240, speed: 10, localX: 238.4115 }
  }), { message: "INVALID_STUDIO_MONSTER_SPAWN_EVENT" });
});
