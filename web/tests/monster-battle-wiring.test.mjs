import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const assetsRoute = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const monsterLifecycle = readFileSync(new URL("../game/studio/monsterLifecycle.mjs", import.meta.url), "utf8");
const testArena = readFileSync(new URL("../app/studio/single-image/MonsterTestArena.jsx", import.meta.url), "utf8");
const count = (needle) => scene.split(needle).length - 1;

test("BattleScene builds the unified event controller once and disposes it on shutdown", () => {
  assert.equal(count("createMonsterBattleEvents({ host: this.createMonsterEventHost() })"), 1);
  assert.equal(count("this.monsterEvents?.dispose();"), 1);
});

test("monsters attach their behavior at spawn and events tick with the paused-aware update loop", () => {
  assert.equal(count("this.monsterEvents?.attach(monsterRecord, studioMonster.monsterBehavior);"), 1);
  assert.equal(count("this.monsterEvents?.update(deltaMs);"), 1);
  const tick = scene.indexOf("this.monsterEvents?.update(deltaMs);");
  const updateBody = scene.slice(scene.indexOf("  update(_time, delta) {"), tick);
  assert.ok(updateBody.includes("this.isPaused"), "events must tick after the pause guard");
});

test("all monster damage reactions are routed through unified combat events", () => {
  assert.ok(scene.includes('const authoredHurt = this.emitMonsterEvent(monster, "hurt");'));
  assert.ok(scene.includes('if (!authoredHurt.hasSound) this.playMonsterHitSound();'));
  assert.ok(scene.includes('if (!this.emitMonsterEvent(monster, "death").hasSound) this.playMonsterDefeatSound();'));
  assert.ok(scene.includes('this.emitMonsterEvent(monster, "attack", { target: event.target, soundOnly: true })'));
  assert.ok(scene.includes('event.type === "direct-attack-release"'));
  assert.ok(scene.includes('event.type === "projectile-spawn"'));
  assert.ok(scene.includes("if (monster.hp > 0) monster.unifiedIncomingHit = true;"));
  assert.ok(!scene.includes("registerAtlasMonsterHurt"));
  assert.ok(!scene.includes("updateAtlasCombatMonster"));
  const damageBody = scene.slice(scene.indexOf("  applyMonsterDamage("), scene.indexOf("  damageMonsterIfNeeded("));
  assert.ok(damageBody.includes('emitMonsterEvent(monster, "hurt")'));
});

test("draft monster state animations receive preview URLs for the live arena", () => {
  const previewHelper = assetsRoute.slice(assetsRoute.indexOf("function addMonsterAttackProjectilePreviewUrls"), assetsRoute.indexOf("function addStatePreviewUrls"));
  assert.ok(previewHelper.includes("stateAnimations:Object.fromEntries"));
  assert.ok(previewHelper.includes("previewUrl:typeof state?.path==="));
  assert.ok(previewHelper.includes("animationStates:asset.animationStates.map"));
  assert.ok(scene.includes("const statePath = state?.previewUrl || state?.path"));
  assert.ok(scene.includes("this.load.image(key, statePath)"));
});

test("draft monster event sounds are loaded from their Studio preview URLs", () => {
  const loader = scene.slice(scene.indexOf("const queueStudioMonsterCatalog"), scene.indexOf('this.load.once("filecomplete-json-stage-encounter-config"'));
  assert.ok(loader.includes("const soundPath = sound?.previewUrl || sound?.path"));
  assert.ok(loader.includes('soundPath.startsWith("/api/studio/assets?preview=")'));
  assert.ok(loader.includes("this.load.audio(sound.key, soundPath)"));
  assert.ok(assetsRoute.includes('previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(sound.path):sound.path'));
});

test("monster sounds route through playSfx so global mute and volume are respected", () => {
  const host = scene.slice(scene.indexOf("  createMonsterEventHost() {"), scene.indexOf("  playAuthoredSfx("));
  assert.ok(host.includes("this.playAuthoredSfx("));
  assert.ok(host.includes("loop = false") || scene.includes("loop = false"));
  assert.ok(!host.includes("new AudioContext"));
  assert.ok(!host.includes("this.sound.play("));
  const authored = scene.slice(scene.indexOf("  playAuthoredSfx("), scene.indexOf("  playSfx(key"));
  assert.ok(authored.includes("this.cache.audio.exists(key)"));
  assert.ok(authored.includes("volume > 0"));
  assert.ok(!authored.includes("new AudioContext"));
});

test("catalog entries get a normalized behavior so old monsters without one still load", () => {
  assert.ok(scene.includes("hydrateUniversalMonsterBehavior(entry, entry.monsterProductionProfile?.behavior || entry.monsterBehavior)") && scene.includes("normalizeMonsterBehavior"));
});


test("monster catalog preloads every referenced authored attack projectile texture", () => {
  const loader = scene.slice(scene.indexOf("const queueStudioMonsterCatalog"), scene.indexOf('this.load.once("filecomplete-json-stage-encounter-config"'));
  assert.ok(loader.includes("hydrateUniversalMonsterBehavior(entry") && loader.includes("hydratedMonsterBehavior?.attacks || []"));
  assert.ok(loader.includes("const unifiedAttacks = entry.unifiedCombatProfile?.attacks || []"));
  assert.ok(loader.includes("for (const attack of [...behaviorAttacks, ...unifiedAttacks])"));
  assert.ok(loader.includes('(attack?.kind !== "projectile" && attack?.means !== "projectile") || attack.enabled === false'));
  assert.ok(loader.includes('projectile.key !== "studio-monster-projectile-" + projectile.assetId'));
  assert.ok(loader.includes("const projectilePath = projectile?.previewUrl || projectile?.path"));
  assert.ok(loader.includes('["/assets/projectiles/monsters/", "/assets/projectiles/plants/", "/assets/projectiles/shared/"].some((prefix) => projectilePath.startsWith(prefix))'));
  assert.ok(loader.includes('"/assets/projectiles/shared/"'));
  assert.ok(scene.includes('const animationKey = "studio-monster-projectile-" + monster.id'));
  assert.ok(scene.includes('sprite.play(animationKey)'));
  assert.ok(scene.includes('this.add.sprite(launchPoint.x, launchPoint.y, textureKey, hasFrames ? 0 : undefined)'));
  assert.ok(loader.includes('projectilePath.startsWith("/api/studio/assets?preview=")'));
  assert.ok(loader.includes("this.load.image(projectile.key, projectilePath)"));
  assert.ok(assetsRoute.includes('previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(projectile.path):projectile.path'));
  assert.ok(loader.includes("const combatProjectilePath = entry.combat?.projectile?.previewUrl || entry.combat?.projectile?.path"));
  assert.ok(loader.includes("this.load.image(projectileKey, combatProjectilePath)"));
  assert.ok(assetsRoute.includes('previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(asset.combat.projectile.path):asset.combat.projectile.path'));
});

test("authored single-image motion remains separate from unified combat projectile execution", () => {
  assert.ok(scene.includes("resolveSingleImageMonsterAuthoredMotion("));
  assert.ok(scene.includes("motionOverride:authoredMotion?.override||profile.stateMotionOverrides?.[visualState]"));
  assert.ok(scene.includes('event.type === "projectile-spawn"'));
  assert.ok(scene.includes("this.fireMonsterLoadoutProjectile(monster, event.target"));
  assert.ok(scene.includes("unifiedCombat: true"));
});

test("Atlas monster attack count resizes independent attack profiles with per-attack cooldown fields", () => {
  const editor = readFileSync(new URL("../app/fx-studio/UnifiedMonsterCombatEditor.jsx", import.meta.url), "utf8");
  assert.match(editor, /function setAttackCount\(requestedCount\)/);
  assert.match(editor, /عدد الهجمات المستقلة/);
  assert.match(editor, /value=\{attack\.cooldownMs\}/);
  assert.match(editor, /value=\{attack\.rangeStage \?\? 1\}/);
});

test("unified projectile attacks respect their Atlas rangeStage and independent attack cooldowns", () => {
  const profile = readFileSync(new URL("../game/studio/unifiedMonsterCombatProfile.mjs", import.meta.url), "utf8");
  const engine = readFileSync(new URL("../game/rules/unifiedCombatEngine.mjs", import.meta.url), "utf8");
  const runtime = scene.slice(scene.indexOf("  updateUnifiedCombatMonster(monster"), scene.indexOf("  updateMonsters(dt, delta)"));
  assert.match(runtime, /resolveUnifiedGridAttackRangeUnits\(\{ \.\.\.usableAttack, rangeStage \}\)/);
  assert.doesNotMatch(runtime, /maxRange: COLUMNS - 1/);
  assert.match(runtime, /selectNearestLaneTarget\(\{/);
  assert.match(profile, /raw\.cooldownMs/);
  assert.match(engine, /state\.attackReadyAt\[attack\.id\] = state\.timeMs \+ attack\.cooldownMs/);
  assert.match(engine, /profile\.attacks\.length <= 1 && state\.globalReadyAt > state\.timeMs/);
});

test("plant projectile targeting uses the authored Atlas range and independent attack slots", () => {
  const cadence = readFileSync(new URL("../game/studio/plantAttackCadence.mjs", import.meta.url), "utf8");
  const plantRuntime = scene.slice(scene.indexOf("  updatePlants(delta)"), scene.indexOf("  spawnStudioEnergy("));
  assert.match(plantRuntime, /normalizePlantAttackCooldowns/);
  assert.match(plantRuntime, /findReadyPlantAttackIndex/);
  assert.match(plantRuntime, /plantRangeStage === 1 \? 0 : plantRangeStage/);
  assert.doesNotMatch(plantRuntime, /studioProfile\?\.mode === "projectile"\s*\?\s*COLUMNS - 1/);
  assert.match(cadence, /export function normalizePlantAttackCooldowns/);
  assert.match(cadence, /export function advancePlantAttackCooldowns/);
});

test("legacy melee attack settings are migrated to editable unified attacks", () => {
  const profile = readFileSync(new URL("../game/studio/unifiedMonsterCombatProfile.mjs", import.meta.url), "utf8");
  assert.ok(profile.includes("raw.damageMultiplier"));
  assert.ok(profile.includes("raw.cooldownMs"));
  assert.ok(profile.includes("const attackDamage = Number.isFinite(rawDamage)"));
  assert.ok(profile.includes("Math.round(defaultDamage * (Number.isFinite(rawDamageMultiplier)"));
  assert.ok(profile.includes("cooldownMs: Math.max(0, Number(raw.cooldownMs)"));
  assert.ok(scene.includes('event.type === "direct-attack-release"'));
  assert.ok(scene.includes("plant.hp = applyHitPointsDamage(plant.hp, damage).hp"));
});

test("the embedded arena records only scenarios observed through live BattleScene transitions", () => {
  assert.ok(scene.includes('import { getRequiredMonsterTestScenarios } from "../studio/monsterLifecycle.mjs";'));
  assert.ok(scene.includes("getRequiredMonsterTestScenarios({ singleImageProfile: monster?.studioMonster?.singleImageProfile"));
  assert.ok(scene.includes('this.recordStudioMonsterTestScenario(monster, "jump")'));
  assert.ok(scene.includes('this.recordStudioMonsterTestScenario(monster, "land")'));
  assert.ok(scene.includes('this.recordStudioMonsterTestScenario(monster, "run")'));
  assert.ok(scene.includes('this.recordStudioMonsterTestScenario(monsterRecord, "spawn")'));
  assert.ok(scene.includes('this.emitMonsterEvent(monster, "hurt-heavy")'));
  assert.ok(scene.includes('this.emitMonsterEvent(shot.monster, "projectile-impact"'));
});


test("test arena target is added only after BattleScene initializes its plant and monster collections", () => {
  assert.ok(scene.indexOf("this.plants = [];") < scene.indexOf("this.plants.push(this.testArenaTarget)"));
  assert.ok(scene.indexOf("this.monsters = [];") < scene.indexOf("this.plants.push(this.testArenaTarget)"));
});


test("testing monster catalogs explicitly mark entries for the dedicated BattleScene arena", () => {
  assert.ok(assetsRoute.includes('testOnly:true,path:"/api/studio/assets?preview="'));
  assert.ok(assetsRoute.includes('testOnly:true,rigParts:serializeRigParts'));
  assert.ok(scene.includes("requestedMonster?.testOnly && this.textures.exists(requestedMonster.textureKey)"));
});


test("authored monster audio instances are tracked, interrupted by priority and stopped on scene shutdown", () => {
  assert.ok(scene.includes('stopSound: (key, { monster = null } = {}) => this.stopAuthoredSfx(key, monster)'));
  assert.ok(scene.includes("this.stopAllAuthoredSfx();"));
  assert.ok(scene.includes("this.authoredMonsterSoundInstances"));
  assert.ok(scene.includes("sound.__studioStop = () => release(true)"));
  assert.ok(scene.includes("stopAuthoredSfx(key)"));
});

test("monster projectile target offsets remain applied while tracking a moving target and combat logs use authored damage", () => {
  assert.ok(scene.includes("targetOffsetX: Number(projectileConfig?.targetOffsetX) || 0"));
  assert.ok(scene.includes("targetOffsetY: Number(projectileConfig?.targetOffsetY) || 0"));
  assert.ok(scene.includes("(bounds?.centerX ?? (targetIsAlive ? shot.target.view.x : shot.endX)) + (Number(shot.targetOffsetX) || 0)"));
  assert.ok(scene.includes("(bounds?.centerY ?? (targetIsAlive ? shot.target.view.y : shot.endY)) + (Number(shot.targetOffsetY) || 0)"));
  assert.ok(scene.includes("const damageMultiplier = Number.isFinite(Number(authoredProjectile?.damageMultiplier))"));
  assert.ok(scene.includes("authoredProjectile?.unifiedCombat === true && Number.isFinite(Number(authoredProjectile?.damage))"));
  assert.ok(scene.includes("damage: projectileDamage,"));
  assert.ok(scene.includes("independent: authoredProjectile?.unifiedCombat === true"));
  assert.ok(scene.includes("if (!targetIsAlive && !shot.independent)"));
  assert.ok(scene.includes("shot.pierce -= 1"));
});

test("monster projectile target offsets are editable in the Single Image behavior studio", () => {
  const editor = readFileSync(new URL("../app/studio/single-image/MonsterBehaviorEditor.jsx", import.meta.url), "utf8");
  assert.ok(editor.includes('"targetOffsetX","targetOffsetY"'));
  assert.ok(editor.includes("targetOffsetX:0,targetOffsetY:0"));
});

test("unified projectile attacks use their own cooldown, configured range, and saved projectile", () => {
  const engine = readFileSync(new URL("../game/rules/unifiedCombatEngine.mjs", import.meta.url), "utf8");
  const profile = readFileSync(new URL("../game/studio/unifiedMonsterCombatProfile.mjs", import.meta.url), "utf8");
  assert.ok(engine.includes("state.attackReadyAt[attack.id]"));
  assert.ok(engine.includes("function getInRangeAttacks(state, profile, distance)"));
  assert.ok(profile.includes('range: "close"'));
  assert.ok(profile.includes("const rawProjectileRange = rawProjectile.range ?? rawProjectile.settings?.range ?? asset.combat?.projectileRange"));
  assert.ok(profile.includes("Math.max(1, hasExplicitProjectileRange ? Number(rawProjectileRange) : 1)"));
  assert.ok(scene.includes('event.type === "projectile-spawn"'));
  assert.ok(scene.includes("this.fireMonsterLoadoutProjectile(monster, event.target"));
});

test("Single Image event editor exposes linked FX Studio channels alongside the regular effect library", () => {
  const editor = readFileSync(new URL("../app/studio/single-image/MonsterBehaviorEditor.jsx", import.meta.url), "utf8");
  assert.ok(editor.includes("function updateFxSource(index,source)"));
  assert.ok(editor.includes('value={step.channel?"channel":"library"}'));
  assert.ok(editor.includes('value="channel">ملف FX Studio المرتبط بالوحش'));
  for (const channel of ["fire","impact","trail","hit","death","dust","smoke"]) {
    assert.ok(editor.includes('value="' + channel + '"'));
  }
  assert.ok(editor.includes("effectId:action.effectId||action.channel"));
});

test("real BattleScene test arena positions authored projectile attacks using the normalized range", () => {
  assert.ok(scene.includes("Number(configuredAttack?.projectile?.range) || Number(configuredAttack?.projectile?.settings?.range)"));
});

test("Single Image facing control uses the shared Atlas preview and persists the saved direction",()=>{
  const page=readFileSync(new URL("../app/studio/single-image/page.jsx",import.meta.url),"utf8");
  const preview=readFileSync(new URL("../app/fx-studio/AtlasImportAnimationPreview.jsx",import.meta.url),"utf8");
  assert.ok(page.includes("<AtlasAnimationPreview"));
  assert.ok(page.includes("onSaved={onSaved}"));
  assert.ok(preview.includes("function togglePreviewDirection()"));
  assert.ok(preview.includes("onClick={togglePreviewDirection}"));
  assert.ok(preview.includes('operation: "set-facing-direction"'));
  assert.ok(scene.includes("monster01Sprite.setFlipX(Boolean(studioMonster.flipX))"));
});
test("test arena unlocks scenario controls only after its target monster has spawned", () => {
  assert.ok(scene.includes('type: "farm-monster-test-monster-ready"'));
  assert.ok(scene.includes("monsterRecord.studioMonster?.id === this.studioMonsterTestId"));
  assert.ok(testArena.includes('data.type==="farm-monster-test-monster-ready")setMonsterReady(true)'));
  assert.ok(testArena.includes('disabled={readOnly||!monsterReady||Boolean(busy)'));
});


test("single-image monster procedural motion stays in pixel space while authored FX offsets remain normalized",()=>{
  const motion=scene.slice(scene.indexOf("  applySingleImageMonsterMotion("),scene.indexOf("  applyFxKitMonsterMotion("));
  assert.ok(motion.includes("x+=offset.x*height;y+=offset.y*height"),"FX Kit normalized offsets must be scaled once");
  assert.ok(motion.includes("x+=attackPose.x*height;y+=attackPose.y*height"),"authored attack keyframes must be scaled once");
  assert.ok(motion.includes("sprite.setPosition(base.x+PhaserMath.Clamp(x,-maxMotionX,maxMotionX),base.y+PhaserMath.Clamp(y,-maxMotionY,maxMotionY))"),"procedural pixel offsets must not be multiplied by sprite height and must be bounded");
  assert.ok(!motion.includes("base.y+y*height"),"pixel-space procedural Y must never be multiplied by sprite height");
});

test("single-image jump checkbox remains authoritative over authored event timelines",()=>{
  assert.ok(scene.includes("isSingleImageMonsterJumpEnabled(singleImageProfile)"));
  assert.ok(scene.includes("isSingleImageMonsterJumpEnabled(singleImageProfile)"));
  assert.ok(!scene.includes("singleImageProfile.jump === true || jumpEventEnabled"));
  assert.ok(scene.includes('action.state === "jump" && monster.studioMonster?.singleImageProfile'));
  assert.ok(scene.includes('command === "jump" && isSingleImageMonsterJumpEnabled(monster.studioMonster?.singleImageProfile)'));
});


test("Single Image direction control is rendered by the shared Atlas preview toolbar",()=>{
  const page=readFileSync(new URL("../app/studio/single-image/page.jsx",import.meta.url),"utf8");
  const preview=readFileSync(new URL("../app/fx-studio/AtlasImportAnimationPreview.jsx",import.meta.url),"utf8");
  assert.ok(page.includes("<AtlasAnimationPreview"));
  assert.ok(preview.includes('aria-pressed={flipX}'));
  assert.ok(preview.includes("onClick={togglePreviewDirection}"));
  assert.ok(preview.includes("عكس الاتجاه"));
  assert.ok(!page.includes("single-facing-toolbar"));
});

test("Atlas assets register authored animations and the unified engine drives their attack timing", () => {
  assert.ok(scene.includes("registerStudioAtlasAnimations"));
  assert.ok(scene.includes("this.updateUnifiedCombatMonster(monster, delta, statusModifiers)"));
  assert.ok(scene.includes("resolveUnifiedGridAttackRangeUnits"));
  assert.ok(scene.includes('resolveStudioAtlasAnimationName(asset, resolvedState)'));
  assert.ok(!scene.includes("this.updateAtlasCombatMonster(monster, delta, statusModifiers)"));
});


test("unified combat routes Atlas monster attack, hurt, and movement through the shared event pipeline", () => {
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.ok(scene.includes('this.emitMonsterEvent(monster, "attack", { target: event.target, soundOnly: true })'));
  assert.ok(scene.includes('this.emitMonsterEvent(monster, "hurt")'));
  assert.ok(scene.includes("this.updateMonsterMovementEvent(monster, moveLocal > 0)"));
  assert.ok(scene.includes("this.updateMonsterMovementEvent(monster, false)"));
  assert.ok(scene.includes('this.emitMonsterEvent(monster, "walk")'));
  assert.ok(scene.includes('this.emitMonsterEvent(monster, "idle")'));
});

test("imported Atlas movement audio plays the complete clip unless Studio explicitly sets a duration", () => {
  const audioBinding = assetsRoute.slice(
    assetsRoute.indexOf('const audioUploads=[]'),
    assetsRoute.indexOf('const knownSoundKeys=', assetsRoute.indexOf('const audioUploads=[]'))
  );
  assert.ok(audioBinding.includes("loop:firstCue.loop===true"));
  assert.ok(audioBinding.includes("durationMs:firstCue.durationMs??null"));
  assert.ok(!audioBinding.includes('(state==="walk"?null:700)'));
});

test("lane-locked unified monster attacks measure horizontal grid-cell distance without Atlas vertical anchor offsets", () => {
  const combat = scene.slice(
    scene.indexOf("  updateUnifiedCombatMonster(monster"),
    scene.indexOf("  updateMonsters(dt, delta) {")
  );
  assert.ok(combat.includes("if (profile.targeting?.laneOnly !== false) return horizontalCellDistance"));
  assert.ok(combat.includes("return Math.hypot(horizontalCellDistance, verticalCellDistance)"));
  assert.ok(combat.includes("const laneOnly = profile.targeting?.laneOnly !== false;"));
});
