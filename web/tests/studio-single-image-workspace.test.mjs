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

test("Studio exposes a separate monster-only single-image workspace",()=>{
 assert.match(page,/نظام الصورة الواحدة/);
 assert.match(page,/type:"monster"/);
 assert.match(page,/rows:"1",columns:"1",frameCount:"1"/);
 assert.match(page,/SINGLE_IMAGE_MONSTER_STATES/);
 assert.ok(page.includes("/fx-studio?asset="));
 assert.match(mainStudio,/if\(v==="plant"\|\|v==="monster"\)\{window\.location\.href="\/studio\/atlas-import";return;\}/);
 assert.match(mainStudio,/\/studio\/single-image\?asset=/);
 assert.match(page,/speedMultiplier/);
 assert.match(fxStudio,/singleImageProfile\?\.mode==="single-image"/);
 assert.match(battle,/singleImageProfile\?\.enabled\)return false/);
 assert.doesNotMatch(page,/rigProfile|createSkeletalRigProfile/);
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
 assert.match(page,/hasLegacyFrames/);
 assert.match(api,/hasAnimatedImagePayload/);
 assert.match(api,/projectileFile/);
});
test("single-image editor does not force conversion or overwrite cutout-rig assets",()=>{
 assert.ok(page.includes("const isCutoutRigAsset=Boolean(selected?.cutoutRigProfile)"));
 assert.ok(page.includes("if(!isCutoutRigAsset)values.singleImageProfile="));
 assert.ok(api.includes("cutoutRigProfile:existing?.cutoutRigProfile||null"));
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

test("single-image state controls are selected from the preview and saved as per-state motion overrides",()=>{
 assert.match(page,/StateMotionControls state=\{previewState\}/);
 assert.match(page,/LIVE STATE CONTROLS/);
 assert.match(page,/MOTION_STATE_UI/);
 assert.match(page,/motionOverrides/);
});
test("new single-image monsters are verified in the Studio registry and prepared for the in-game test monster library",()=>{
 assert.match(page,/refreshed\.some\(asset=>asset\.id===savedId\)/);
 assert.match(page,/operation:"prepare-test"/);
 assert.match(page,/مكتبة اختبار الوحوش/);
});

test("single-image save does not submit an empty custom projectile path and state controls keep per-preview-state overrides",()=>{
 assert.doesNotMatch(page,/projectilePathPoints:"\[\]"/);
 assert.match(page,/stateMotionOverrides\?\.\[state\]/);
 assert.match(page,/stateMotionOverrides:\{\.\.\.\(current\.stateMotionOverrides\|\|\{\}\)/);
 assert.match(page,/const libraryRecord=\{\.\.\.saved,previewUrl:saved\.path/);
 assert.match(page,/motionOverride:profile\.stateMotionOverrides\?\.\[activeState\]/);
 assert.match(battle,/motionOverride:authoredMotion\?\.override\|\|profile\.stateMotionOverrides\?\.\[visualState\]/);
 assert.match(combat,/projectilePathPoints == null \|\| \(Array\.isArray\(projectilePathPoints\) && projectilePathPoints\.length === 0\)/);
});


test("catalog records migrate legacy single-image monster jump defaults to grounded movement",async()=>{const {createStudioCatalogRecord}=await import("../game/studio/catalogRecords.mjs");const record=createStudioCatalogRecord({id:"legacy-single",type:"monster",name:"Legacy",path:"/legacy.png",singleImageProfile:{version:1,mode:"single-image",jump:true}});assert.equal(record.singleImageProfile.jump,false);assert.equal(record.singleImageProfile.version,2);});


test("single-image status controls use their own procedural defaults and expose landing preview",()=>{
 for(const state of ["burn","freeze","poison","electric-shock","stun-stars","land","explosion"]){
  assert.ok(page.includes(state+':{motion:"'+state+'"')||page.includes('"'+state+'":{motion:"'+state+'"'),"missing dedicated preset mapping for "+state);
 }
 assert.ok(page.includes('land:"هبوط"'));
});


test("projectile timeline editor selects a real enabled projectile attack and blocks orphan steps",()=>{
 assert.match(behaviorEditor,/getFirstEnabledProjectileAttackId\(attacks\)/);
 assert.match(behaviorEditor,/if\(!attackId\)\{setMessage\("أنشئ هجوماً مقذوفاً مفعّلاً أولاً\."\);return null;\}/);
 assert.match(behaviorEditor,/const base=createStep\(e\.target\.value\);if\(!base\)return/);
 assert.match(behaviorEditor,/attacks\.filter\(attack=>attack\.kind==="projectile"&&attack\.enabled!==false\)/);
});


test("single-image monster library and preview render the first packed Atlas frame as well as legacy grid sheets",()=>{
 assert.match(page,/import StudioAssetThumbnail from "\.\.\/\.\.\/components\/StudioAssetThumbnail\.jsx"/);
 assert.match(page,/<StudioAssetThumbnail asset=\{asset\} src=\{asset\.previewUrl\|\|asset\.path\}/);
 assert.match(page,/atlasFormat=\{selected\?\.atlasFormat\|\|""\} atlasFrames=\{selected\?\.atlasFrames\|\|\[\]\}/);
 assert.match(page,/const hasPackedAtlasFrames=Boolean\(atlasFormat&&Array\.isArray\(atlasFrames\)&&atlasFrames\.length>0\)/);
 assert.match(page,/firstAtlasFrameKey=hasPackedAtlasFrames\?JSON\.stringify\(atlasFrames\[0\]\):""/);
 assert.match(page,/const firstAtlasFrame=JSON\.parse\(firstAtlasFrameKey\)/);
 assert.match(page,/drawStudioAtlasThumbnailFrame\(context,image,firstAtlasFrame,\{width:512,height:512\}\)/);
 assert.match(page,/\},\[rawPreviewSrc,cropBaseSheet,rows,columns,firstAtlasFrameKey\]\)/);
 assert.match(page,/context\.drawImage\(image,0,0,frameWidth,frameHeight,0,0,frameWidth,frameHeight\)/);
 assert.match(page,/spriteSheet=\{!basePreview&&Boolean\(selected\?\.spriteSheet\)\}/);
});
