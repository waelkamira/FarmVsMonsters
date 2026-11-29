import test from "node:test";
import assert from "node:assert/strict";
import { createStudioMonsterProfile, resolveStudioMonsterRuntimeProfile, selectWeightedStudioMonster } from "../game/studio/monsterProfiles.mjs";

test("Studio monster profile stores editable base stats and presentation values", () => {
  const profile = createStudioMonsterProfile({ hp: 175, speed: 8, plantDamage: 16, attackIntervalMs: 1150 });
  assert.equal(profile.hp, 175);
  assert.equal(profile.speed, 8);
  assert.equal(profile.plantDamage, 16);
  assert.equal(profile.attackIntervalMs, 1150);
  assert.equal(profile.spawnWeight, 100);
  assert.equal(profile.firstWave, 1);
  assert.equal(profile.reactionProfile.hitDurationMs, 180);
});

test("validates every Studio-authored monster stat and reaction range", () => {
  assert.throws(() => createStudioMonsterProfile({ hp: 0 }), /hp/);
  assert.throws(() => createStudioMonsterProfile({ speed: 101 }), /speed/);
  assert.throws(() => createStudioMonsterProfile({ plantDamage: 1.5 }), /whole number/);
  assert.throws(() => createStudioMonsterProfile({ attackIntervalMs: 100 }), /attackIntervalMs/);
  assert.throws(() => createStudioMonsterProfile({ spawnWeight: -1 }), /spawnWeight/);
  assert.throws(() => createStudioMonsterProfile({ firstWave: 11 }), /firstWave/);
  assert.throws(() => createStudioMonsterProfile({ reactionProfile: { glowRadius: 50 } }), /glowRadius/);
});

test("runtime stats come directly from the Studio profile without a static archetype", () => {
  const profile = createStudioMonsterProfile({
    hp: 260, speed: 12, plantDamage: 22, attackIntervalMs: 900,
    widthScale: 1.2, heightScale: 1.4, incomingDamageMultiplier: 0.8,
    tint: "#9fc4e8", reactionProfile: { hitDurationMs: 210, glowRadius: 18, squashX: 1.2, squashY: 0.8, recoilPx: 8 }
  });
  const result = resolveStudioMonsterRuntimeProfile(profile);
  assert.equal(result.hp, 260);
  assert.equal(result.speed, 12);
  assert.equal(result.plantDamage, 22);
  assert.equal(result.attackIntervalMs, 900);
  assert.equal(result.widthScale, 1.2);
  assert.equal(result.heightScale, 1.4);
  assert.equal(result.incomingDamageMultiplier, 0.8);
  assert.equal(result.tint, "#9fc4e8");
  assert.equal(result.reactionProfile.recoilPx, 8);
});

test("weighted spawn selection respects Studio weights and first wave", () => {
  const monsters = [
    { id: "early", monsterProfile: createStudioMonsterProfile({ hp: 175, speed: 8, plantDamage: 16, attackIntervalMs: 1150, spawnWeight: 2, firstWave: 1 }) },
    { id: "late", monsterProfile: createStudioMonsterProfile({ hp: 175, speed: 8, plantDamage: 16, attackIntervalMs: 1150, spawnWeight: 8, firstWave: 4 }) },
    { id: "disabled", monsterProfile: createStudioMonsterProfile({ hp: 175, speed: 8, plantDamage: 16, attackIntervalMs: 1150, spawnWeight: 0 }) }
  ];
  assert.equal(selectWeightedStudioMonster(monsters, 2, () => 1).id, "early");
  assert.equal(selectWeightedStudioMonster(monsters, 4, () => 3).id, "late");
  assert.equal(selectWeightedStudioMonster(monsters, 0, () => 1), null);
  assert.equal(selectWeightedStudioMonster(monsters, 2, () => 99), null);
});
