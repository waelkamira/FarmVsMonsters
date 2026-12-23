import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path.startsWith("../") ? path : "../" + path, import.meta.url), "utf8");
const component = read("../app/fx-studio/FxProjectileLibrary.jsx");
const trajectoryEditor = read("../app/fx-studio/ProjectileTrajectoryEditor.jsx");
const route = read("../app/api/studio/assets/route.js");
const dependencies = read("../game/studio/assetDependencies.mjs");
const frame = read("../app/studio/fx-kit/FxStudioFrame.jsx");
const editor = read("../public/fx-kit/fx_studio.html");
const workspace = read("../app/fx-studio/FxStudioWorkspace.jsx");
const projectileStyles = read("../app/fx-studio/fx-projectile-library.css");

test("projectile library initializes combat before reading its projectile settings", () => {
  const combatDeclaration = component.indexOf("const combat=asset.combat||{};");
  const projectileBakedState = component.indexOf("const [projectileBaked,setProjectileBaked]=useState(Boolean(combat.projectileBaked));");
  assert.ok(combatDeclaration >= 0);
  assert.ok(projectileBakedState > combatDeclaration);
});

test("FX Studio exposes a reusable 24-item projectile library with image upload", () => {
  const ids = [...component.matchAll(/id:"([a-z0-9-]+)",name:/g)].map((match) => match[1]);
  assert.equal(ids.length, 24);
  for (const id of ["explosive-shell","incendiary-shell","arrow","spear","stone","rocket","bone","ice-shard","poison-orb","boomerang","bomb"]) assert.ok(ids.includes(id), id);
  assert.match(component, /const kind="projectile"/);
  assert.match(component, /attachmentKind=asset\.type==="monster"\?"monsterProjectile":"plantProjectile"/);
  assert.match(component, /image\/png,image\/webp,image\/gif/);
  assert.match(component, /toBlob\(/);
});

test("reusable projectile library has an adjustable fixed-height scrolling viewport", () => {
  assert.match(component, /\[libraryHeight,setLibraryHeight\]=useState\(720\)/);
  assert.match(component, /type="range" min="420" max="1100" step="20"/);
  assert.match(component, /style=\{\{["]--fx-projectile-library-height["]:`\$\{libraryHeight\}px`\}\}/);
  assert.match(projectileStyles, /height:min\(var\(--fx-projectile-library-height,720px\),calc\(100vh - 24px\)\)/);
  assert.match(projectileStyles, /overflow-y:auto/);
  assert.match(projectileStyles, /position:sticky/);
});

test("reusable projectile library uses a redesigned full-height card layout", () => {
  assert.match(component, /fx-projectile-library-section/);
  assert.match(component, /fx-projectile-library-card-media/);
  assert.match(component, /fx-projectile-library-card-name/);
  assert.match(component, /fx-projectile-library-card-status/);
  assert.match(projectileStyles, /height:420px!important;min-height:420px!important;max-height:420px!important/);
  assert.ok(projectileStyles.includes("grid-template-rows:minmax(0,1fr) auto auto!important"));
  assert.ok(projectileStyles.includes("height:100%!important;min-height:0!important;max-height:none!important;object-fit:contain!important"));
  assert.ok(projectileStyles.includes("@media(max-width:760px)"));
});;

test("all saved projectiles render as selectable thumbnail cards", () => {
  assert.match(component, /fx-projectile-library-grid/);
  assert.match(component, /library\.map\(projectile=>/);
  assert.match(component, /<StudioAssetThumbnail asset=\{projectile\}/);
  assert.match(component, /onClick=\{\(\)=>selectSavedProjectile\(projectile\.id\)\}/);
});

test("projectile loadouts persist validated asset references and effect-library IDs", () => {
  assert.match(route, /projectileAttachment/);
  assert.match(route, /path:linked\.path/);
  assert.match(route, /previewUrl:linked\.previewUrl\|\|linked\.path/);
  assert.match(route, /flipX:attachment\.flipX===true\|\|linked\.projectileProfile/);
  assert.match(component, /projectileAttachment:\{assetId:projectileId,path:projectileRecord\.path/);
  assert.match(route, /getEffect\(effectId\)/);
  assert.match(route, /set-projectile-loadout/);
  assert.match(route, /monsterProjectile/);
  assert.match(dependencies, /fxProfile\?\.profile\?\.projectileAttachment/);
  assert.match(dependencies, /relation: \"fx-projectile\"/);
});

test("projectile linking refreshes the latest character revision and preserves its latest profile", () => {
  assert.match(component, /const latestResponse=await fetch\("\/api\/studio\/assets",\{cache:"no-store",credentials:"same-origin"\}\)/);
  assert.match(component, /latestAsset=\(latestData\.assets\|\|\[\]\)\.find\(item=>item\.id===asset\.id\)/);
  assert.match(component, /const latestCombat=latestAsset\.combat\|\|\{\}/);
  assert.match(component, /const previous=latestAsset\.fxProfile\?\.profile\|\|\{\}/);
  assert.match(component, /expectedRevision:latestAsset\.revision\|\|1/);
  assert.match(component, /const uniqueEffects=\[\.\.\.new Set\(Array\.isArray\(latestAsset\.effects\)\?latestAsset\.effects:\[\]\)\]/);
});
test("projectile effects and trail profile are owned by the reusable projectile asset", () => {
  assert.match(route, /projectileProfile:requestedProjectileProfile/);
  assert.match(route, /usesSharedProjectile/);
  assert.match(route, /dependent\.status==="archived"/);
  assert.match(route, /invalidateMonsterLifecycleAfterFxChange\(dependent,dependentDraft\)/);
  assert.match(route, /effects:requestedProjectileProfile\.effects/);
  assert.match(route, /projectileProfile:linked\.projectileProfile\|\|null/);
  assert.match(component, /projectileRecord\.projectileProfile\?\.projectile/);
  assert.match(component, /initial\.assetId===projectileId/);
  assert.match(component, /projectileRecord\.effects/);
  assert.match(component, /projectileRecord\.projectileProfile\?\.effects/);
  assert.match(component, /const uniqueEffects=\[\.\.\.new Set\(Array\.isArray\(latestAsset\.effects\)\?latestAsset\.effects:\[\]\)\]/);
  assert.doesNotMatch(component, /const merged=.*projectileEffects/);
  assert.match(dependencies, /relation: \"fx-projectile\"/);
});

test("FX Studio preview loads the linked projectile into its Phaser atlas and muzzle anchor", () => {
  assert.match(frame, /attachment\?\.assetId/);
  assert.match(frame, /projectileFrame/);
  assert.match(frame, /projectileBitmap/);
  assert.match(frame, /projectileAsset\?\.projectileProfile\?\.projectile/);
  assert.match(frame, /projectileAsset\?\.projectileProfile\?\.effects/);
  assert.match(frame, /projectileAsset\.spriteSheet/);
  assert.match(frame, /drawImage\(projectileBitmap, 0, 0, projectileWidth, projectileHeight/);
  assert.match(frame, /anchor\.x/);
  assert.match(editor, /unit\.cfg\.projectile\?\.scale/);
  assert.match(editor, /next\.projectile\.source = \"sheet\"/);
});

test("FX Studio hides the reusable projectile and character effect libraries while runtime loadouts remain supported", () => {
  assert.doesNotMatch(workspace, /FxProjectileLibrary|EffectPicker/);
  assert.match(component, /operation:"set-projectile-loadout"/);
  assert.match(route, /set-projectile-loadout/);
  assert.match(trajectoryEditor, /onPointerDown/);
  assert.match(trajectoryEditor, /onPointerMove/);
  assert.match(component, /projectileBaked/);
  assert.match(component, /القذيفة مرسومة مسبقاً داخل إطارات الشخصية/);
  assert.match(component, /<ProjectileTrajectoryEditor/);
  assert.match(component, /const kind="projectile"/);
  assert.match(component, /\["projectile","plantProjectile","monsterProjectile"\]/);
});

test("GitHub testing catalog keeps draft plants available after projectile loadout saves", () => {
  assert.match(route, /const plants=candidates\.filter\(asset=>\["testing","draft"\]\.includes\(asset\.status\)\)/);
});

test("plant and monster runtime preloaders resolve preview URLs and fall back to the combat projectile path", () => {
  const battle = read("game/scenes/BattleScene.js");
  assert.match(battle, /const combatProjectilePath = hydratedEntry\.combat\?\.projectile\?\.previewUrl \|\| hydratedEntry\.combat\?\.projectile\?\.path/);
  assert.match(battle, /const attachmentPath = attachment\?\.previewUrl \|\| attachment\?\.path \|\| combatProjectilePath/);
  assert.match(battle, /const combatProjectilePath = entry\.combat\?\.projectile\?\.previewUrl \|\| entry\.combat\?\.projectile\?\.path/);
  assert.match(battle, /const attachmentPath = attachment\?\.previewUrl \|\| attachment\?\.path \|\| combatProjectilePath/);
  assert.match(battle, /this\.load\.image\(attachmentKey, attachmentPath\)/);
});

test("published character catalogs carry the resolved FX projectile asset path", () => {
  const records = read("game/studio/catalogRecords.mjs");
  const sync = read("scripts/sync-studio-source-assets.mjs");
  assert.match(records, /projectileAttachmentFor/);
  assert.match(records, /projectileAttachment: projectileAttachmentFor\(asset, relatedAssets\)/);
  assert.match(sync, /fxProfile\?\.profile\?\.projectileAttachment\?\.assetId/);
});

test("battle preloads attached FX projectile textures for plants and monsters", () => {
  const battle = read("game/scenes/BattleScene.js");
  assert.equal((battle.match(/studio-fx-loadout-projectile-/g) || []).length >= 4, true);
  assert.match(battle, /entry\.fxProfile\?\.profile\?\.projectileAttachment/);
  assert.match(battle, /fxLoadoutProjectileTextureKey/);
});

test("plant combat uses the saved projectile image, normalized launch anchor, scale and assigned fire/hit effects", () => {
  const battle = read("game/scenes/BattleScene.js");
  const start = battle.indexOf("  fireThornProjectile(plant, target) {");
  const end = battle.indexOf("  // ---- مكتبة التأثيرات", start);
  const fire = battle.slice(start, end);
  assert.match(fire, /projectileAttachment/);
  assert.match(fire, /bodyBounds\.left \+ bodyBounds\.width \* attachment\.anchor\.x/);
  assert.match(fire, /fxLoadoutProjectileTextureKey/);
  assert.match(fire, /attachmentScale/);
  assert.match(fire, /playAssigned\(projectileEffects, "fire"/);
  assert.match(battle, /shot\.projectileEffects\s*\|\|\s*\[\]/);
  assert.match(battle, /additionalEffectIds/);
  assert.match(battle, /applyMonsterDamage\(|effectDirector\?\.playAssigned|projectileEffects/);
});
test("saved projectile loadouts migrate to unified stage-eight attacks while invalid loadouts retain melee", () => {
  const battle = read("../game/scenes/BattleScene.js");
  const profile = read("../game/studio/unifiedMonsterCombatProfile.mjs");
  assert.match(profile, /normalizeStudioMonsterProjectile\(asset\)/);
  assert.match(profile, /asset\.combat\?\.mode === "projectile"/);
  assert.match(profile, /const defaultProjectileRangeStage = hasExplicitDefaultProjectileRange\s*\? plantRangeToAttackRangeStage\(defaultProjectileRange\)\s*: 1/);
  assert.match(profile, /if \(!configuredAttacks\.length\)/);
  assert.match(profile, /means: "bite"/);
  assert.match(battle, /event\.type === "projectile-spawn"/);
  assert.match(battle, /this\.fireMonsterLoadoutProjectile\(monster, event\.target/);
  assert.match(battle, /updateMonsterProjectiles\(dt\)/);
  assert.match(battle, /monster_projectile_fired/);
  assert.match(battle, /monster_projectile_hit/);
});
test("projectile preview resolves the selected library asset before rendering", () => {
  assert.match(component, /const activeProjectile=library\.find\(item=>item\.id===selectedId\)\|\|null/);
  assert.match(component, /activeProjectile\.previewUrl/);
  assert.match(component, /activeProjectile\.path/);
});

test("selecting a saved preset projectile keeps its matching effects preset in sync", () => {
  assert.match(component, /async function selectSavedProjectile\(id\)/);
  assert.match(component, /PRESETS\.find\(item=>\[projectilePrefix\+item\.id,"fx-plant-"\+item\.id,"fx-monster-"\+item\.id\]\.includes\(id\)\)/);
  assert.match(component, /saved\.projectileProfile\?\.presetId\|\|matchingPreset\?\.id\|\|"custom-projectile"/);
  assert.ok(component.includes("onClick={()=>selectSavedProjectile(projectile.id)}"));
  assert.match(component, /await saveLoadout\(saved,savedPreset/);
  assert.match(component, /getEffect\(id\)\?\.trigger===trigger/);
  assert.match(component, /مؤثرات الإطلاق/);
  assert.match(component, /مؤثرات الإصابة/);
});

test("unified ranged monsters stop at the configured projectile firing distance", () => {
  const battle = read("../game/scenes/BattleScene.js");
  const profile = read("../game/studio/unifiedMonsterCombatProfile.mjs");
  const unified = battle.slice(
    battle.indexOf("  updateUnifiedCombatMonster(monster"),
    battle.indexOf("  updateMonsters(dt, delta)")
  );
  assert.match(profile, /const defaultProjectileRangeStage = hasExplicitDefaultProjectileRange\s*\? plantRangeToAttackRangeStage\(defaultProjectileRange\)\s*: 1/);
  assert.match(profile, /Math\.max\(1, hasExplicitProjectileRange \? Number\(rawProjectileRange\) : 1\)/);
  assert.match(unified, /distance > maxRange/);
  assert.match(unified, /moveLocal = Math\.min\(moveLocal, \(distance - maxRange\) \/ lanePixelStep\)/);
});


test("linking a reusable projectile forces a separate visible projectile instead of retaining baked mode", () => {
  const battle = read("../game/scenes/BattleScene.js");
  assert.match(component, /async function saveLoadout\(projectileRecord,presetKey,anchorValue,trajectory,applyPresetDefaults=false,forceSeparateProjectile=false\)/);
  assert.match(component, /projectileBaked:forceSeparateProjectile\?false:projectileBaked/);
  assert.ok(component.includes("await saveLoadout(saved,savedPreset,anchor,{points:pathPoints,speed,collisionRadius,projectileSizePercent,height,rotation,rotationMode,rotationOffset,rotationSmoothing,rotationKeyframes,launchX,launchY},false,true)"));
  assert.ok(component.includes("if(forceSeparateProjectile)setProjectileBaked(false)"));
  assert.ok(battle.includes("sprite.setVisible(!profile.projectileBaked)"));
});
