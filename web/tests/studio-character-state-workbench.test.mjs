import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateCharacterStateAnimation, validateCharacterStateAnimations } from "../game/studio/characterStateAnimations.mjs";
import { applyStudioAssetFileAudit } from "../game/studio/assetReadiness.mjs";
import { cloneStudioAsset, createStudioAssetRevision, restoreStudioAssetRevision } from "../game/studio/assetVersions.mjs";
import { assetOwnedPaths, assetPathStillUsed } from "../game/studio/assetDeletion.mjs";
import { enumerateRecordFiles } from "../game/studio/assetRecordFiles.mjs";

const validState = {
  stateId: "burn",
  path: "/assets/monsters/states/brute-burn-abc123.png",
  rows: 2,
  columns: 3,
  frameCount: 6,
  fps: 12,
  loop: true
};

test("character status animation validates supported state, safe path, grid, frame count and FPS", () => {
  const result = validateCharacterStateAnimation(validState);
  assert.equal(result.valid, true);
  assert.deepEqual(result.profile, { ...validState, spriteSheet: true });
});

test("character status animation rejects unknown states, unsafe paths and mismatched frame grids", () => {
  assert.equal(validateCharacterStateAnimation({ ...validState, stateId: "made-up" }).valid, false);
  assert.equal(validateCharacterStateAnimation({ ...validState, path: "/assets/../private.png" }).valid, false);
  assert.equal(validateCharacterStateAnimation({ ...validState, rows: 1 }).valid, false);
  assert.equal(validateCharacterStateAnimation({ ...validState, fps: 31 }).valid, false);
});

test("a character may retain multiple independent status animation sheets", () => {
  const states = {
    burn: validState,
    freeze: { ...validState, stateId: "freeze", path: "/assets/monsters/states/brute-freeze.png", fps: 9 }
  };
  assert.equal(validateCharacterStateAnimations(states).valid, true);
  assert.equal(validateCharacterStateAnimations({ ...states, broken: { ...validState, stateId: "broken" } }).valid, false);
});

test("status animation sheets are preserved by asset revisions, restore and clone", () => {
  const source = {
    id: "brute", type: "monster", path: "/assets/monsters/brute.png", revision: 1,
    stateAnimations: { burn: { ...validState } }
  };
  const edited = createStudioAssetRevision(source, { ...source, stateAnimations: { freeze: { ...validState, stateId: "freeze" } } });
  assert.deepEqual(edited.versions[0].stateAnimations, source.stateAnimations);
  const restored = restoreStudioAssetRevision(edited, 1);
  assert.deepEqual(restored.stateAnimations, source.stateAnimations);
  const cloned = cloneStudioAsset(source, "brute-copy");
  assert.deepEqual(cloned.stateAnimations, source.stateAnimations);
  cloned.stateAnimations.burn.fps = 2;
  assert.equal(source.stateAnimations.burn.fps, 12);
});

test("Studio exposes the workbench before effect assignment and persists status sheets through the authenticated upload route", () => {
  const details = readFileSync(new URL("../app/studio/assets/[id]/page.js", import.meta.url), "utf8");
  const workbench = readFileSync(new URL("../app/studio/CharacterStateWorkbench.jsx", import.meta.url), "utf8");
  const effectPreview = readFileSync(new URL("../game/vfx/effects/effectPreview.mjs", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
  const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  const deletion = readFileSync(new URL("../game/studio/assetDeletion.mjs", import.meta.url), "utf8");
  assert.match(details, /CharacterStateWorkbench/);
  assert.ok(details.indexOf("<InteractionWorkbench") < details.indexOf("<CharacterStateWorkbench"));
  assert.match(readFileSync(new URL("../app/studio/InteractionWorkbench.jsx", import.meta.url), "utf8"), /EffectPicker/);
  assert.match(workbench, /CHARACTER_STATUS_STATES/);
  assert.match(workbench, /FxProjectileLibrary/);
  assert.match(workbench, /monster-projectile-controls/);
  assert.match(workbench, /asset\.type === "monster"/);
  assert.match(workbench, /FramePreview/);
  assert.match(workbench, /الصفوف/);
  assert.match(workbench, /الأعمدة/);
  assert.match(workbench, /targetRenderer/);
  assert.match(workbench, /listEffects\(\{ appliesTo: asset\.type \}\)/);
  assert.match(effectPreview, /targetRenderer = null/);
  assert.match(workbench, /stateAnimationFile/);
  assert.match(route, /validateCharacterStateAnimation/);
  assert.match(route, /createImmutableAssetPath\(config\.folder\+"\/states"/);
  assert.ok(route.includes('const stateTarget=path.join(process.cwd(),"public/assets",stateRelative);await mkdir(path.dirname(stateTarget),{recursive:true});await atomicWriteFile(stateTarget,stateAnimationBytes)'));
  assert.match(route, /stateAnimations/);
  assert.match(route, /stateAnimations/);
  const catalogRecords = readFileSync(new URL("../game/studio/catalogRecords.mjs", import.meta.url), "utf8");
  assert.match(catalogRecords, /stateAnimations: asset\.stateAnimations \|\| \{\}/);
  assert.match(catalogRecords, /stateAnimations: asset\.stateAnimations \|\| \{\}/);
  assert.match(route, /addStatePreviewUrls/);
  assert.ok(enumerateRecordFiles({ stateAnimations: { burn: { path: "/assets/states/burn.png" } } }).some((file) => file.path === "/assets/states/burn.png" && file.role === "animation:burn"));
  assert.match(battle, /queueCharacterStateTextures/);
  assert.match(battle, /registerCharacterStateAnimations/);
  assert.match(battle, /applyCharacterStateFromEffects/);
  assert.match(battle, /studioStatusOverlay/);
  assert.match(battle, /studioStatusRigRoot/);
  assert.match(battle, /studioCharacterBounds/);
  assert.match(battle, /rigRoot\.setVisible\(false\)/);
});

test("asset file audit checks every custom state sprite sheet path", () => {
  const report = {
    assets: [{
      id: "brute",
      readiness: "ready",
      errors: [],
      warnings: []
    }]
  };
  const audited = applyStudioAssetFileAudit(report, [{
    id: "brute",
    path: "/assets/monsters/brute.png",
    stateAnimations: { burn: { path: "/assets/monsters/states/brute-burn.png" } }
  }], {
    "/assets/monsters/brute.png": "present",
    "/assets/monsters/states/brute-burn.png": "missing"
  });
  assert.equal(audited.assets[0].readiness, "blocked");
  assert.ok(audited.assets[0].errors.some((message) => message.includes("brute-burn.png")));
  assert.equal(audited.fileAudit.checked, 2);
});


test("permanent deletion owns state sheets across all revisions and protects shared state paths", () => {
  const asset = { id: "brute", path: "/assets/monsters/brute.png", stateAnimations: { burn: { path: "/assets/monsters/states/burn.png" } }, versions: [{ path: "/assets/monsters/old.png", stateAnimations: { freeze: { path: "/assets/monsters/states/freeze.png" } } }] };
  assert.deepEqual(assetOwnedPaths(asset).sort(), ["/assets/monsters/brute.png", "/assets/monsters/old.png", "/assets/monsters/states/burn.png", "/assets/monsters/states/freeze.png"].sort());
  assert.equal(assetPathStillUsed([{ id: "other", stateAnimations: { burn: { path: "/assets/monsters/states/burn.png" } } }], "/assets/monsters/states/burn.png"), true);
  assert.equal(assetPathStillUsed([], "/assets/monsters/states/freeze.png"), false);
});

test("expandable movement-state panel defines seven monster and four plant defaults and uses an array", () => {
  const panel = readFileSync(new URL("../app/studio/CharacterAnimationStates.jsx", import.meta.url), "utf8");
  const panelStyles = readFileSync(new URL("../app/studio/assets/[id]/animation-states.css", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/studio/character-states/route.js", import.meta.url), "utf8");
  const deletion = readFileSync(new URL("../game/studio/assetDeletion.mjs", import.meta.url), "utf8");
  assert.match(panel, /monster:\[\["walk","المشي"\],\["run","الركض"\],\["jump","القفز"\],\["idle","الخمول"\],\["attack","الهجوم"\],\["hit","الإصابة"\],\["death","الموت"\]\]/);
  assert.match(panel, /plant:\[\["idle","الخمول"\],\["attack","الهجوم"\],\["hit","الإصابة"\],\["death","الموت"\]\]/);
  assert.match(panel, /Array\.isArray\(asset\.animationStates\)/);
  assert.match(panel, /إضافة حالة جديدة/);
  assert.match(panel, /image\/png,image\/webp/);
  assert.match(panelStyles, /\.studio-animation-state-row/);
  assert.match(panelStyles, /@media\(max-width:760px\)/);
  assert.match(panelStyles, /\.studio-animation-add/);
  assert.match(route, /animationStates/);
  assert.match(route, /createStudioAssetRevision/);
  assert.match(panel, /عدد الإطارات/);
  assert.match(panel, /Number\(state\.frameCount\)\|\|9/);
  assert.match(route, /frameCount=Number\(item\?\.frameCount\?\?previous\?\.frameCount\?\?9\)/);
  assert.ok(enumerateRecordFiles({ animationStates: [{ id: "walk", path: "/assets/states/walk.png" }] }).some((file) => file.path === "/assets/states/walk.png" && file.role === "animation:walk"));
  const versions = readFileSync(new URL("../game/studio/assetVersions.mjs", import.meta.url), "utf8");
  assert.match(versions, /animationStates: copyJson\(asset\.animationStates\)/);
  assert.match(versions, /animationStates: copyJson\(target\.animationStates\)/);
});


test("asset animation panel previews movement sheets and explicitly saves per-character clip settings", () => {
  const panel = readFileSync(new URL("../app/studio/CharacterAnimationStates.jsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../app/studio/assets/[id]/animation-states.css", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/studio/character-states/route.js", import.meta.url), "utf8");
  const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(panel, /شاشة معاينة الحركات الأساسية/);
  assert.match(panel, /AnimationPreview/);
  assert.match(panel, /image\.naturalWidth\/columns/);
  assert.match(panel, /image\.naturalHeight\/rows/);
  assert.match(panel, /Math\.floor\(Number\(state\.frameCount\)\|\|rows\*columns\)/);
  assert.match(panel, /ctx\.drawImage\(image,x,y,frameWidth,frameHeight,0,0,canvasWidth,canvasHeight\)/);
  assert.match(panel, /async function updateFrameCount\(state,value\)/);
  assert.match(panel, /inferExactSpriteGrid\(image\.naturalWidth,image\.naturalHeight,frameCount\)/);
  assert.match(panel, /rows:Number\(s\.rows\)\|\|1,columns:Number\(s\.columns\)\|\|frameCount/);
  assert.match(route, /rows=Number\(item\?\.rows\?\?previous\?\.rows\?\?1\)/);
  assert.match(route, /rows\*columns!==frameCount/);
  assert.match(panel, /canvas\.dataset\.sheetWidth/);
  assert.match(panel, /معاينة حركة/);
  assert.match(styles, /\.studio-animation-preview-canvas\{position:relative;display:flex/);
  assert.match(panel, /حفظ إعدادات الحركات/);
  assert.match(panel, /method:"PATCH"/);
  assert.match(panel, /سرعة الحركة/);
  assert.match(panel, /تكرار مستمر/);
  assert.match(route, /export async function PATCH/);
  assert.match(route, /fps/);
  assert.match(route, /createStudioAssetRevision/);
  assert.match(styles, /\.studio-animation-preview-stage/);
  assert.match(styles, /\.studio-animation-state-list\{max-height:640px;overflow-y:auto/);
  assert.match(battle, /Array\.isArray\(asset\?\.animationStates\)/);
  assert.match(battle, /hasDeathAnimation/);
});

test("effect assignment browser has a searchable list constrained by a visible scrollbar", () => {
  const picker = readFileSync(new URL("../app/studio/EffectPicker.jsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../app/studio/effects.css", import.meta.url), "utf8");
  assert.match(picker, /بحث في التأثيرات/);
  assert.match(picker, /fx-browser-scroll/);
  assert.match(picker, /normalizedSearch/);
  assert.match(styles, /\.fx-browser-scroll\{max-height:520px;overflow-y:auto/);
  assert.match(styles, /::-webkit-scrollbar-thumb/);
});


test("Studio exposes the sprite-sheet uploader for both plants and monsters and keeps the selected asset category immutable on edit", () => {
  const page = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
  assert.match(page, /\(type==="plant"\|\|type==="monster"\)&&<label className="studio-drop"/);
  assert.match(page, /data-testid="studio-character-sprite-upload" data-asset-type=\{type\}/);
  assert.match(page, /type==="monster"\?"اختر Sprite Sheet الوحش للرفع"/);
  assert.match(page, /Object\.entries\(\{type,id:targetId/);
  assert.match(route, /if\(existing&&existing\.type!==type\)return NextResponse\.json\(\{error:/);
  assert.match(route, /id,type,name:String\(form\.get\("name"\)\|\|id\)/);
});


test("monster creation exposes the complete plant combat form but saves through a dedicated monster route and projectile namespace", () => {
  const page = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
  const assetRoute = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
  const monsterRoute = readFileSync(new URL("../app/api/studio/monsters/route.js", import.meta.url), "utf8");
  const dependencies = readFileSync(new URL("../game/studio/assetDependencies.mjs", import.meta.url), "utf8");
  const readiness = readFileSync(new URL("../game/studio/assetReadiness.mjs", import.meta.url), "utf8");
  assert.match(page, /data-testid="studio-combat-fields"/);
  assert.match(page, /\(type==="plant"\|\|type==="monster"\).*studio-combat-settings/);
  assert.match(page, /type==="monster"\?"\/api\/studio\/monsters":"\/api\/studio\/assets"/);
  assert.match(page, /type==="monster"\?"monsterProjectile":"plantProjectile"/);
  assert.match(page, /type==="monster"\?"تكلفة استدعاء الوحش":"تكلفة زراعة النبتة"/);
  assert.match(assetRoute, /if\(type==="plant"\|\|type==="monster"\)/);
  assert.match(assetRoute, /expectedProjectileType=type==="monster"\?"monsterProjectile":"plantProjectile"/);
  assert.match(assetRoute, /createImmutableAssetPath\(type==="monster"\?"projectiles\/monsters":"projectiles\/plants"/);
  assert.match(assetRoute, /\(type==="plant"\|\|type==="monster"\)\?\{combat:combatProfile\}/);
  assert.match(monsterRoute, /expectedType: "monster"/);
  assert.match(monsterRoute, /saveStudioAsset\(request/);
  assert.match(dependencies, /expectedCombatProjectileType/);
  assert.match(readiness, /type === "plant" \|\| type === "monster"/);
  assert.match(readiness, /\["projectile", "plantProjectile", "monsterProjectile"\]\.includes\(candidate\.type\)/);
  assert.match(dependencies, /\["projectile", "plantProjectile", "monsterProjectile"\]\.includes\(managedTarget\?\.type\)/);
});


test("monster combat trajectory preview launches from the monster side toward plants", () => {
  const page = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../app/fx-studio/ProjectileTrajectoryEditor.jsx", import.meta.url), "utf8");
  assert.match(page, /direction=\{type==="monster"\?"right-to-left":"left-to-right"\}/);
  assert.match(page, /characterLabel=\{type==="monster"\?"الوحش":"النبتة"\}/);
  assert.match(page, /<option value="standard">Standard · متوازن<\/option>/);
  assert.match(editor, /direction==="right-to-left"\?735:105/);
  assert.match(editor, /direction==="right-to-left"\?105:735/);
  assert.match(editor, /characterLabel/);
  assert.match(editor, /targetLabel/);
});

test("main Studio edit screen exposes plant and monster animation-state upload beside the character sprite", () => {
  const page = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
  assert.match(page, /import CharacterAnimationStates from "\.\/CharacterAnimationStates\.jsx"/);
  assert.match(page, /studio-main-animation-states/);
  assert.match(page, /editingAsset&&\(type==="plant"\|\|type==="monster"\)/);
  assert.match(page, /setEditingAsset\(current=>current\?\(\{\.\.\.current,\.\.\.updated\}\):current\)/);
  assert.match(page, /setAssets\(current=>current\.map\(item=>item\.id===updated\.id/);
});

test("Studio uploads multiple named character states in one atomic character revision", () => {
  const panel = readFileSync(new URL("../app/studio/CharacterAnimationStates.jsx", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/studio/character-states/route.js", import.meta.url), "utf8");
  assert.match(panel, /multiple disabled=\{readOnly\|\|!!busy\}/);
  assert.match(panel, /uploadBatch\(files\)/);
  assert.match(panel, /batchStates/);
  assert.match(panel, /form\.append\("file:"\+item\.state\.id/);
  assert.match(panel, /frameCount=Math\.max\(1,Math\.min\(24,Number\(settings\.frameCount\)\|\|9\)\)/);
  assert.match(panel, /Number\(state\.frameCount\)\|\|9/);
  assert.match(route, /batchRaw=f\.get\("batchStates"\)/);
  assert.match(route, /batch\.length>12/);
  assert.match(route, /totalBytes>32\*1024\*1024/);
  assert.match(route, /writeFiles:uploads\.map/);
  assert.match(route, /createStudioAssetRevision/);
  assert.match(route, /writeLocalRegistryAtomically/);
  assert.match(route, /access\(target\)/);
  assert.match(route, /if\(!existed\)written\.push\(target\)/);
  assert.match(route, /previous revision references them/);
});
