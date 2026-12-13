import test from "node:test";
import assert from "node:assert/strict";
import { createStudioMonsterProfile, normalizeStudioMonsterProjectile, resolveStudioMonsterRuntimeProfile, selectWeightedStudioMonster } from "../game/studio/monsterProfiles.mjs";

test("creates a safe default monster profile with custom spawning disabled", () => {
  const profile = createStudioMonsterProfile();
  assert.equal(profile.baseArchetype, "standard");
  assert.equal(profile.spawnWeight, 0);
  assert.equal(profile.firstWave, 1);
});

test("normalizes legacy generic baseline names to the supported standard profile", () => {
  for (const baseArchetype of ["generic", "normal", "default", "basic", "standard"]) {
    assert.equal(createStudioMonsterProfile({ baseArchetype }).baseArchetype, "standard");
  }
});

test("supports implemented monster archetypes", () => {
  for (const archetype of ["standard", "tank", "fast", "ranged", "armored", "boss"]) {
    assert.equal(createStudioMonsterProfile({ baseArchetype: archetype }).baseArchetype, archetype);
  }
});

test("validates base archetype and every tunable range", () => {
  assert.throws(() => createStudioMonsterProfile({ baseArchetype: "unknown" }), /supported monster combat archetype/);
  assert.throws(() => createStudioMonsterProfile({ hpMultiplier: 4.1 }), /hpMultiplier/);
  assert.throws(() => createStudioMonsterProfile({ spawnWeight: -1 }), /spawnWeight/);
  assert.throws(() => createStudioMonsterProfile({ spawnWeight: 1.5 }), /whole number/);
  assert.throws(() => createStudioMonsterProfile({ firstWave: 11 }), /firstWave/);
});

test("applies custom combat multipliers without mutating the base profile", () => {
  const base = { hp: 100, speed: 20, plantDamage: 10, attackIntervalMs: 1000, widthScale: 1, heightScale: 1 };
  const custom = createStudioMonsterProfile({ hpMultiplier: 1.5, speedMultiplier: 0.8, damageMultiplier: 2, attackIntervalMultiplier: 1.2, widthScale: 1.3, heightScale: 1.1 });
  const result = resolveStudioMonsterRuntimeProfile(base, custom);
  assert.equal(result.hp, 150);
  assert.equal(result.speed, 16);
  assert.equal(result.plantDamage, 20);
  assert.equal(result.attackIntervalMs, 1200);
  assert.equal(result.widthScale, 1.3);
  assert.equal(base.hp, 100);
});

test("monster gameplay size percentage scales the full character in Runtime", () => {
  const base = { hp: 100, speed: 20, plantDamage: 10, attackIntervalMs: 1000, widthScale: 1, heightScale: 1 };
  const custom = createStudioMonsterProfile({ widthScale: 1.2, heightScale: 0.9 });
  const runtime = resolveStudioMonsterRuntimeProfile(base, custom, { sizePercent: 150 });
  assert.equal(Number(runtime.widthScale.toFixed(2)), 1.8);
  assert.equal(Number(runtime.heightScale.toFixed(2)), 1.35);
  const maximumRuntime = resolveStudioMonsterRuntimeProfile(base, custom, { sizePercent: 1000 });
  assert.equal(Number(maximumRuntime.widthScale.toFixed(2)), 12);
  assert.equal(Number(maximumRuntime.heightScale.toFixed(2)), 9);
});

test("weighted spawn selection respects first wave and zero-weight disabled monsters", () => {
  const monsters = [
    { id: "early", monsterProfile: createStudioMonsterProfile({ spawnWeight: 2, firstWave: 1 }) },
    { id: "late", monsterProfile: createStudioMonsterProfile({ spawnWeight: 8, firstWave: 4 }) },
    { id: "disabled", monsterProfile: createStudioMonsterProfile({ spawnWeight: 0 }) }
  ];
  assert.equal(selectWeightedStudioMonster(monsters, 2, () => 1).id, "early");
  assert.equal(selectWeightedStudioMonster(monsters, 4, () => 3).id, "late");
  assert.equal(selectWeightedStudioMonster(monsters, 1, () => 1).id, "early");
  assert.equal(selectWeightedStudioMonster(monsters, 0, () => 1), null);
  const chanceRolls = [99];
  assert.equal(selectWeightedStudioMonster(monsters, 2, () => chanceRolls.shift()), null);
});

test("normalizes monster projectile settings into a single runtime contract", () => {
  const base = { hp: 100, speed: 20, plantDamage: 10, attackIntervalMs: 1000, widthScale: 1, heightScale: 1 };
  const custom = createStudioMonsterProfile({ baseArchetype: "ranged", hpMultiplier: 2, speedMultiplier: 0.5, damageMultiplier: 3, attackIntervalMultiplier: 0.75 });
  const combat = {
    mode: "projectile",
    hp: 80,
    damage: 40,
    cooldownMs: 1200,
    range: 260,
    projectileSpeed: 720,
    projectileSizePercent: 140,
    projectileBaked: true,
    projectileCollisionRadius: 18,
    projectileTrajectoryType: "bezier",
    projectileLaunchOffsetX: 35,
    projectileLaunchOffsetY: -20,
    projectileTargetOffsetX: 12,
    projectileTargetOffsetY: -8,
    projectile: { id: "monster-shot", path: "/assets/projectiles/monster-shot.png", managed: true }
  };
  const runtime = resolveStudioMonsterRuntimeProfile(base, custom, combat);
  assert.equal(runtime.hp, 160);
  assert.equal(runtime.plantDamage, 120);
  assert.equal(runtime.attackIntervalMs, 900);
  assert.equal(runtime.attackRange, 260);
  assert.equal(runtime.projectileSpeed, 720);
  assert.equal(runtime.projectileCollisionRadius, 18);
  assert.equal(runtime.projectileTrajectoryType, "bezier");
  const projectile = normalizeStudioMonsterProjectile({ combat, fxProfile: { profile: { projectileAttachment: { assetId: "legacy-shot", path: "/assets/projectiles/legacy.png" } } } });
  assert.equal(projectile.assetId, "monster-shot");
  assert.equal(projectile.speed, 720);
  assert.equal(projectile.launchOffsetX, 35);
  assert.equal(projectile.launchOffsetY, -20);
  assert.equal(projectile.targetOffsetX, 12);
  assert.equal(projectile.targetOffsetY, -8);
  assert.equal(projectile.collisionRadius, 18);
  assert.equal(projectile.projectileBaked, true);
});

test("supports a managed single-image monster projectile without an FX attachment", () => {
  const combat = {
    mode: "projectile",
    projectileSpeed: 520,
    projectileSizePercent: 125,
    projectileTrajectoryType: "arc",
    projectile: { id: "managed-shot", path: "/assets/projectiles/managed-shot.png", managed: true }
  };
  const projectile = normalizeStudioMonsterProjectile({ combat });
  assert.equal(projectile.assetId, "managed-shot");
  assert.equal(projectile.anchor, null);
  assert.equal(projectile.speed, 520);
  assert.equal(projectile.sizePercent, 125);
  assert.equal(projectile.trajectoryType, "arc");
});
