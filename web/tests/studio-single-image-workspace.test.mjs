import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(path)=>readFileSync(new URL(path,import.meta.url),"utf8");
const page=read("../app/studio/single-image/page.jsx");
const mainStudio=read("../app/studio/page.js");
const fxStudio=read("../app/fx-studio/FxStudioWorkspace.jsx");
const api=read("../app/api/studio/assets/route.js");
const monsterSaveRoute=read("../app/api/studio/monsters/route.js");
const combat=read("../game/studio/plantProfiles.mjs");
const catalog=read("../game/studio/catalogRecords.mjs");
const battle=read("../game/scenes/BattleScene.js");
const behaviorEditor=read("../app/studio/single-image/MonsterBehaviorEditor.jsx");
const states=read("../game/studio/characterStateAnimations.mjs");

test("monster multipart save is parsed once by the shared handler with a strict monster type",()=>{
 assert.match(monsterSaveRoute,/return saveStudioAsset\(request, \{ expectedType: "monster" \}\)/);
 assert.doesNotMatch(monsterSaveRoute,/request\.clone\(\)\.formData\(\)/);
 assert.match(api,/export async function POST\(req,\{expectedType=null\}=\{\}\)/);
 assert.match(api,/if\(expectedType&&type!==expectedType\)/);
});

test("plant and monster editor share the saved-asset counterpart of the unified Atlas import workspace",()=>{
 assert.match(page,/STUDIO \/ UNIFIED ATLAS EDITOR/);
 assert.match(page,/تحرير النباتات والوحوش/);
 assert.match(page,/href="\/studio\/atlas-import"/);
 assert.match(page,/function AtlasImportedCharacterEditor/);
 assert.match(page,/isAtlasCharacter/);
 assert.match(page,/AtlasImportedCharacterEditor key=\{selected\.id/);
 assert.match(page,/هذا الأصل قديم ولا يحتوي بنية Atlas/);
 assert.match(mainStudio,/\/studio\/atlas-import/);
});
test("single-image base, status art, and optional projectile are persisted in the existing Studio registry transaction",()=>{
 assert.match(api,/singleImageProfile=createSingleImageMonsterProfile/);
 assert.match(api,/singleImageStateIds/);
 assert.match(api,/singleImageStateUploads/);
 assert.match(api,/singleImageStateUploads\.map/);
 assert.match(api,/singleImageStateUploads\)\{/);
 assert.match(api,/singleImageProfile\?\.mode==="single-image"/);
 assert.ok(api.indexOf("singleImageProfile=createSingleImageMonsterProfile")<api.indexOf("const projectileBytes"));
 assert.match(api,/singleImageResetStates/);
 assert.match(page,/<AtlasAnimationPreview/);
 assert.match(page,/<FxProjectileLibrary/);
 assert.match(page,/<UnifiedMonsterCombatEditor/);
 assert.match(api,/hasAnimatedImagePayload/);
 assert.match(api,/projectileFile/);
});
test("saved monster editor accepts only the unified Atlas asset format and does not create a parallel rig editor",()=>{
 assert.match(page,/const isAtlasCharacter\s*=\s*Boolean\(selected\?\.atlasFormat\s*&&\s*Array\.isArray\(selected\.atlasFrames\)\s*&&\s*selected\.atlasAnimations\)/);
 assert.match(page,/isAtlasCharacter\s*\?/);
 assert.match(page,/هذا الأصل قديم ولا يحتوي بنية Atlas/);
 assert.doesNotMatch(page,/createSkeletalRigProfile|rigProfile/);
});

test("single-image profile and one-frame status images are included in published monster catalog records",()=>{
 assert.match(catalog,/singleImageProfile: asset\.singleImageProfile \? createSingleImageMonsterProfile\(asset\.singleImageProfile\) : null/);
 assert.match(states,/allowSingleImage = false/);
 assert.match(states,/SINGLE_IMAGE_ONLY_STATE_IDS/);
});
test("BattleScene uses whole-sprite motion and FX Studio templates without constructing a rig for single-image monsters",()=>{
 assert.match(battle,/createFullSpriteMotionController/);
 assert.match(battle,/applySingleImageMonsterMotion/);
 assert.match(battle,/asset\.fxProfile\?\.profile\?\.move/);
 assert.match(battle,/fxAttack\?\.keys/);
 assert.match(battle,/!studioMonster\.singleImageProfile\?\.enabled && studioMonster\.rigProfile/);
 assert.match(battle,/setData\("studioMonsterSprite", true\)/);
});

test("legacy multi-frame monsters retain their existing Rig and animation runtime",()=>{
 assert.match(battle,/if\s*\(!studioMonster\.singleImageProfile\?\.enabled\s*&&\s*studioMonster\.rigProfile/);
 assert.match(battle,/if\s*\(monster\?\.studioMonster\?\.singleImageProfile\?\.enabled\)return false/);
 assert.match(battle,/if\(asset\.singleImageProfile\?\.enabled&&asset\.singleImageProfile\.mode===\"single-image\"\)/);
 assert.match(battle,/Object\.keys\(asset\.stateAnimationTextureKeys\s*\|\|\s*\{\}\)/);
});
test("single-image custom state arrays are eligible for automatic battle playback",()=>{
 assert.match(battle,/asset\.animationStates\?\.some\?\.\(\(state\)=>state\?\.id===visualState\)/);
});
test("single-image monster jump lifecycle is enabled through its deterministic runtime step",()=>{
 assert.match(battle,/resolveSingleImageMonsterJumpStep\(/);
 assert.doesNotMatch(battle,/if\s*\(false\)\s*\{\s*const profile = monster\.combatProfile/);
});

test("saved Atlas monster editor imports the shared combat settings reader it calls at render time",()=>{
 assert.match(page,/import \{ getAtlasWorkspaceCombatSettings, mergeAtlasWorkspaceCombatSettings, normalizeAtlasWorkspaceScalePercent \} from "\.\.\/\.\.\/fx-studio\/atlasWorkspaceCombatSettings\.mjs"/);
 assert.match(page,/const savedCombatSettings = getAtlasWorkspaceCombatSettings\(asset\)/);
});

test("saved Atlas editor refreshes canonical settings after child saves without discarding unsaved workspace edits",()=>{
 assert.match(page,/const activeWorkspaceOverrides = workspaceOverrides\?\.assetId === asset\.id/);
 assert.match(page,/<AtlasImportedCharacterEditor key=\{selected.id\} asset=\{selected\}/);
 assert.doesNotMatch(page,/<AtlasImportedCharacterEditor key=\{selected.id \+ ":" \+ \(selected.revision/);
 assert.match(page,/const displayName = activeWorkspaceOverrides\?\.name \?\?/);
 assert.match(page,/const scalePercent = normalizeAtlasWorkspaceScalePercent\(activeWorkspaceOverrides\?\.scalePercent/);
 assert.match(page,/const combatSettings = activeWorkspaceOverrides\?\.combatSettings \?\? savedCombatSettings/);
  assert.match(page,/setWorkspaceOverrides\(null\)/);
  assert.match(page,/setWorkspaceOverrides\(\(current\) => \(\{ \.\.\.\(current \|\| \{\}\), assetId: asset\.id/);
 assert.match(page,/setAudioFiles\(Array\.isArray\(asset\.atlasAudio\) \? asset\.atlasAudio : \[\]\)/);
 assert.match(page,/assetType=\{asset\.type\}/);
});

test("saved monster editor reuses the same Atlas animation and audio cue controls as import",()=>{
 const preview=read("../app/fx-studio/AtlasImportAnimationPreview.jsx");
 assert.match(page,/<AtlasAnimationPreview/);
 assert.match(preview,/value=\{clip\?\.fps \?\? 10\}/);
 assert.match(preview,/checked=\{clip\?\.loop === true\}/);
 assert.match(preview,/إعدادات ملفات الصوت المرتبطة بالشخصية/);
 assert.match(preview,/onAudioFilesChange/);
 assert.match(preview,/onAnimationsChange/);
});
test("saved Atlas monster selection reloads the canonical Studio record after edits",()=>{
 assert.match(page,/const refresh = useCallback/);
 assert.match(page,/fetch\("\/api\/studio\/assets"/);
 assert.match(page,/setAssets\(allAssets\)/);
 assert.match(page,/\["plant", "monster"\]\.includes\(asset\.type\)/);
 assert.match(page,/onSaved=\{refresh\}/);
});

test("single-image editor shares Atlas animation, combat, and projectile controls without an empty custom projectile path",()=>{
 assert.doesNotMatch(page,/projectilePathPoints:"\[\]"/);
 assert.match(page,/<AtlasAnimationPreview[\s\S]*?gameScalePercent=\{scalePercent\}/);
 assert.match(page,/<FxProjectileLibrary[\s\S]*?asset=\{asset\}/);
 assert.match(page,/<UnifiedMonsterCombatEditor[\s\S]*?asset=\{asset\}/);
 assert.match(combat,/projectilePathPoints == null \|\| \(Array\.isArray\(projectilePathPoints\) && projectilePathPoints\.length === 0\)/);
});


test("catalog records migrate legacy single-image monster jump defaults to grounded movement",async()=>{const {createStudioCatalogRecord}=await import("../game/studio/catalogRecords.mjs");const record=createStudioCatalogRecord({id:"legacy-single",type:"monster",name:"Legacy",path:"/legacy.png",singleImageProfile:{version:1,mode:"single-image",jump:true}});assert.equal(record.singleImageProfile.jump,false);assert.equal(record.singleImageProfile.version,2);});


test("monster editor does not keep a separate single-image status-control implementation",()=>{
 assert.match(page,/AtlasAnimationPreview/);
 assert.match(page,/<AtlasAudioFileManagement/);
 assert.match(page,/audioManagement=\{audioManagement\}/);
 assert.doesNotMatch(page,/MOTION_STATE_UI|StateMotionControls|stateMotionOverrides/);
});


test("projectile timeline editor selects a real enabled projectile attack and blocks orphan steps",()=>{
 assert.match(behaviorEditor,/getFirstEnabledProjectileAttackId\(attacks\)/);
 assert.match(behaviorEditor,/if\(!attackId\)\{setMessage\("أنشئ هجوماً مقذوفاً مفعّلاً أولاً\."\);return null;\}/);
 assert.match(behaviorEditor,/const base=createStep\(e\.target\.value\);if\(!base\)return/);
 assert.match(behaviorEditor,/attacks\.filter\(attack=>attack\.kind==="projectile"&&attack\.enabled!==false\)/);
});


test("monster library thumbnails and editor preview both use the canonical Atlas asset",()=>{
 assert.match(page,/import StudioAssetThumbnail from "\.\.\/\.\.\/components\/StudioAssetThumbnail\.jsx"/);
 assert.match(page,/<StudioAssetThumbnail asset=\{asset\} src=\{asset\.previewUrl \|\| asset\.path\}/);
 assert.match(page,/<AtlasAnimationPreview/);
 assert.match(page,/asset=\{selected\} assets=\{assets\}/);
});


test("saved Atlas editor delegates audio file selection state to the shared manager without stale local state",()=>{
 const manager=read("../app/fx-studio/AtlasAudioFileManagement.jsx");
 assert.match(page,/<AtlasAudioFileManagement[\s\S]*?onManage=\{manageAudioFile\}/);
 assert.match(page,/async function manageAudioFile\(file, operation, assetId = "", selectedAudioState = "walk"\)/);
 assert.match(page,/form\.set\("state", selectedAudioState\)/);
 assert.doesNotMatch(page,/setReplaceAudioId/);
 assert.match(manager,/onManage\?\.\(file, selectedId \? "replace" : "add", selectedId, audioState\)/);
});


test("the saved character editor exposes both plant and monster libraries and reuses plant combat authoring",()=>{
 assert.match(page,/useState\("monster"\)/);
 assert.match(page,/selectCharacterType\("plant"\)/);
 assert.match(page,/selectCharacterType\("monster"\)/);
 assert.match(page,/type: asset\.type/);
 assert.match(page,/operation: "set-character-combat-settings"/);
 assert.match(page,/asset.type === "monster" && <UnifiedMonsterCombatEditor/);
 assert.match(page,/assetType=\{asset\.type\}/);
 assert.match(page,/isPlant \? "✓ حفظ جميع إعدادات النبتة"/);
 assert.match(api,/const behavior=asset\.type==="plant"\?String\(requested\.behavior\?\?current\.mode\?\?"melee"\):\(current\.mode\|\|"melee"\)/);
 assert.match(mainStudio,/asset\?\.type==="plant"&&asset\.atlasFormat/);
 assert.match(mainStudio,/href="\/studio\/single-image">تحرير النباتات والوحوش/);
});


test("saved monster preview toolbar follows the three-row reference layout without changing Atlas Import controls",()=>{
 const preview=read("../app/fx-studio/AtlasImportAnimationPreview.jsx");
 const styles=read("../app/fx-studio/fx-studio-additions.css");
 assert.match(preview,/previewMode === "workspace" \? <div className="fx-atlas-import-preview-toolbar fx-atlas-workspace-preview-toolbar"/);
 const toolbar=preview.slice(preview.indexOf('fx-atlas-workspace-preview-toolbar'),preview.indexOf(': <div className="fx-atlas-import-preview-toolbar"'));
 const frame=toolbar.indexOf("الإطار:");
 const loop=toolbar.indexOf('aria-label="إعادة الحركة"');
 const stop=toolbar.indexOf('aria-label="إيقاف الحركة"');
 const play=toolbar.indexOf('aria-label="تشغيل أو إيقاف الحركة"');
 assert.ok(frame>=0 && frame<loop && loop<stop && stop<play,"transport controls must follow frame, repeat, stop, play order");
 const zoom=toolbar.slice(toolbar.indexOf("fx-atlas-workspace-toolbar-zoom"));
 assert.ok(zoom.indexOf('aria-label="تصغير المعاينة"')<zoom.indexOf("previewZoom * 100"));
 assert.ok(zoom.indexOf("previewZoom * 100")<zoom.indexOf('aria-label="تكبير المعاينة"'));
 assert.ok(zoom.indexOf('aria-label="تكبير المعاينة"')<zoom.indexOf('aria-label="ملء الشاشة"'));
 assert.ok(zoom.indexOf('aria-label="ملء الشاشة"')<zoom.indexOf('aria-label="سرعة الحركة"'));
 assert.match(toolbar,/aria-label="تكرار الصوت طوال الحركة"/);
 assert.match(toolbar,/onClick=\{togglePreviewDirection\}/);
 assert.match(preview,/previewMode !== "workspace" && isAtlasWorkspace[\s\S]*?fx-atlas-facing-direction-toggle/);
 assert.match(styles,/\.fx-atlas-preview \.fx-atlas-workspace-preview-toolbar/);
 assert.match(styles,/\.fx-atlas-preview \.fx-atlas-workspace-toolbar-options/);
});


test("Atlas preview frame callbacks use a guarded functional React state update",()=>{
 const preview=read("../app/fx-studio/AtlasImportAnimationPreview.jsx");
 const callback=preview.slice(preview.indexOf("onFrame: (name, index) =>"),preview.indexOf("onComplete: () =>"));
 assert.match(callback,/sequencePositionRef\.current !== nextPosition/);
 assert.match(callback,/setSequencePosition\(\(currentPosition\) =>/);
 assert.match(callback,/currentPosition === nextPosition \? currentPosition : nextPosition/);
});
