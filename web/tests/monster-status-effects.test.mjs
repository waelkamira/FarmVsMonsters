import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  MONSTER_STATUS_EFFECT_DEFINITIONS,
  createMonsterStatusEffectProfile,
  resolveMonsterStatusEffect,
  resolveMonsterStatusEffectId
} from "../game/studio/monsterStatusEffects.mjs";
import { applyHitPointsDamage, calculateStatusEffectDamage } from "../game/rules/combatSimulation.mjs";
import { computeMonsterConfigHash, getRequiredMonsterTestScenarios } from "../game/studio/monsterLifecycle.mjs";
import { getEffect } from "../game/vfx/effects/effectLibrary.mjs";

test("the shared status catalog exposes all 23 canonical identifiers", async () => {
  assert.equal(MONSTER_STATUS_EFFECT_DEFINITIONS.length, 23);
  assert.ok(MONSTER_STATUS_EFFECT_DEFINITIONS.every((item) => item.enabled), "all canonical effects are enabled for newly added monsters by default");
  assert.ok(MONSTER_STATUS_EFFECT_DEFINITIONS.every((item) => item.visualEffectId && getEffect(item.visualEffectId)), "all canonical status effects resolve to a previewable visual effect");
  const uploadedEngine = await readFile(new URL("../game/vfx/effects/PVZStatusEffects.mjs", import.meta.url), "utf8");
  const uploadedIds = ["electric", "chill", "freeze", "burn", "poison", "fume", "butter", "sap", "hypno", "shrink", "knock", "splash", "explode", "squash", "mine", "chomp", "blow", "magnet", "spikes", "stun", "laser", "plasma", "tangle"];
  assert.ok(uploadedIds.every((id) => uploadedEngine.includes(id + ":{")), "the uploaded PVZ engine retains all canonical effect implementations");
  const battleScene = await readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(battleScene, /PVZStatusEffects\.init\(this\)/);
  assert.match(battleScene, /this\.attachPVZStatusEffects\(monsterRecord, monster01Sprite\)/);
  assert.match(battleScene, /collectRigSprites\(monster\.studioRig\.root\)/);
  assert.match(battleScene, /PVZStatusEffects\.attach\(this, proxy, \{ targetSprite: sprite, targetTint \}\)/);
  assert.match(uploadedEngine, /target\.scaleX\*=m\.sx\/l\.sx/);
  assert.match(battleScene, /monster\.pvzStatusFx\.add\(binding\.id/);
  assert.match(battleScene, /resetMonsterStatusEffectsForTest/);
  assert.match(battleScene, /this\.isStudioPlaytest\) this\.resetMonsterStatusEffectsForTest\(monster\)/);
  assert.match(battleScene, /this\.emitMonsterEvent\(monster, command, \{ effectId \}\)/);
  assert.match(battleScene, /binding\.instantDamage/);
  assert.match(battleScene, /statusModifiers\.charmed/);
  assert.match(battleScene, /this\.incomingMonsterDamageMultiplier\(monster, binding\.ignoreArmor === true\)/);
  assert.match(battleScene, /this\.incomingMonsterDamageMultiplier\(monster, effect\.ignoreArmor === true\)/);
  assert.doesNotMatch(battleScene, /monster\?\.ignoreArmor/);
  assert.match(battleScene, /pullStrength: binding\.pullStrength/);
  assert.match(battleScene, /const stackCount = Math\.min\(binding\.maxStacks/);
  assert.match(battleScene, /damagePerSecond: binding\.damagePerSecond \* stackCount/);
  assert.match(battleScene, /this\.isStudioPlaytest \? Math\.min\(statusDamage, Math\.max\(0, monster\.hp - 1\)\)/);
  assert.match(battleScene, /Math\.min\(damage, Math\.max\(0, monster\.hp - 1\)\)/);
  assert.match(battleScene, /monster\.hp = Math\.max\(1, Number\(monster\.maxHp\)/);
  const editor = await readFile(new URL("../app/studio/single-image/MonsterStatusEffectsEditor.jsx", import.meta.url), "utf8");
  const arena = await readFile(new URL("../app/studio/single-image/MonsterTestArena.jsx", import.meta.url), "utf8");
  assert.match(arena, /monsterStatusEffects:asset\?\.monsterStatusEffects/);
  assert.match(arena, /status-effect-mine/);
  assert.match(editor, /onPreview\?\.\(selected\.id,item\)/);
  assert.match(editor, /config\.instantDamage/);
  assert.match(editor, /config\.maxStacks/);
  assert.match(editor, /config\.scaleMultiplier/);
  assert.match(editor, /config\.knockbackDistance/);
  assert.match(editor, /config\.charmed/);
  assert.match(editor, /config\.ignoreArmor/);
  assert.match(editor, /selected\.id==="freeze"/);
  const singleImagePage = await readFile(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImagePage, /PVZStatusEffects\.attach\(this,sprite\)/);
  assert.doesNotMatch(singleImagePage, /^import\s+(?:\*\s+as\s+Phaser|.*PVZStatusEffects).*from\s+["\x27](?:phaser|.*PVZStatusEffects).*["\x27];/m);
  assert.match(singleImagePage, /import\(["\x27]phaser["\x27]\)/);
  assert.match(singleImagePage, /fx\.add\(statusPreview\.id/);
  assert.match(singleImagePage, /sim-effect-overlay/);
  assert.match(editor, /onPreview\?\.\(selected\.id,item\)/);
  assert.match(uploadedEngine, /visual\.intensity/);
  assert.match(uploadedEngine, /visual\.scale/);
  assert.match(uploadedEngine, /visual\.speed/);
  assert.match(uploadedEngine, /visual\.durationMs/);
  assert.match(uploadedEngine, /visual\.offsetX/);
  assert.match(uploadedEngine, /visual\.offsetY/);
  assert.match(uploadedEngine, /visual\.rotation/);
  assert.match(battleScene, /visual: binding\.visual/);
  assert.match(battleScene, /sprite\.once\("destroy", onSpriteDestroy\)/);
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
  assert.equal(legacyElectric.stateId, electric.stateId);
  assert.equal(resolveMonsterStatusEffect(profile, "burn").stateId, "burn");
  assert.equal(resolveMonsterStatusEffect(profile, "poison").stateId, "poison");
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
  assert.deepEqual(profile.effects.burn.visual, {
    intensity: 1, scale: 1, speed: 1, durationMs: 0, alpha: 1,
    offsetX: 0, offsetY: 0, rotation: 0
  });
  const tuned = createMonsterStatusEffectProfile({ effects: { burn: { visual: {
    intensity: 2.5, scale: 1.8, speed: 0.75, durationMs: 1200, alpha: 0.6,
    offsetX: 24, offsetY: -18, rotation: 35
  } } } });
  assert.deepEqual(tuned.effects.burn.visual, {
    intensity: 2.5, scale: 1.8, speed: 0.75, durationMs: 1200, alpha: 0.6,
    offsetX: 24, offsetY: -18, rotation: 35
  });
  assert.equal(resolveMonsterStatusEffect(profile, "chill"), null);
  assert.equal(resolveMonsterStatusEffect(profile, "not-a-status"), null);
});

test("all gameplay modifiers are normalized and permanent charm remains applicable", () => {
  const profile = createMonsterStatusEffectProfile({
    effects: {
      mine: { instantDamage: 180, verticalImpulse: 210 },
      hypno: { durationMs: 0, charmed: true },
      fume: { ignoreArmor: true },
      freeze: { cumulativeHits: 5, fullHoldMs: 2500, recoveryIntervalMs: 400 }
    }
  });
  assert.equal(profile.effects.mine.instantDamage, 180);
  assert.equal(profile.effects.mine.verticalImpulse, 210);
  assert.equal(profile.effects.hypno.durationMs, 0);
  assert.equal(profile.effects.hypno.charmed, true);
  assert.equal(resolveMonsterStatusEffect(profile, "hypno").id, "hypno");
  assert.equal(profile.effects.fume.ignoreArmor, true);
  assert.equal(profile.effects.burn.maxStacks, 3);
  assert.equal(profile.effects.electric.maxStacks, 1);
  assert.equal(profile.effects.freeze.cumulativeHits, 5);
  assert.equal(profile.effects.freeze.fullHoldMs, 2500);
  assert.equal(profile.effects.freeze.recoveryIntervalMs, 400);
  assert.equal(resolveMonsterStatusEffectId("dirt-pop"), "mine");
  assert.equal(resolveMonsterStatusEffectId("lightning-strike"), "laser");
  assert.equal(resolveMonsterStatusEffectId("magic-sparkle"), "hypno");
});

test("instant and over-time status damage applies armor unless that effect explicitly ignores it", () => {
  const profile = createMonsterStatusEffectProfile();
  const armoredDamage = 40;
  const armorMultiplier = 0.25;
  const incomingMultiplier = 1;
  const cases = [
    { source: "instant", effect: resolveMonsterStatusEffect(profile, "burn"), expectedHp: 90 },
    { source: "damage-over-time", effect: resolveMonsterStatusEffect(profile, "burn"), expectedHp: 90 },
    { source: "instant", effect: resolveMonsterStatusEffect(profile, "fume"), expectedHp: 60 },
    { source: "damage-over-time", effect: resolveMonsterStatusEffect(profile, "fume"), expectedHp: 60 }
  ];

  assert.equal(profile.effects.burn.ignoreArmor, false);
  assert.equal(profile.effects.fume.ignoreArmor, true);
  for (const { source, effect, expectedHp } of cases) {
    const appliedDamage = calculateStatusEffectDamage(
      armoredDamage,
      armorMultiplier,
      incomingMultiplier,
      effect.ignoreArmor
    );
    assert.equal(
      applyHitPointsDamage(100, appliedDamage).hp,
      expectedHp,
      source + " damage from " + effect.id
    );
  }
});

test("enabled status effects add matching status scenarios to monster readiness tests", () => {
  const profile = createMonsterStatusEffectProfile();
  const scenarios = getRequiredMonsterTestScenarios({
    singleImageProfile: { states: {} },
    monsterStatusEffects: profile,
    monsterBehavior: { attacks: [], events: {} },
    combat: { mode: "melee" }
  });
  for (const scenario of ["status-effect-electric", "status-effect-freeze", "status-effect-burn", "status-effect-poison", "status-effect-mine", "status-effect-hypno", "status-effect-stun"]) {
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
  const visualChanged = createMonsterStatusEffectProfile({
    effects: { burn: { visual: { intensity: 2, offsetX: 24 } } }
  });
  assert.notEqual(
    computeMonsterConfigHash({ monsterStatusEffects: baseline }),
    computeMonsterConfigHash({ monsterStatusEffects: visualChanged })
  );
});


test("status overlays start at the target sprite scale before the first update tick", async () => {
  const engine = await readFile(new URL("../game/vfx/effects/PVZStatusEffects.mjs", import.meta.url), "utf8");
  const overlayStart = engine.indexOf("e.ov=(col,bl='ADD')");
  const overlayEnd = engine.indexOf(";this.f.add(o)", overlayStart);
  assert.ok(overlayStart >= 0 && overlayEnd > overlayStart);
  const overlay = engine.slice(overlayStart, overlayEnd);
  assert.match(overlay, /setScale\(sp\.scaleX,sp\.scaleY\)/, "the silhouette overlay must never render once at native texture size");
  assert.match(overlay, /setFlipX\(sp\.flipX\)/, "the overlay must match the monster facing immediately");
});

test("burn status does not create an oversized full-frame glow behind the monster", async () => {
  const engine = await readFile(new URL("../game/vfx/effects/PVZStatusEffects.mjs", import.meta.url), "utf8");
  const burnStart = engine.indexOf("burn:{");
  const burnEnd = engine.indexOf("\npoison:{", burnStart);
  assert.ok(burnStart >= 0 && burnEnd > burnStart);
  const burn = engine.slice(burnStart, burnEnd);
  assert.match(burn, /const s=f\.s,sp=f\.sp,k=f\.W\*f\.S\/330\*p\.size,o=e\.ov\(0xff6a00\)/);
  assert.doesNotMatch(burn, /pvz_glow.*setScale\(f\.W\*f\.S\/64\*1\.7\)/);
  assert.match(burn, /scale:\{start:\.12\*k,end:\.38\*k\}/, "burn smoke must stay small relative to monster size");
  assert.match(burn, /alpha:\{start:\.2,end:0\}/, "burn smoke must remain faint rather than form a dark silhouette");
  assert.doesNotMatch(burn, /scale:\{start:\.5\*k,end:1\.9\*k\}/);
  assert.match(burn, /e\.em\('pvz_flame'/);
});

test("burn transitions from flame to a charred ash phase before it expires", async () => {
  const engine = await readFile(new URL("../game/vfx/effects/PVZStatusEffects.mjs", import.meta.url), "utf8");
  const burnStart = engine.indexOf("burn:{");
  const burnEnd = engine.indexOf("\npoison:{", burnStart);
  const burn = engine.slice(burnStart, burnEnd);
  assert.ok(burn.includes("phase=Math.max(0,Math.min(1,(elapsed-1700)/800))"));
  assert.ok(burn.includes("ash.setAlpha(.82*phase)"));
  assert.ok(burn.includes("emitter.stop?.()"));
  assert.ok(burn.includes("tint=0x625d55"));
  assert.ok(burn.includes("tint:[0xaaa49a,0x706b63,0x45413c]"));
});
