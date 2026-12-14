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

test("hurt, death and attack sounds come from real battle events, legacy sound only as fallback", () => {
  assert.ok(scene.includes('const authoredHurt = this.emitMonsterEvent(monster, "hurt");'));
  assert.ok(scene.includes('const authoredHurt = this.emitMonsterEvent(monster, "hurt", { soundOnly: true });'));
  assert.ok(scene.includes('if (!authoredHurt.hasSound) this.playMonsterHitSound();'));
  assert.ok(scene.includes('if (atlasHurtReacted && !authoredHurt.hasSound) this.playMonsterHitSound();'));
  assert.ok(scene.includes('if (!this.emitMonsterEvent(monster, "death").hasSound) this.playMonsterDefeatSound();'));
  assert.ok(scene.includes('const authoredAttack=this.emitMonsterEvent(monster,"attack",{target:blocker});'));
  // the hurt emit must live inside real damage handling, never in a preview path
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
  assert.ok(loader.includes('attack?.kind !== "projectile" || attack.enabled === false'));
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

test("authored motion overrides drive the single-image controller and projectile steps use the existing battle projectile path", () => {
  assert.ok(scene.includes("resolveSingleImageMonsterAuthoredMotion({eventMotion:monster.eventMotion,resolvedVisualState,statusHasPriority,alive:monster.alive,now,jumpEnabled:isSingleImageMonsterJumpEnabled(profile)}"));
  assert.ok(scene.includes("motionOverride:authoredMotion?.override||profile.stateMotionOverrides?.[visualState]"));
  assert.ok(scene.includes("spawnProjectile: (monster, action, context = {})"));
  assert.ok(scene.includes("this.fireMonsterLoadoutProjectile(monster, target, { ...(attack.projectile || {}), damageMultiplier: attack.damageMultiplier })"));
  assert.ok(scene.includes('this.emitMonsterEvent(monster,"attack",{target:blocker})'));
});

test("melee attack settings control whether a monster bites and how hard/often it hits", () => {
  assert.ok(scene.includes('const activeMeleeAttack = configuredAttacks.find((attack) => attack.kind === "melee" && attack.enabled !== false)'));
  assert.ok(scene.includes('Boolean(blocker && activeMeleeAttack && biteRange?.withinRange)'));
  assert.ok(scene.includes('intervalMs: activeMeleeAttack?.cooldownMs || monster.attackInterval'));
  assert.ok(scene.includes('Math.round(monster.plantDamage * (Number.isFinite(Number(activeMeleeAttack?.damageMultiplier)) ? Number(activeMeleeAttack.damageMultiplier) : 1))'));
  assert.ok(scene.includes('applyHitPointsDamage(blocker.hp, biteDamage).hp'));
});

test("the embedded arena records only scenarios observed through live BattleScene transitions", () => {
  assert.ok(scene.includes('import { getRequiredMonsterTestScenarios } from "../studio/monsterLifecycle.mjs";'));
  assert.ok(scene.includes("getRequiredMonsterTestScenarios({\n      singleImageProfile: studioMonster?.singleImageProfile || {},"));
  assert.ok(scene.includes("monsterStatusEffects: studioMonster?.monsterStatusEffects || studioMonster?.monsterProductionProfile?.monsterStatusEffects || {}"));
  assert.ok(scene.includes("played: true,\n      viewActive: Boolean(monster.view.active)"));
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
  assert.ok(scene.includes("(bounds?.centerX ?? shot.target.view.x) + (Number(shot.targetOffsetX) || 0)"));
  assert.ok(scene.includes("(bounds?.centerY ?? shot.target.view.y) + (Number(shot.targetOffsetY) || 0)"));
  assert.ok(scene.includes("const damageMultiplier = Number.isFinite(Number(authoredProjectile?.damageMultiplier))"));
  assert.ok(scene.includes("damage: monster.plantDamage * damageMultiplier, effects, alive: true,"));
  assert.ok(scene.includes("damage: monster.plantDamage * damageMultiplier"));
});

test("monster projectile target offsets are editable in the Single Image behavior studio", () => {
  const editor = readFileSync(new URL("../app/studio/single-image/MonsterBehaviorEditor.jsx", import.meta.url), "utf8");
  assert.ok(editor.includes('"targetOffsetX","targetOffsetY"'));
  assert.ok(editor.includes("targetOffsetX:0,targetOffsetY:0"));
});

test("authored projectile steps enforce independent per-attack cooldowns and use the configured attack range", () => {
  assert.ok(scene.includes("monster.authoredProjectileCooldowns instanceof Map"));
  assert.ok(scene.includes("now < (Number(cooldowns.get(attack.id)) || 0)"));
  assert.ok(scene.includes("cooldowns.set(attack.id, now + Math.max(250, Math.min(30000, Number(attack.cooldownMs) || 1800)))"));
  assert.ok(scene.includes("const projectileAttacks = configuredAttacks.filter((item) => item.kind === \"projectile\" && item.enabled !== false)"));
  assert.ok(scene.includes("Number(primaryProjectileAttack?.projectile?.range) || Number(primaryProjectileAttack?.projectile?.settings?.range)"));
  assert.ok(scene.includes("const projectileEventInterval = projectileAttacks.length"));
  assert.ok(scene.includes("monster.attackCooldown = authoredAttack.hasProjectile"));
  assert.ok(scene.includes("...(authoredProjectile || {}), ...(authoredProjectile?.settings || {})"));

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

test("Single Image facing control persists direction and BattleScene applies it to the monster sprite",()=>{
  const page=readFileSync(new URL("../app/studio/single-image/page.jsx",import.meta.url),"utf8");
  assert.ok(page.includes('onFlip={toggleFacingDirection}'));
  assert.ok(page.includes('operation:"set-facing-direction",flipX:next'));
  assert.ok(page.includes('if(storage==="github"){setMessage("تم عكس اتجاه المعاينة فقط.'));
  assert.ok(!page.match(/<MotionPreview[^>]+readOnly/));
  assert.ok(page.includes('flipX:String(flipX)'));
  assert.ok(page.includes('aria-pressed={flipX}'));
  assert.ok(page.includes("flipXRef.current?-1:1"));
  assert.ok(scene.includes("monster01Sprite.setFlipX(Boolean(studioMonster.flipX))"));
  assert.ok(assetsRoute.split('flipX:form.get("flipX")==="true"').length-1>=2,"direction must be included in production lifecycle and saved asset records");
  assert.ok(assetsRoute.includes("const config=monsterProductionConfig(updated);"));
  assert.ok(monsterLifecycle.includes("flipX: Boolean(asset?.flipX)"));
});
test("test arena unlocks scenario controls only after its target monster has spawned", () => {
  assert.ok(scene.includes('type: "farm-monster-test-monster-ready"'));
  assert.ok(scene.includes("monsterRecord.studioMonster?.id === this.studioMonsterTestId"));
  assert.ok(testArena.includes('data.type==="farm-monster-test-monster-ready")setMonsterReady(true)'));
  assert.ok(testArena.includes('data.type==="farm-studio-test-event"&&data.entityType==="monster"'));
  assert.ok(testArena.includes('data.detail?.played!==true'));
  assert.ok(testArena.includes('detail:data.detail'));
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


test("Single Image facing direction control is prominently visible above the preview",()=>{
  const page=readFileSync(new URL("../app/studio/single-image/page.jsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../app/studio/single-image/single-image.css",import.meta.url),"utf8");
  assert.ok(page.includes("single-facing-toolbar"));
  assert.ok(page.includes("single-facing-action"));
  assert.ok(page.includes("عكس اتجاه الوحش"));
  assert.ok(page.includes("onClick={onFlip}"));
  assert.ok(!page.includes("sim-flip-toggle"));
  assert.ok(css.includes(".single-facing-action{"));
});

test("Atlas assets register authored animations, use frame-accurate combat timing, and finish long death clips", () => {
  assert.ok(scene.includes("registerStudioAtlasAnimations"));
  assert.ok(scene.includes("this.updateAtlasCombatMonster(monster, delta, statusModifiers)"));
  assert.ok(scene.includes("attackFrameDurationsMs"));
  assert.ok(scene.includes("hurtFrameDurationsMs"));
  assert.ok(scene.includes("atlasDeathDurationMs + 500"));
  assert.ok(scene.includes('resolveStudioAtlasAnimationName(asset, resolvedState)'));
});


test("Atlas combat routes attack and hurt audio through sound-only monster events", () => {
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.ok(scene.includes('this.emitMonsterEvent(monster, "attack", { target: state.lockedTarget, soundOnly: true })'));
  assert.ok(scene.includes('this.emitMonsterEvent(monster, "hurt", { soundOnly: true })'));
  assert.ok(scene.includes("updateAtlasMonsterMovementEvent(monster, moving)"));
  assert.ok(scene.includes("this.updateAtlasMonsterMovementEvent(monster, true)"));
  assert.ok(scene.includes("this.updateAtlasMonsterMovementEvent(monster, false)"));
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


test("monster test scenarios require BattleScene execution evidence and the API rejects unplayed events", () => {
  const scenarioHandler = scene.slice(scene.indexOf("  recordStudioMonsterTestScenario("), scene.indexOf("  updateAtlasMonsterMovementEvent("));
  assert.ok(scenarioHandler.includes("monster?.view?.active"));
  assert.ok(scenarioHandler.includes("monsterStatusEffects: studioMonster?.monsterStatusEffects"));
  assert.ok(scenarioHandler.includes("studioMonster?.monsterProductionProfile?.behavior"));
  assert.ok(scenarioHandler.includes('this.recordStudioTestEvent(scenario, "monster", detail)'));
  assert.ok(assetsRoute.includes("body.detail?.played!==true||body.detail?.viewActive!==true||body.detail?.alive!==expectedAliveState"));
  assert.ok(scenarioHandler.includes("monster.alive !== expectedAliveState"));
  assert.ok(!scenarioHandler.includes("farm-monster-test-scenario"));
});
