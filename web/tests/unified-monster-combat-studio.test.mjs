import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createDefaultUnifiedMonsterCombatProfile, normalizeUnifiedMonsterCombatProfile } from "../game/studio/unifiedMonsterCombatProfile.mjs";
import { updateStudioAuthoringProfile } from "../game/studio/authoringProfiles.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";
import { createMonsterProductionConfig, computeMonsterConfigHash } from "../game/studio/monsterLifecycle.mjs";
import { cloneStudioAsset, createStudioAssetRevision, restoreStudioAssetRevision } from "../game/studio/assetVersions.mjs";
import { resolveUnifiedMonsterFrameGeometry } from "../game/rules/unifiedMonsterFrameGeometry.mjs";

const monster = {
  id: "m-unified",
  type: "monster",
  name: "Unified monster",
  path: "/assets/monsters/m-unified.webp",
  status: "draft",
  revision: 1,
  combat: { damage: 30, cooldownMs: 1800 }
};

function validProfile(asset = monster) {
  const profile = createDefaultUnifiedMonsterCombatProfile(asset);
  return profile;
}

test("trimmed Atlas geometry resolves percentages against the full source frame and mirrors trim offsets", () => {
  const input = {
    visibleBounds: { left: 120, top: 210, width: 100, height: 80 },
    frameData: {
      sourceSize: { w: 100, h: 80 },
      spriteSourceSize: { x: 20, y: 10, w: 50, h: 40 }
    },
    spriteScaleX: 2,
    spriteScaleY: 2
  };
  const normal = resolveUnifiedMonsterFrameGeometry(input);
  assert.equal(normal.left, 80);
  assert.equal(normal.top, 190);
  assert.equal(normal.width, 200);
  assert.equal(normal.height, 160);
  assert.equal(normal.centerX, 180);
  const mirrored = resolveUnifiedMonsterFrameGeometry({ ...input, flipX: true });
  assert.equal(mirrored.left, 60);
  assert.equal(mirrored.centerX, 160);
});

test("default unified monster profile exposes editable v4 movement, collision, state clips and attack fields", () => {
  const profile = createDefaultUnifiedMonsterCombatProfile(monster);
  assert.equal(profile.kind, "monster");
  assert.equal(profile.movement.speedLevel, 1);
  const legacyProfile = { ...profile, movement: { ...profile.movement } };
  delete legacyProfile.movement.speedLevel;
  assert.equal(normalizeUnifiedMonsterCombatProfile(legacyProfile, monster, []).movement.speedLevel, 1);
  assert.deepEqual(profile.movement, {
    canMove: true, stopWhenAttacking: true,
    onNoTarget: "advance", onOutOfRange: "advance",
    onAllOnCooldown: "wait", resumeAfterTargetLost: true, speedLevel: 1
  });
  assert.equal(profile.collision.widthPct, 30);
  assert.equal(profile.globalCooldownMs, 0);
  assert.equal(profile.attacks[0].interruptible, "windup_only");
  const faster = normalizeUnifiedMonsterCombatProfile({
    ...profile, movement: { ...profile.movement, speedLevel: 10 }
  }, monster, []);
  assert.equal(faster.movement.speedLevel, 10);
  assert.equal(profile.attacks[0].clip.releaseFrame, 1, "impact defaults to the first attack frame");
  assert.equal(profile.attacks[0].clip.reloadDoneFrame, 48);
  assert.equal(profile.targeting.blockersOnly, false);
});

test("defense-only monster targeting is opt-in and remains editable", () => {
  const profile = validProfile();
  assert.equal(profile.targeting.blockersOnly, false, "new monsters should attack any plant in their lane");
  profile.targeting.blockersOnly = true;
  const normalized = normalizeUnifiedMonsterCombatProfile(profile, monster, []);
  assert.equal(normalized.targeting.blockersOnly, true, "an explicit Studio defense-only setting must be preserved");
});

test("legacy Studio monster melee and projectile settings migrate into the unified profile", () => {
  const meleeAndProjectile = createDefaultUnifiedMonsterCombatProfile({
    ...monster,
    combat: {
      mode: "projectile", damage: 40, cooldownMs: 2100,
      projectile: { id: "shared-shot", path: "/assets/projectiles/shared-shot.webp" }
    },
    projectileTextureKey: "studio-projectile-shared-shot",
    monsterBehavior: {
      attacks: [
        { id: "bite-heavy", kind: "melee", damageMultiplier: 1.5, cooldownMs: 900 },
        { id: "ranged-shot", kind: "projectile", projectile: { range: 760, speed: 500 } }
      ]
    }
  });
  assert.deepEqual(meleeAndProjectile.attacks.map((attack) => attack.id), ["bite-heavy", "ranged-shot"]);
  assert.equal(meleeAndProjectile.attacks[0].means, "bite");
  assert.equal(meleeAndProjectile.attacks[0].range, "close");
  assert.equal(meleeAndProjectile.attacks[0].damage, 60);
  assert.equal(meleeAndProjectile.attacks[0].cooldownMs, 900);
  assert.equal(meleeAndProjectile.attacks[1].means, "projectile");
  assert.equal(meleeAndProjectile.attacks[1].rangeStage, 6, "legacy 760px projectile range migrates to six cell stages");
  assert.equal(meleeAndProjectile.attacks[1].maxRange, 760);
  assert.equal(meleeAndProjectile.attacks[1].projectile.key, "studio-projectile-shared-shot");
});

test("legacy projectile pixel ranges migrate to grid-cell stages unless a stage is explicitly authored", () => {
  const legacy = createDefaultUnifiedMonsterCombatProfile({
    ...monster,
    combat: { mode: "projectile", projectileRange: 500, projectile: { id: "shot-id", path: "/assets/projectiles/shot.webp" } },
    projectileTextureKey: "studio-projectile-shot"
  });
  assert.equal(legacy.attacks[0].rangeStage, 4);
  const explicit = createDefaultUnifiedMonsterCombatProfile({
    ...monster,
    combat: { mode: "projectile", projectile: { id: "shot-id", path: "/assets/projectiles/shot.webp" } },
    projectileTextureKey: "studio-projectile-shot",
    monsterBehavior: { attacks: [{ id: "authored-stage", kind: "projectile", rangeStage: 2, projectile: { range: 760 } }] }
  });
  assert.equal(explicit.attacks[0].rangeStage, 2, "the Studio cell selector takes precedence over legacy pixel distance");
});

test("a projectile monster with no explicit attack list defaults to contact range", () => {
  const profile = createDefaultUnifiedMonsterCombatProfile({
    ...monster,
    combat: {
      mode: "projectile", damage: 25, cooldownMs: 1500,
      projectile: { id: "shot-id", path: "/assets/projectiles/shot.webp" }
    },
    projectileTextureKey: "studio-projectile-shot"
  });
  assert.equal(profile.attacks.length, 1);
  assert.equal(profile.attacks[0].means, "projectile");
  assert.equal(profile.attacks[0].rangeStage, 1);
  assert.equal(profile.attacks[0].range, "close");
  assert.equal(profile.attacks[0].maxRange, 1);
  assert.equal(profile.attacks[0].projectile.assetId, "shot-id");
  assert.equal(profile.attacks[0].projectile.key, "studio-projectile-shot");
});

test("monster melee range stages cover zero through seven empty grid cells", () => {
  for (const [rangeStage, expected] of [[1, "close"], [2, "medium"], [3, "medium"], [4, "medium"], [5, "long"], [6, "long"], [7, "long"], [8, "long"]]) {
    const profile = createDefaultUnifiedMonsterCombatProfile({
      ...monster,
      monsterBehavior: { attacks: [{ id: "range-test", kind: "melee", rangeStage }] }
    });
    assert.equal(profile.attacks[0].range, expected, `stage ${rangeStage}`);
  }
});

test("a monster without a valid saved projectile retains its default unified melee bite", () => {
  const profile = createDefaultUnifiedMonsterCombatProfile({
    ...monster,
    combat: { mode: "projectile", damage: 30, cooldownMs: 1800 }
  });
  assert.equal(profile.attacks.length, 1);
  assert.equal(profile.attacks[0].means, "bite");
  assert.equal(profile.attacks[0].rangeStage, 1);
});

test("default monster combat profile derives attack and state timing from imported Atlas animations", () => {
  const atlasAsset = {
    ...monster,
    atlasFrameConfig: { fps: 12 },
    atlasAnimations: {
      attack: { fps: 10, frames: Array.from({ length: 15 }, (_, index) => index) },
      walk: { fps: 12, frames: Array.from({ length: 8 }, (_, index) => index) },
      hurt: { fps: 12, frames: Array.from({ length: 4 }, (_, index) => index) },
      death: { fps: 12, frames: Array.from({ length: 20 }, (_, index) => index) }
    }
  };
  const profile = createDefaultUnifiedMonsterCombatProfile(atlasAsset);
  assert.equal(profile.attacks[0].atlasAnimation, "attack");
  assert.equal(profile.attacks[0].clip.fps, 10);
  assert.equal(profile.attacks[0].clip.endFrame, 15);
  assert.equal(createDefaultUnifiedMonsterCombatProfile({ ...atlasAsset, monsterBehavior: { attacks: [{ id: "custom-start", clip: { startFrame: 5, endFrame: 15 } }] } }).attacks[0].clip.releaseFrame, 5);
  assert.equal(profile.attacks[0].clip.releaseFrame, 1, "Atlas attack impact is automatic at the first configured frame");
  assert.equal(profile.clips.states.idle_or_walk.endFrame, 8);
  assert.equal(profile.clips.states.hurt.endFrame, 4);
  assert.equal(profile.clips.states.death.endFrame, 20);
  assert.equal(normalizeUnifiedMonsterCombatProfile(profile, atlasAsset, []).attacks[0].clip.file, "");
});

test("implicit legacy projectile loadouts default to contact and explicit zero range remains contact", () => {
  const profile = createDefaultUnifiedMonsterCombatProfile({
    ...monster,
    combat: { mode: "projectile", damage: 25, cooldownMs: 1500, projectile: { id: "shot-id", path: "/assets/projectiles/shot.webp" } },
    projectileTextureKey: "studio-projectile-shot"
  });
  assert.equal(profile.attacks[0].rangeStage, 1);
  assert.equal(profile.attacks[0].range, "close");
  assert.equal(profile.attacks[0].maxRange, 1);
  const contactProfile = createDefaultUnifiedMonsterCombatProfile({
    ...monster,
    combat: { mode: "projectile", projectileRange: 0, projectile: { id: "shot-id", path: "/assets/projectiles/shot.webp" } },
    projectileTextureKey: "studio-projectile-shot"
  });
  assert.equal(contactProfile.attacks[0].rangeStage, 1);
  assert.equal(contactProfile.attacks[0].range, "close");
  assert.equal(contactProfile.attacks[0].maxRange, 1);
});

test("Atlas attack release and windup frames survive profile normalization", () => {
  const atlasAsset = {
    ...monster,
    atlasAnimations: {
      attack: { fps: 12, frames: Array.from({ length: 16 }, (_, index) => index) }
    }
  };
  const profile = createDefaultUnifiedMonsterCombatProfile({
    ...atlasAsset,
    monsterBehavior: {
      attacks: [{
        id: "timed-bite",
        kind: "melee",
        clip: {
          startFrame: 3,
          endFrame: 16,
          releaseFrame: 9,
          windupEndFrame: 7,
          reloadDoneFrame: 14
        }
      }]
    }
  });
  const normalized = normalizeUnifiedMonsterCombatProfile(profile, atlasAsset, []);
  assert.equal(normalized.attacks[0].clip.startFrame, 3);
  assert.equal(normalized.attacks[0].clip.releaseFrame, 9);
  assert.equal(normalized.attacks[0].clip.windupEndFrame, 7);
  assert.equal(normalized.attacks[0].clip.reloadDoneFrame, 14);
});

test("unified combat editor exposes the saved attack release frame and shared 1–10 movement speed control", async () => {
  const editor = await readFile(new URL("../app/fx-studio/UnifiedMonsterCombatEditor.jsx", import.meta.url), "utf8");
  assert.match(editor, /"releaseFrame"/);
  assert.match(editor, /releaseFrame:"إطار إطلاق الهجوم"/);
  assert.match(editor, /type="range" min="1" max="10" step="0\.1"/);
  assert.match(editor, /patchMovement\("speedLevel"/);
  assert.match(editor, /profile\.movement\?\.speedLevel \?\? 1/);
});

test("Atlas-native profile normalization needs no external video and retains user-editable settings", () => {
  const profile = validProfile();
  profile.attacks[0].damage = 77;
  profile.attacks[0].rangeHysteresis = 1.2;
  profile.movement.onAllOnCooldown = "hold";
  const normalized = normalizeUnifiedMonsterCombatProfile(profile, monster, []);
  assert.equal(normalized.id, monster.id);
  assert.equal(normalized.attacks[0].damage, 77);
  assert.equal(normalized.attacks[0].rangeHysteresis, 1.2);
  assert.equal(normalized.movement.onAllOnCooldown, "hold");
});

test("clip paths must stay inside the asset tree and use a supported video extension", () => {
  const profile = validProfile();
  profile.attacks[0].clip.file = "../../private/attack.mp4";
  assert.throws(() => normalizeUnifiedMonsterCombatProfile(profile, monster, []), /safe MP4\/WebM file/);
  profile.attacks[0].clip.file = "/assets/monsters/clips/attack.json";
  assert.throws(() => normalizeUnifiedMonsterCombatProfile(profile, monster, []), /safe MP4\/WebM file/);
});

test("projectile attacks resolve only active saved Studio projectile assets", () => {
  const profile = validProfile();
  profile.attacks[0].means = "projectile";
  profile.attacks[0].projectile = { assetId: "shared-shot", speed: 500 };
  const assets = [{
    id: "shared-shot", type: "projectile", status: "draft",
    path: "/assets/projectiles/shared/shared-shot.webp"
  }];
  const normalized = normalizeUnifiedMonsterCombatProfile(profile, monster, assets);
  assert.equal(normalized.attacks[0].projectile.assetId, "shared-shot");
  assert.equal(normalized.attacks[0].projectile.key, "studio-monster-projectile-shared-shot");
  assert.equal(normalized.attacks[0].projectile.speed, 500);
  assert.throws(() => normalizeUnifiedMonsterCombatProfile(profile, monster, []), /saved, active projectile/);
});

test("Atlas authoring profile save validates unified combat and writes only the monster profile field", () => {
  const profile = validProfile();
  const updated = updateStudioAuthoringProfile(monster, "unifiedMonsterCombat", profile, []);
  assert.deepEqual(updated.unifiedCombatProfile, profile);
  assert.throws(() => updateStudioAuthoringProfile({ ...monster, type: "plant" }, "unifiedMonsterCombat", profile, []), /only be saved for monsters|cannot be applied to a plant/);
});

test("monster release hashes include unified combat settings", () => {
  const first = createMonsterProductionConfig({ ...monster, unifiedCombatProfile: validProfile() });
  const changed = createMonsterProductionConfig({
    ...monster,
    unifiedCombatProfile: { ...validProfile(), globalCooldownMs: 900 }
  });
  assert.notEqual(computeMonsterConfigHash(first), computeMonsterConfigHash(changed));
});

test("published monster catalog retains unified combat and saved projectile references", () => {
  const profile = validProfile();
  const record = createStudioCatalogRecord({
    ...monster,
    monsterProfile: { baseArchetype: "standard" },
    unifiedCombatProfile: profile
  });
  assert.deepEqual(record.unifiedCombatProfile, profile);
});

test("asset revisions, restore and clone preserve unified combat profile", () => {
  const profile = validProfile();
  const original = { ...monster, unifiedCombatProfile: profile };
  const revision = createStudioAssetRevision(original, { ...original, name: "Changed" });
  assert.deepEqual(revision.versions[0] && revision.versions[0].unifiedCombatProfile, profile);
  const restored = restoreStudioAssetRevision(revision, 1);
  assert.deepEqual(restored.unifiedCombatProfile, profile);
  const cloned = cloneStudioAsset(original, "m-unified-copy", "Copy");
  assert.equal(cloned.unifiedCombatProfile.id, "m-unified-copy");
  assert.deepEqual(cloned.unifiedCombatProfile.attacks, profile.attacks);
});

test("Atlas Import exposes the unified monster editor only for selected monsters", async () => {
  const importer = await readFile(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
  const editor = await readFile(new URL("../app/fx-studio/UnifiedMonsterCombatEditor.jsx", import.meta.url), "utf8");
  assert.ok(importer.includes("UnifiedMonsterCombatEditor"));
  assert.match(importer, /selectedCharacter\.type === "monster"/);
  assert.match(importer, /draftMode[\s\S]*?onDraftChange=/);
  for (const field of ["globalCooldownMs", "rangeHysteresis", "interruptible", "sourceOffsetFrame", "reloadDoneFrame", "hitAreaPct", "collision", "onAllOnCooldown"]) {
    assert.ok(editor.includes(field), "missing Atlas editor control for " + field);
  }
  assert.ok(editor.includes('profileType: "unifiedMonsterCombat"'));
  assert.ok(editor.includes("Atlas-native clips need no video file") || editor.includes("حركات Atlas المستوردة مباشرة"));
  assert.ok(editor.includes("atlasAnimation"));
  assert.ok(editor.includes("blockersOnly"));
  assert.ok(editor.includes("استهداف النباتات الدفاعية فقط"));
});

test("every spawned Studio monster is routed through the unified engine without an Atlas fallback", async () => {
  const scene = await readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.ok(scene.includes("advanceUnifiedCombat"));
  assert.ok(scene.includes("monster.speed * statusModifiers.speedMultiplier * jump.movementMultiplier"));
  assert.ok(scene.includes("profile.movement?.speedLevel"));
  assert.ok(scene.includes('["walk", "run"].includes(resolvedState) ? movementSpeedLevel : 1'));
  assert.ok(scene.includes("studioMonster.unifiedCombatProfile ||= createDefaultUnifiedMonsterCombatProfile(studioMonster, {"));
  assert.ok(scene.includes("defaultDamage: resolvedProfile.plantDamage"));
  assert.ok(scene.includes("defaultCooldownMs: resolvedProfile.attackIntervalMs"));
  assert.ok(scene.includes("this.updateUnifiedCombatMonster(monster, delta, statusModifiers)"));
  assert.ok(!scene.includes("this.updateAtlasCombatMonster(monster, delta, statusModifiers)"));
  assert.ok(!scene.includes("atlasCombat"), "BattleScene must not retain a parallel Atlas combat runtime");
  assert.ok(!scene.includes("atlasCombatRuntime"));
  assert.ok(scene.includes("resolveUnifiedEdgeDistance"));
  assert.ok(scene.includes("resolveUnifiedHitAreaBounds"));
  assert.ok(scene.includes("resolveUnifiedMonsterFrameGeometry"));
  const adapter = scene.slice(scene.indexOf("updateUnifiedCombatMonster(monster"), scene.indexOf("  updateMonsters(dt, delta) {"));
  assert.ok(adapter.includes("frameMetrics.centerX"));
  assert.ok(!adapter.includes("attacker.centerX"));
  assert.ok(adapter.includes("const combatTargets = isCharmed"));
  assert.ok(adapter.includes("const targetDirection = isCharmed ? 1 : -1"));
  assert.ok(adapter.includes("rangeStage: undefined"));
  assert.ok(adapter.includes("this.monsters.includes(plant)"));
  const updateLoop = scene.slice(scene.indexOf("  updateMonsters(dt, delta) {"), scene.indexOf("  freezeMonster(monster"));
  assert.ok(updateLoop.includes("this.updateUnifiedCombatMonster(monster, delta, statusModifiers)"));
  assert.ok(!updateLoop.includes("Every living plant blocks monsters in its own lane"));
  assert.ok(!updateLoop.includes("const charmedTarget = this.monsters"));
  assert.ok(!updateLoop.includes("if (statusModifiers.stunned && !statusModifiers.charmed)"));
});

test("release synchronization includes unified monster clips and projectile dependencies", async () => {
  const sync = await readFile(new URL("../scripts/sync-studio-source-assets.mjs", import.meta.url), "utf8");
  assert.ok(sync.includes("asset.unifiedCombatProfile?.attacks"));
  assert.ok(sync.includes("asset.unifiedCombatProfile.clips.file"));
  assert.ok(sync.includes("attack?.clip?.file).filter(Boolean)"));
  assert.ok(sync.includes("attack?.projectile?.assetId"));
});


test("Atlas-only attack animations resolve and play without legacy state texture keys", async () => {
  const scene = await readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  const methodStart = scene.indexOf("  playStudioAnimationState(view, asset, kind, requestedState");
  const methodEnd = scene.indexOf("  applySingleImageMonsterMotion(", methodStart);
  const method = scene.slice(methodStart, methodEnd);
  assert.ok(method.includes("(!asset?.stateAnimationTextureKeys && !asset?.atlasAnimations)"));
  assert.ok(method.includes("availableStates: resolvedStates"));
  assert.ok(method.includes("asset.stateAnimationTextureKeys?.[resolvedState]"));
});

test("monster attacks share the eight grid-distance stages and missing projectile ranges default to contact", () => {
  const profile = createDefaultUnifiedMonsterCombatProfile(monster);
  assert.equal(profile.attacks[0].rangeStage, 1);
  const projectileProfile = validProfile();
  projectileProfile.attacks[0].means = "projectile";
  projectileProfile.attacks[0].projectile = { assetId: "shared-shot" };
  delete projectileProfile.attacks[0].rangeStage;
  const assets = [{ id: "shared-shot", type: "projectile", status: "draft", path: "/assets/projectiles/shared/shared-shot.webp" }];
  const normalizedProjectile = normalizeUnifiedMonsterCombatProfile(projectileProfile, monster, assets).attacks[0];
  assert.equal(normalizedProjectile.rangeStage, 1);
  assert.equal(normalizedProjectile.maxRange, 1, "legacy projectile attacks without an authored range must not attack across the arena");
});


test("grid attack stages use normalized calibrated cell units without changing lane-coordinate collision widths", async () => {
  const scene = await readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  const adapterStart = scene.indexOf("  updateUnifiedCombatMonster(monster");
  const adapterEnd = scene.indexOf("  updateMonsters(dt, delta) {", adapterStart);
  const adapter = scene.slice(adapterStart, adapterEnd);
  assert.ok(adapter.includes("const attackerCell = this.resolveCombatGridCell(monster.x, monster.y, monster.combatGridCell)"));
  assert.ok(adapter.includes("cellSizePx: 1"), "combat range is measured in grid units rather than calibrated pixels");
  assert.ok(adapter.includes("resolveUnifiedGridAttackRangeUnits({ ...usableAttack, rangeStage })"));
  assert.ok(adapter.includes("collision.widthPx * 0.5 / lanePixelStep"));
  assert.ok(adapter.includes("const targetDirection = isCharmed ? 1 : -1"), "normal monsters must target forward; charmed monsters target opposing monsters");
  assert.ok(adapter.includes("direction: targetDirection"));
  assert.match(adapter, /if \(isCharmed\) \{[\s\S]*?distance - maxRange\) \/ lanePixelStep/,
    "charmed monster-to-monster collision movement retains its pixel-based distance contract");
});

test("monster combat editor uses progressive disclosure instead of showing every advanced control at once", async () => {
  const editor = await readFile(new URL("../app/fx-studio/UnifiedMonsterCombatEditor.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/fx-studio/fx-studio-additions.css", import.meta.url), "utf8");
  assert.match(editor, /<details className="fx-unified-editor-section">[\s\S]*الاستهداف والتصادم والحركة/);
  assert.match(editor, /<summary>مقاطع الحالات الأساسية<\/summary>/);
  assert.match(editor, /<details className="fx-unified-attack-details"/);
  assert.match(editor, /حفظ إعدادات القتال الموحد/);
  assert.match(styles, /Compact, progressive-disclosure layout for the unified monster editor/);
});
