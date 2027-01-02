import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inferAtlasCharacterType } from "../app/fx-studio/atlasImportClient.mjs";

const page = readFileSync(new URL("../app/studio/atlas-import/page.jsx", import.meta.url), "utf8");
const mainStudio = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../app/fx-studio/FxStudioWorkspace.jsx", import.meta.url), "utf8");
const importer = readFileSync(new URL("../app/fx-studio/AtlasImportPanel.jsx", import.meta.url), "utf8");
const folderImporter = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
const packageImporter = readFileSync(new URL("../app/fx-studio/AtlasPackageImport.jsx", import.meta.url), "utf8");
const scaleControl = readFileSync(new URL("../app/fx-studio/AtlasGameScaleControl.jsx", import.meta.url), "utf8");
const preview = readFileSync(new URL("../app/fx-studio/AtlasImportAnimationPreview.jsx", import.meta.url), "utf8");
const atlasCss = readFileSync(new URL("../app/fx-studio/fx-studio-additions.css", import.meta.url), "utf8");
const importPageCss = readFileSync(new URL("../app/studio/atlas-import/atlas-import-legacy.css", import.meta.url), "utf8");
const assetsRoute = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const atlasClient = readFileSync(new URL("../app/fx-studio/atlasImportClient.mjs", import.meta.url), "utf8");
const audioCues = readFileSync(new URL("../game/studio/atlasAudioCues.mjs", import.meta.url), "utf8");
const identityModule = readFileSync(new URL("../game/studio/studioAssetIdentity.mjs", import.meta.url), "utf8");
const typeAuthoring = readFileSync(new URL("../app/fx-studio/TypeSpecificAuthoring.jsx", import.meta.url), "utf8");
const projectileLibrary = readFileSync(new URL("../app/fx-studio/FxProjectileLibrary.jsx", import.meta.url), "utf8");
const trajectoryEditor = readFileSync(new URL("../app/fx-studio/ProjectileTrajectoryEditor.jsx", import.meta.url), "utf8");
const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const previewScene = readFileSync(new URL("../game/studio/atlasPreviewScene.mjs", import.meta.url), "utf8");

test("Atlas import and saved editor keep movement name, start, end and Apply in one row", () => {
  const importPreview = readFileSync(new URL("../app/fx-studio/AtlasImportAnimationPreview.jsx", import.meta.url), "utf8");
  const savedPreview = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../app/fx-studio/fx-studio-additions.css", import.meta.url), "utf8");
  const importStart = importPreview.indexOf('<div className="fx-atlas-import-range-fields">');
  const importEnd = importPreview.indexOf('<div className="fx-atlas-import-range-track-wrap">', importStart);
  const savedStart = savedPreview.indexOf('<div className="fx-atlas-unified-range-controls">');
  const savedEnd = savedPreview.indexOf('</div>', savedStart);
  const rows = [
    [importPreview.slice(importStart, importEnd), "fx-atlas-import-range-name", "fx-atlas-import-range-apply", "Atlas import"],
    [savedPreview.slice(savedStart, savedEnd), "fx-atlas-unified-range-name", "fx-atlas-unified-range-apply", "saved monster editor"]
  ];
  for (const [source, nameClass, applyClass, label] of rows) {
    const name = source.indexOf(nameClass);
    const start = source.indexOf("البداية");
    const end = source.indexOf("النهاية");
    const apply = source.indexOf(applyClass);
    assert.ok(name >= 0 && name < start && start < end && end < apply, label + " must keep name, start, end and Apply in one ordered row");
  }
  assert.match(styles, /grid-template-columns:minmax\(54px,\.62fr\) minmax\(0,1fr\) minmax\(0,1fr\) minmax\(56px,auto\)!important/);
});


test("plant Atlas movement range displays idle while monster keeps walk", () => {
  const importPreview = readFileSync(new URL("../app/fx-studio/AtlasImportAnimationPreview.jsx", import.meta.url), "utf8");
  const savedPreview = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
  assert.match(importPreview, /walk: characterType === "plant" \? "الخمول" : "المشي"/);
  assert.match(importPreview, /<AnimationRangesPanel animations=\{animations\} frames=\{frames\} onRange=\{/);
  assert.match(importPreview, /<AnimationRangesPanel[\s\S]*?characterType=\{asset\.type\} \/>/);
  assert.match(savedPreview, /name === "walk" && characterType === "plant" \? "الخمول"/);
  assert.match(savedPreview, /<AtlasFrameStripEditor[\s\S]*?characterType=\{asset\.type\}/);
});

test("Atlas import preview carries edited Atlas combat metadata through validation and persistence", () => {
  assert.match(preview, /onAtlasCombatChange = null/);
  assert.match(preview, /hitFrame: asset\.atlasCombat\.hitFrame \?\? 0/);
  assert.match(preview, /onAtlasCombatChange\?\.\(combat\)/);
  assert.match(preview, /const combatChanged = JSON\.stringify\(combat\) !== JSON\.stringify\(initialCombat\(asset\)\)/);
  assert.match(preview, /if \(combatChanged\) onAtlasCombatChange\?\.\(combat\)/);
  assert.match(preview, /if \(animationsChanged\) onAnimationsChange\?\.\(animations\)/);
  assert.match(folderImporter, /onAtlasCombatChange=\{\(value\) => \{ if \(selectedCharacter\) setWorkspaceOverrides[\s\S]*?else onAtlasCombatChange\(candidate\.key, value\); \}\}/);
  assert.match(folderImporter, /atlasCombatEdited: true/);
  assert.match(folderImporter, /onAtlasCombatChange=\{changeAtlasCombat\}/);
  assert.match(atlasClient, /form\.set\("atlasCombatDraft", JSON\.stringify\(candidate\.validation\?\.parsed\?\.atlasCombat \?\? null\)\)/);
  assert.match(assetsRoute, /form\.get\("atlasCombatDraft"\)/);
  assert.match(assetsRoute, /atlasCombat:atlasCombatDraft/);
  assert.match(assetsRoute, /atlasCombat:\{\.\.\.\(priorEdits\.atlasCombat\|\|\{\}\),userEdited:true/);
});

test("new plant and monster imports have one entry point through Atlas Import", () => {
  assert.match(mainStudio, /useState\("background"\)/);
  assert.match(mainStudio, /if\(v==="plant"\|\|v==="monster"\)\{window\.location\.href="\/studio\/atlas-import";return;\}/);
  assert.match(mainStudio, /استيراد النباتات والوحوش عبر Atlas/);
  assert.doesNotMatch(mainStudio, /fx-kit-entry-link/);
});

test("Atlas import and monster editor expose the same audio file and cue management controls", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  const sharedAudio = readFileSync(new URL("../app/fx-studio/AtlasAudioFileManagement.jsx", import.meta.url), "utf8");
  assert.match(folderImporter, /const draftAudioManagement = !selectedCharacter/);
  assert.match(folderImporter, /key=\{candidate\.key \+ ":draft-audio:" \+ candidate\.type\}/);
  assert.match(folderImporter, /<AtlasAudioFileManagement/);
  assert.match(folderImporter, /onDraftFilesChange=/);
  assert.match(sharedAudio, /draftMode = false/);
  assert.match(sharedAudio, /onDraftFilesChange\?\.\(next\)/);
  assert.match(folderImporter, /previewUrl: URL\.createObjectURL\(entry\.file\)/);
  assert.match(folderImporter, /URL\.revokeObjectURL\(entry\.previewUrl\)/);
  assert.match(preview, /إزالة من حزمة الاستيراد/);
  assert.match(folderImporter, /audioManagement=\{selectedCharacter \? savedAudioManagement : draftAudioManagement\}/);
  assert.match(singleImage, /audioManagement=\{audioManagement\}/);
  assert.match(preview, /\{audioManagement\}/);
  assert.match(preview, /onAudioFilesChange/);
  assert.match(preview, /إعدادات أصوات Atlas/);
  assert.match(preview, /entry\.file\?\.name \|\| entry\.name/);
});

test("Monster editor reuses the Atlas workspace without duplicate legacy combat panels or nested controls", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  const previewPosition = folderImporter.indexOf("<AtlasAnimationPreview");
  const identityPosition = folderImporter.indexOf('className="fx-atlas-identity-fields"', previewPosition);
  assert.ok(previewPosition >= 0 && identityPosition > previewPosition, "character identity is passed into the shared Atlas preview heading");
  assert.match(preview, /<AtlasCombatSettings/);
  assert.doesNotMatch(preview, /fx-atlas-combat-editor|إزالة إعدادات القتال|إنشاء إعدادات قتال لهذا الأصل/);
  assert.match(singleImage, /<AtlasAnimationPreview/);
  assert.match(singleImage, /<FxProjectileLibrary/);
  assert.match(singleImage, /<UnifiedMonsterCombatEditor/);
  assert.match(singleImage, /<details id="atlas-projectile-link"/);
  assert.doesNotMatch(importer, /المعرّف البرمجي/);
});

test("Atlas import and monster editor share unified combat and projectile authoring before asset creation", () => {
  assert.match(folderImporter, /<UnifiedMonsterCombatEditor[\s\S]*?draftMode[\s\S]*?onDraftChange=/);
  assert.match(folderImporter, /<FxProjectileLibrary[\s\S]*?asset=\{selectedCharacter\}[\s\S]*?draftMode onDraftChange=/);
  assert.match(folderImporter, /const candidateDraftAsset = \{/);
  assert.match(folderImporter, /path: candidate\.imagePreviewUrl/);
  assert.match(folderImporter, /atlasFrames: candidate\.validation\.parsed\?\.frames/);
  assert.match(folderImporter, /atlasFrameConfig: candidateFrameConfig/);
  assert.match(folderImporter, /sizePercent: workspaceScalePercent/);
  assert.match(folderImporter, /key=\{candidate\.key \+ \":draft-projectile:\" \+ candidate\.type\}/);
  assert.doesNotMatch(folderImporter, /key=\{candidate\.key \+ \":draft-projectile:\" \+ JSON\.stringify/);
  assert.match(folderImporter, /unifiedCombatProfile: candidate\.unifiedCombatProfile/);
  assert.match(projectileLibrary, /draftMode=false,onDraftChange/);
  assert.match(projectileLibrary, /if\(draftMode\)[\s\S]*?draftChangeRef\.current\?\.\(draft\)/);
  assert.match(atlasClient, /unifiedMonsterCombatProfile/);
  assert.match(atlasClient, /projectileLoadout/);
  assert.match(assetsRoute, /updateStudioAuthoringProfile\(\{\.\.\.\(existing\|\|\{\}\),id,type,status:"draft",combat:atlasCombatProfile\},"unifiedMonsterCombat"/);
  assert.match(assetsRoute, /submittedProjectileLoadout\.combat/);
  assert.match(assetsRoute, /submittedProjectileLoadout\.fxProfile/);
  assert.match(assetsRoute, /\.\.\.unifiedCombatFields/);
  const recordStart = assetsRoute.indexOf("const recordData={", assetsRoute.indexOf("async function saveAtlasImport"));
  const recordEnd = assetsRoute.indexOf("const record=createStudioAssetRevision", recordStart);
  const atlasRecordData = assetsRoute.slice(recordStart, recordEnd);
  assert.match(atlasRecordData, /effects:Array\.isArray\(submittedProjectileLoadout\.effects\)\?submittedProjectileLoadout\.effects/);
  assert.equal((atlasRecordData.match(/^\s*effects\s*:/gm) || []).length, 1, "submitted projectile effects must not be overwritten later in the asset record");
  assert.match(readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8"), /<UnifiedMonsterCombatEditor[\s\S]*?asset=\{asset\}/);
});

test("Atlas import allocates new IDs server-side and never reuses deletion tombstones", () => {
  assert.doesNotMatch(folderImporter, /المعرّف البرمجي/);
  assert.doesNotMatch(atlasClient, /form\.set\("id"/);
  assert.match(identityModule, /createStudioCharacterIdentity/);
  assert.match(identityModule, /deletedAssetIds/);
  assert.match(assetsRoute, /deletedAssetIds:Array\.isArray/);
  assert.match(assetsRoute, /saveAtlasImport\(form,old,registrySha,identity\.id,type,null\)/);
});

test("Atlas Import routes farmers, monsters, and plants to their explicit libraries", () => {
  assert.equal(inferAtlasCharacterType("Farmers/worker-01"), "farmer");
  assert.equal(inferAtlasCharacterType("مزارعين/worker-01"), "farmer");
  assert.equal(inferAtlasCharacterType("Monsters/m001"), "monster");
  assert.equal(inferAtlasCharacterType("Plants/p001"), "plant");
  assert.equal(inferAtlasCharacterType("worker-01"), "");
  assert.ok(folderImporter.includes("inferAtlasCharacterType(candidate.key)"));
  assert.ok(folderImporter.includes('asset.type === "farmer" ? "مزارع"'));
  assert.match(folderImporter, /اختر نباتاً أو وحشاً أو مزارعاً/);
  assert.ok(folderImporter.includes("candidate.type && candidate.validation.valid"));
});

test("Atlas Import presents one expanded workspace and keeps ZIP results on the same page", () => {
  assert.doesNotMatch(importer, /AtlasPackageImport|atlas-package-import|استيراد حزمة تعريف جاهزة/);
  assert.match(importer, /<AtlasFolderImport assets=\{assets\} busy=\{busy\} onImported=\{onImported\} \/>/);
  assert.doesNotMatch(importer, /setImportProjectileAttachment|importProjectileId|setEditedAnimations|uploadAtlasFiles|<FxProjectileLibrary|<UnifiedMonsterCombatEditor/);
  assert.match(importer, /id="atlas-folder-import"/);
  assert.match(importer, /fx-atlas-import-workspace/);
  assert.doesNotMatch(importer, /<details[^>]*atlas-folder-import/);
  assert.match(folderImporter, /id="fx-atlas-zip" type="file"/);
  assert.match(folderImporter, /expandAtlasZip\(file\)/);
  assert.match(folderImporter, /className="fx-atlas-source-picker-grid"/);
  assert.match(folderImporter, /<FxProjectileLibrary[\s\S]*?asset=\{selectedCharacter\}[\s\S]*?draftMode onDraftChange=/);
  assert.match(preview, /<AtlasCombatSettings \{\.\.\.characterCombatSettings\}/);
  assert.match(folderImporter, /<AtlasAnimationPreview/);
});

test("Atlas ZIP package controls use the standalone Studio palette and responsive layout", () => {
  assert.match(atlasCss, /\.fx-atlas-package-import/);
  assert.match(atlasCss, /\.fx-atlas-package-result/);
  assert.match(atlasCss, /@media\(max-width:620px\)/);
});

test("Atlas Import supports Universal package preview, conflict review, and resource import", () => {
  assert.match(packageImporter, /api\/studio\/universal-package-preview/);
  assert.match(packageImporter, /api\/studio\/universal-package-import/);
  assert.match(packageImporter, /STUDIO_WRITE_CONFLICT/);
  assert.match(packageImporter, /expectedConflictFingerprint/);
  assert.match(packageImporter, /conflictResolutions/);
  assert.match(packageImporter, /temporaryRegistry/);
  assert.match(packageImporter, /\["plant", "monster"\]/);
  assert.match(packageImporter, /لم يتم الحفظ/);
});

test("Single-image monster authoring links back to the single Atlas Import entry", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /href="\/studio\/atlas-import"/);
  assert.doesNotMatch(singleImage, /href="\/studio\/cutout-import"/);
});

test("Legacy character import URLs redirect to the single Atlas Import workflow", () => {
  for (const route of ["cutout-import", "plant-package-import", "universal-package-import"]) {
    const source = readFileSync(new URL("../app/studio/" + route + "/page.jsx", import.meta.url), "utf8");
    assert.match(source, /redirect\("\/studio\/atlas-import"\)/);
    assert.doesNotMatch(source, /useState|<form|packageZip/);
  }
});

test("Atlas import and monster editor defer character settings to one save-all button", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(folderImporter, /حفظ جميع إعدادات الشخصية/);
  assert.match(folderImporter, /deferSave onDraftChange=/);
  assert.match(folderImporter, /operation: "set-atlas-audio-cues"/);
  assert.match(folderImporter, /operation: "set-projectile-loadout"/);
  assert.match(singleImage, /حفظ جميع إعدادات الوحش/);
  assert.match(singleImage, /deferSave/);
  assert.match(singleImage, /operation: "set-atlas-audio-cues"/);
  assert.match(singleImage, /operation: "set-authoring-profile"/);
  assert.match(singleImage, /operation: "set-projectile-loadout"/);
  assert.doesNotMatch(singleImage, /حفظ اسم الشخصية|حفظ حجم الشخصية|حفظ إعدادات القتال الموحد|حفظ تعديلات Atlas/);
});
 
test("Atlas import and folder import live on a standalone authenticated Studio page", () => {
  assert.match(page, /<AtlasImportPanel assets=\{assets\} busy=\{busy\} onImported=\{refreshAssets\} \/>/);
  assert.match(page, /fetch\("\/api\/studio\/session"/);
  assert.match(page, /fetch\("\/api\/studio\/assets"/);
  assert.doesNotMatch(page, /href="\/(?:fx-studio|studio)"/);
  assert.match(page, /استيراد الشخصيات/);
  assert.ok(importer.includes("<AtlasFolderImport"));
  assert.doesNotMatch(importer, /AtlasAudioCueEditor/);
  assert.doesNotMatch(folderImporter, /AtlasAudioCueEditor/);
  assert.ok(!workspace.includes("AtlasImportPanel"), "FX Studio must not render the Atlas import form");
  assert.ok(workspace.includes('href="/studio/atlas-import"'), "FX Studio should link to the standalone importer");
});

test("Atlas import keeps projectile selection, trajectory editing, and combat persistence in the same workflow", () => {
  const projectile = readFileSync(new URL("../app/fx-studio/FxProjectileLibrary.jsx", import.meta.url), "utf8");
  const trajectory = readFileSync(new URL("../app/fx-studio/ProjectileTrajectoryEditor.jsx", import.meta.url), "utf8");
  const unifiedEditor = readFileSync(new URL("../app/fx-studio/UnifiedMonsterCombatEditor.jsx", import.meta.url), "utf8");
  assert.match(folderImporter, /<FxProjectileLibrary[\s\S]*?asset=\{selectedCharacter\}[\s\S]*?draftMode onDraftChange=/);
  assert.match(folderImporter, /import UnifiedMonsterCombatEditor from "\.\/UnifiedMonsterCombatEditor\.jsx"/);
  assert.match(folderImporter, /selectedCharacter\.type === "monster"/);
  assert.match(folderImporter, /<UnifiedMonsterCombatEditor[\s\S]*?draftMode[\s\S]*?onDraftChange=/);
  assert.match(folderImporter, /onAssetSaved=\{onImported\}/);
  assert.match(unifiedEditor, /profileType: "unifiedMonsterCombat"/);
  assert.match(projectile, /<ProjectileTrajectoryEditor/);
  assert.match(projectile, /operation:"set-projectile-loadout",profile,effects:characterEffects,combat:requestedCombat/);
  assert.match(projectile, /projectilePathPoints:trajectory\.points/);
  assert.match(assetsRoute, /setAssetFxProfile\(id,body\.profile,body\.effects,body\.expectedRevision,body\.combat\)/);
  assert.match(assetsRoute, /ownership:"shared"/);
  assert.match(assetsRoute, /projectileProfile:requestedProjectileProfile/);
  assert.match(assetsRoute, /projectileProfile:linked\.projectileProfile\|\|null/);
  assert.match(projectile, /projectileRecord\.projectileProfile\?\.projectile/);
  assert.match(projectile, /projectileRecord\.projectileProfile\?\.effects/);
  assert.match(projectile, /form\.set\("type",kind\)/);
  assert.match(projectile, /form\.set\("frameCount",String\(grid\.frameCount\|\|1\)\)/);
  assert.ok(readFileSync(new URL("../game/studio/assetTypes.mjs", import.meta.url), "utf8").includes('projectile:{folder:"projectiles/shared"'));
  assert.match(readFileSync(new URL("../game/studio/catalogRecords.mjs", import.meta.url), "utf8"), /linked\.projectileProfile\?\.effects/);
  assert.match(readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8"), /attachment\?\.projectileProfile\?\.projectile/);
  assert.match(trajectory, /واسحبه لتشكيل المسار/);
  assert.match(trajectory, /سرعة القذيفة/);
});

test("Atlas import exposes and persists a gameplay-size control for single and folder imports", () => {
  assert.match(scaleControl, /حجم النبتة أو الوحش داخل اللعبة/);
  assert.match(scaleControl, /type="range" min="100" max="1000" step="1"/);
  assert.match(scaleControl, /Array\.from\(\{ length: 10 \}/);
  assert.match(preview, /gameScalePercent = 100/);
  assert.match(preview, /className="fx-atlas-import-range-column"[\s\S]*<AnimationRangesPanel[\s\S]*<AtlasGameScaleControl[\s\S]*fx-atlas-import-animation-tabs[\s\S]*fx-atlas-import-preview-toolbar[\s\S]*className="fx-atlas-import-stage-column"/);
  assert.doesNotMatch(importer, /validation\.parsed && previewVisible && <label className="fx-atlas-game-size-control/);
  assert.match(atlasCss, /\.fx-atlas-import-page \.fx-atlas-game-size-control--panel\s*\{[^}]*display:grid!important/s);
  assert.match(importPageCss, /fx-atlas-import-range-column\{[\s\S]*align-content:start/);
  assert.match(importPageCss, /fx-atlas-import-range-column>\.fx-atlas-game-size-control--panel\{[\s\S]*padding:7px 9px!important/);
  assert.match(importPageCss, /fx-atlas-import-range-column>\.fx-atlas-game-size-control--panel>small\{\s*display:none/);
  assert.match(folderImporter, /const workspaceScalePercent = normalizeAtlasWorkspaceScalePercent\(activeWorkspaceOverrides\?\.scalePercent/);
  assert.match(folderImporter, /activeWorkspaceOverrides\?\.scalePercent \?\? \(selectedCharacter \? \(selectedCharacter\.type === "farmer" \? selectedCharacter\.farmerProfile\?\.sizePercent : selectedCharacter\.combat\?\.sizePercent\) : candidate\.gameScalePercent\)/);
  assert.match(folderImporter, /gameScaleEdited: true/);
  assert.match(folderImporter, /gameScalePercent=\{workspaceScalePercent\}/);
  assert.match(folderImporter, /onGameScaleChange=\{changeGameScale\}/);
  assert.match(folderImporter, /onGameScaleChange=\{\(value\) => \{ if \(selectedCharacter\)[\s\S]*?else onGameScaleChange\(candidate\.key, value\); \}\}/);
  assert.match(folderImporter, /const gameScalePercent = Math\.max\(100, Math\.min\(1000,/);
  assert.match(folderImporter, /gameScaleEdited: true/);
  assert.match(atlasClient, /candidate\.gameScaleEdited === true/);
  assert.match(assetsRoute, /gameScalePercent=form\.has\("gameScalePercent"\)/);
  assert.match(assetsRoute, /sizePercent:gameScalePercent/);
  assert.match(assetsRoute, /gameScalePercent<100\|\|gameScalePercent>1000/);
  assert.match(battleScene, /sizeFactor = PhaserMath\.Clamp\(\(Number\(studioPlant\.combat\?\.sizePercent\) \|\| 100\) \/ 100, 0\.25, 10\)/);
  assert.match(previewScene, /Math\.max\(0\.25, Math\.min\(10, Number\(characterScale\)/);
  assert.match(battleScene, /sizeFactor = PhaserMath\.Clamp\(\(Number\(studioPlant\.combat\?\.sizePercent\) \|\| 100\) \/ 100/);
});


test("Import Atlas provides one clear range editor for every animation, not only the selected tab", () => {
  assert.ok(preview.includes("fx-atlas-import-all-ranges"));
  assert.ok(preview.includes("Object.entries(animations).map(([name, clip])"));
  assert.ok(preview.includes('aria-label={"بداية حركة " + name}'));
  assert.ok(preview.includes('aria-label={"نهاية حركة " + name}'));
  assert.ok(preview.includes("const startIndex = startNumber - 1"));
  assert.ok(preview.includes("availableIndices.includes(startIndex)"));
  assert.ok(preview.includes("uniqueFrameNumbers"));
  assert.ok(preview.includes("onApply(name, startIndex, endIndex)"));
  assert.ok(atlasCss.includes(".fx-atlas-preview--import .fx-atlas-import-all-ranges-grid"));
});


test("Import Atlas applies a page-wide readable palette to every section and control", () => {
  assert.match(importPageCss, /\.fx-atlas-import-page\.fx-standalone/);
  assert.match(importPageCss, /\.fx-atlas-import-page input:not\(\[type="checkbox"\]\)/);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-file-drop/);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-animation-cards/);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-save-row/);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-stage/);
});


test("Import Atlas frame library is a horizontal readable strip and audio lane spans the editor", () => {
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-library-grid\s*\{[^}]*display:flex;flex-flow:row nowrap/s);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-library-item\s*\{[^}]*flex:0 0 clamp/s);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-animation-audio-row\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)/s);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-animation-audio-track-viewport\s*\{[^}]*width:100%/s);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-row button\s*\{[^}]*background:#168d58/s);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-frame-library-filters input/);
});


test("Atlas library zoom scales both the frame cards and their thumbnail canvas", () => {
  assert.match(preview, /className="fx-atlas-library-item" key=\{key\} style=\{\{ "--atlas-library-zoom": libraryZoom \}\}/);
  assert.match(atlasCss, /flex-basis:calc\(clamp\(142px,15vw,184px\) \* var\(--atlas-library-zoom,1\)\)/);
  assert.match(atlasCss, /max-height:calc\(94px \* var\(--atlas-library-zoom,1\)\)!important/);
});


test("Every-animation range editor uses Atlas library positions, shows a visual interval, and reports unapplied edits", () => {
  const range = preview.slice(preview.indexOf("function AnimationRangeRow("), preview.indexOf("function AnimationCardsEditor("));
  assert.match(range, /findAtlasFrame\(reference, frames\)/);
  assert.match(range, /atlasFrameIndex\(frame, frames\)/);
  assert.match(range, /const startIndex = startNumber - 1/);
  assert.match(range, /const endIndex = endNumber - 1/);
  assert.match(range, /availableIndices\.includes\(startIndex\)/);
  assert.match(range, /availableIndices\.includes\(endIndex\)/);
  assert.match(range, /onApply\(name, startIndex, endIndex\)/);
  assert.match(range, /fx-atlas-import-range-track-selection/);
  assert.doesNotMatch(range, /تعديلات غير مطبقة/);
  assert.match(range, /النطاق المطبق/);
  assert.match(range, /fx-atlas-import-range-count/);
  assert.match(atlasCss, /fx-atlas-import-range-track-selection/);
  assert.match(atlasCss, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});


test("Import Atlas range cards keep controls on separate rows and audio lanes span the animation card", () => {
  assert.match(preview, /className="fx-atlas-import-range-apply"/);
  assert.match(preview, /fx-atlas-import-range-fields/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-fields\s*\{[^}]*grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(76px,\.55fr\)/s);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-animation-card>\.fx-atlas-animation-audio-row,\s*\.fx-atlas-preview--import \.fx-atlas-animation-card>\.fx-atlas-animation-audio-empty\s*\{[^}]*grid-column:1\/-1!important/s);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-animation-card>\.fx-atlas-animation-audio-row\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)!important/s);
});


test("Import Atlas preview uses a compact top toolbar without a side panel or all-frames timeline", () => {
  assert.match(preview, /fx-atlas-import-preview-toolbar/);
  assert.ok(preview.indexOf("fx-atlas-import-animation-tabs") > preview.indexOf("<AtlasGameScaleControl"));
  assert.ok(preview.indexOf("fx-atlas-import-preview-toolbar") > preview.indexOf("fx-atlas-import-animation-tabs"));
  assert.ok(preview.indexOf("fx-atlas-import-preview-toolbar") < preview.indexOf("fx-atlas-import-stage-column"));
  assert.match(preview, /!isAtlasWorkspace && <div className="fx-atlas-controls-column">/);
  assert.match(preview, /aria-label="سرعة الحركة"/);
  assert.match(preview, /aria-label="تكرار الصوت طوال الحركة"/);
  assert.doesNotMatch(preview, /AtlasFrameTimeline|المسار الزمني لجميع إطارات Atlas/);
  assert.ok(atlasCss.includes(".fx-atlas-preview--import .fx-atlas-import-preview-toolbar"));
});


test("Import Atlas resolves frame usage against the same frame resolver used by animation playback", () => {
  assert.match(preview, /const resolved = findAtlasFrame\(reference, frames\)/);
  assert.match(preview, /const key = String\(resolved\.name \?\? resolved\.index \?\? index\)/);
  assert.match(preview, /frames\.length - unassignedCount/);
  assert.match(preview, /frameNumber=\{originalIndex \+ 1\}/);
  assert.match(preview, /type="range" min="50" max="500" step="10"/);
});

test("Import Atlas preview and frame library use balanced responsive columns and a fixed horizontal thumbnail viewport", () => {
  assert.match(importPageCss, /grid-template-columns:minmax\(0,1\.7fr\) minmax\(270px,\.9fr\)!important/);
  assert.match(importPageCss, /height:clamp\(320px,44vh,500px\)!important/);
  assert.match(importPageCss, /min-height:0!important/);
  assert.match(importPageCss, /height:252px;[\s\S]*overflow-x:auto!important;[\s\S]*overflow-y:hidden!important/);
  assert.match(importPageCss, /max-height:236px/);
  assert.match(importPageCss, /object-position:center/);
});


test("Atlas Import uses full-width Studio styling and a viewport-filling preview stage", () => {
  assert.match(atlasCss, /\.fx-atlas-import-page\s*\{[^}]*width:100%[^}]*max-width:none/s);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-stage--import\s*\{[^}]*height:clamp\(520px,76vh,900px\)/s);
  assert.match(atlasCss, /linear-gradient\(145deg,rgba\(18,34,25/);
  assert.match(atlasCss, /#e8bd65/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-preview-toolbar/);
});


test("Atlas import preview forcibly spans the full page width with no side controls rail", () => {
  assert.match(atlasCss, /\.fx-atlas-import-page \.fx-atlas-preview--import \.fx-atlas-source\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)!important/s);
  assert.match(atlasCss, /\.fx-atlas-import-page \.fx-atlas-preview--import \.fx-atlas-controls-column\{display:none!important\}/);
  assert.match(atlasCss, /height:clamp\(520px,78vh,1000px\)!important/);
  assert.match(atlasCss, /grid-column:1\/-1!important/);
});


test("Atlas import preview enables mouse dragging without writing a game position", () => {
  assert.match(preview, /enablePreviewDrag: isAtlasWorkspace/);
  assert.match(preview, /is-preview-draggable/);
  assert.match(previewScene, /this\.input\.setDraggable\(this\.sprite\)/);
  assert.match(previewScene, /this\.sprite\.setPosition\(dragX, dragY\)/);
  assert.match(previewScene, /enablePreviewDrag = false/);
  assert.doesNotMatch(previewScene, /asset\.position\s*=|asset\.x\s*=|asset\.y\s*=/);
});


test("Atlas preview scene wires Phaser drag input only when preview dragging is enabled", () => {
  assert.match(previewScene, /this\.enablePreviewDrag = enablePreviewDrag === true/);
  assert.match(previewScene, /if \(this\.enablePreviewDrag\)\s*\{[\s\S]*?this\.sprite\.setInteractive\(\{ useHandCursor: true \}\)[\s\S]*?this\.input\.setDraggable\(this\.sprite\)[\s\S]*?this\.input\.on\("drag"/);
  assert.match(previewScene, /this\.sprite\.setPosition\(dragX, dragY\)/);
});


test("Atlas animation range panel never exceeds preview height and keeps compact usable controls", () => {
  assert.match(importPageCss, /\.fx-atlas-preview--import \.fx-atlas-import-preview-workspace\s*\{[^}]*--atlas-import-preview-height:clamp\(420px,72vh,900px\)/s);
  assert.match(importPageCss, /height:var\(--atlas-import-preview-height\)/);
  assert.match(importPageCss, /max-height:var\(--atlas-import-preview-height\)/);
  assert.match(importPageCss, /grid-template-rows:auto minmax\(0,1fr\)/);
  assert.match(importPageCss, /grid-template-columns:repeat\(2,minmax\(0,1fr\)/);
  assert.match(importPageCss, /overflow-y:auto/);
  assert.match(preview, /<p>حدد أول وآخر إطار لكل حركة مباشرة\.<\/p>/);
  assert.match(preview, /<label>البداية\s*<input/);
  assert.match(preview, /<label>النهاية\s*<input/);
});


test("Atlas gameplay scale control shows one scale value and keeps the gameplay effect explicit", () => {
  assert.match(scaleControl, /<output>\{\(percent \/ 100\)\.toFixed\(2\)\}×<\/output>/);
  assert.doesNotMatch(scaleControl, /\{percent\}%/);
  assert.match(scaleControl, /يغيّر الحجم الفعلي لهذه الشخصية في ساحة اللعب/);
  assert.match(importPageCss, /fx-atlas-game-size-control--panel\{[\s\S]*?background:linear-gradient\(145deg,rgba\(49,58,43/);
  assert.match(importPageCss, /font-size:20px/);
});

test("Atlas preview character fit uses more of the preview canvas without changing aspect ratio", () => {
  assert.match(previewScene, /const scale = Math\.min\(360 \/ logicalWidth, 390 \/ logicalHeight\)/);
  assert.match(previewScene, /this\.sprite\.setScale\(scale\)/);
});


test("Atlas animation ranges render as four compact horizontal bars stacked vertically", () => {
  assert.match(importPageCss, /\.fx-atlas-preview--import \.fx-atlas-import-all-ranges-grid\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)/s);
  assert.match(importPageCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-row\s*\{[^}]*grid-template-columns:minmax\(76px,\.8fr\) minmax\(0,2fr\) minmax\(64px,\.62fr\)/s);
  assert.match(importPageCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-fields\s*\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/s);
  assert.match(importPageCss, /max-height:var\(--atlas-import-preview-height\)/);
});


test("Atlas animation range rows stay compact instead of stretching to preview height", () => {
  assert.match(importPageCss, /height:auto!important;[\s\S]*?max-height:min\(260px,var\(--atlas-import-preview-height,72vh\)\)!important/);
  assert.match(importPageCss, /grid-auto-rows:46px!important/);
  assert.match(importPageCss, /height:46px!important/);
  assert.match(importPageCss, /grid-template-columns:minmax\(62px,\.72fr\) minmax\(0,2\.4fr\) 58px!important/);
  assert.match(importPageCss, /height:27px!important/);
});


test("Atlas animation range strips omit status and frame wording and maximize input width", () => {
  const rangeRows = preview.slice(preview.indexOf("function AnimationRangeRow("), preview.indexOf("function AnimationRangesPanel("));
  assert.doesNotMatch(rangeRows, /محفوظ|غير مطبق|إطار البداية|إطار النهاية/);
  assert.match(preview, /<label>البداية/);
  assert.match(preview, /<label>النهاية/);
  assert.match(importPageCss, /grid-template-columns:minmax\(58px,\.55fr\) minmax\(0,5fr\) 48px!important/);
  assert.match(importPageCss, /padding:2px 3px!important/);
});


test("Atlas Import places projectile linking immediately below the Atlas frame library", () => {
  assert.ok(folderImporter.includes('const projectileLinkSection = <details'));
  assert.ok(folderImporter.includes('id={"atlas-projectile-link-" + candidate.key}'));
  assert.ok(folderImporter.includes("belowFrameLibrary={projectileLinkSection}"));
  const libraryPosition = preview.indexOf("<AtlasFrameLibrary");
  const libraryClose = preview.indexOf("/>}", libraryPosition);
  const projectilePosition = preview.indexOf("{belowFrameLibrary}");
  assert.ok(libraryPosition >= 0 && libraryClose > libraryPosition);
  const atlasCombatPosition = preview.indexOf('aria-label="إعدادات قتال Atlas"');
  assert.ok(projectilePosition > atlasCombatPosition, "shared projectile and unified combat editors follow Atlas combat settings");
  assert.ok(folderImporter.includes("defaultSelectedCharacterId"));
  assert.ok(folderImporter.includes("selectedCharacter?.id"));
  assert.ok(folderImporter.includes("fx-atlas-draft-workspace"));
});


test("Atlas Import dashboard controls, cards, and preview use compact dimensions", () => {
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-dashboard-grid\s*\{[^}]*align-items:stretch!important/s);
  assert.match(importPageCss, /\.fx-atlas-dashboard-banner\s*\{[^}]*min-height:76px/s);
  assert.match(importPageCss, /\.fx-atlas-dashboard-nav a\s*\{[^}]*min-height:46px/s);
  assert.match(importPageCss, /\.fx-atlas-dashboard-atlas>\.fx-upload-form>\.fx-file-drop\s*,[\s\S]*?min-height:48px!important/s);
  assert.match(importPageCss, /\.fx-atlas-dashboard-card input:not\(\[type="file"\]\):not\(\[type="checkbox"\]\),[\s\S]*?height:32px!important/s);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-preview--import \.fx-atlas-stage--import\s*\{[^}]*height:clamp\(360px,48vh,560px\)!important/s);
});


test("Atlas Import uses a single full-width primary row and vertically stacked accordion sections", () => {
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-dashboard-atlas\{grid-area:atlas!important;grid-column:1\/-1!important\}/);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-dashboard-folder-accordion\{grid-area:folder!important;grid-column:1\/-1!important\}/);
  assert.match(importPageCss, /grid-template-areas:"folder" "atlas"!important/);
  assert.doesNotMatch(importPageCss, /fx-atlas-dashboard-projectile-accordion/);
});


test("Atlas folder import opens only the first valid preview and wires audio uploads to its candidate", () => {
  const sharedAudio = readFileSync(new URL("../app/fx-studio/AtlasAudioFileManagement.jsx", import.meta.url), "utf8");
  assert.ok(folderImporter.includes("const firstPreviewIndex = candidates.findIndex((candidate) =>"));
  assert.ok(folderImporter.includes("defaultPreviewOpen={index === firstPreviewIndex}"));
  assert.ok(folderImporter.includes("onAudioFilesChange={changeAudioFiles}"));
  assert.ok(folderImporter.includes("function changeAudioFiles(key, update)"));
  assert.ok(folderImporter.includes("getAtlasAudioValidationErrors"));
  assert.ok(folderImporter.includes("<AtlasAudioFileManagement"));
  assert.ok(folderImporter.includes("onDraftFilesChange="));
  assert.ok(sharedAudio.includes("draftMode = false"));
  assert.ok(sharedAudio.includes('type="file"'));
  assert.ok(sharedAudio.includes('accept=".mp3,.wav,.ogg,.m4a'));
  assert.ok(sharedAudio.includes("audioFiles.map((entry, index)"));
  assert.ok(sharedAudio.includes("onDraftFilesChange?.(next)"));
});

test("Atlas import animation previews render inline inside their character card", () => {
  assert.doesNotMatch(preview, /createPortal|document\.body\.style|aria-modal/);
  assert.match(folderImporter, /onAudioFilesChange=\{selectedCharacter \? saveSavedAudioCues : \(update\) => onAudioFilesChange\(candidate\.key, update\)\}/);
  assert.match(preview, /onClose, previewMode = "workspace"/);
  assert.match(folderImporter, /onClose=\{\(\) => setPreviewOpen\(false\)\}/);
  assert.doesNotMatch(importPageCss, /\.fx-atlas-import-preview-overlay[^{]*\{[^}]*position:fixed/s);
  assert.match(importPageCss, /\.fx-atlas-import-preview-overlay>\.fx-atlas-preview--import\s*\{[^}]*width:100%!important;[^}]*max-width:none!important/s);
});


test("Folder-wide review action stays visible and navigates to the next unreviewed character", () => {
  assert.match(folderImporter, /reviewAction=\{\(closePreview\) => <>[\s\S]*?<label className="fx-atlas-review-check">[\s\S]*?اختبرت معاينة هذه الشخصية وحركاتها وأصواتها قبل الاستيراد[\s\S]*?<button type="button" className="fx-atlas-import-save"[\s\S]*?انتقل لمراجعة الشخصية المتبقية/);
  assert.match(folderImporter, /closePreview\(\);[\s\S]*setFocusPendingReview\(true\)/);
  assert.match(folderImporter, /data-atlas-review-pending=\{candidate\.reviewed !== true && !candidate\.result\?\.ok \? "true" : undefined\}/);
  assert.match(folderImporter, /document\.querySelector\('input\[data-atlas-review-pending="true"\]'\)/);
  assert.match(folderImporter, /disabled=\{disabled \|\| readyCount === 0 \|\| candidates\.some\(\(item\) => item\.pendingConflict\) \|\| sessionExpired\}/);
  assert.match(folderImporter, /reviewAction=\{reviewAction\(\(\) => setPreviewOpen\(false\)\)\}/);
  assert.match(preview, /reviewAction = null/);
  assert.match(preview, /fx-atlas-save-row[\s\S]*fx-atlas-preview-review-action[\s\S]*reviewAction/);
  assert.match(importPageCss, /\.fx-atlas-import-preview-overlay \.fx-atlas-preview-review-action\s*\{[^}]*border-top:1px solid/s);
  assert.match(importPageCss, /\.fx-atlas-import-preview-overlay \.fx-atlas-preview-review-action>button\s*\{[^}]*width:100%!important/s);
  assert.match(folderImporter, /fx-atlas-session-reconnect/);

  assert.match(folderImporter, /!previewOpen && candidate\.type && candidate\.validation\.valid && candidate\.audioErrors\?\.length === 0 && <label className="fx-atlas-review-check">/);
  assert.ok(importPageCss.includes(".fx-atlas-folder-details .fx-atlas-review-check"));
  assert.ok(importPageCss.includes(".fx-atlas-preview-review-action .fx-atlas-review-check"));
  assert.ok(importPageCss.includes("display:inline-flex!important") && importPageCss.includes("gap:9px!important"));
});


test("Atlas Import removes the complete character test and status workflow card", () => {
  assert.doesNotMatch(importer, /CharacterTestArena|MonsterTestArena|fx-atlas-character-workflow|fx-atlas-workflow-toolbar|fx-atlas-plant-test-gate|اختبار الشخصية وحفظ حالتها/);
  assert.doesNotMatch(importPageCss, /fx-atlas-character-workflow|fx-atlas-workflow-toolbar|fx-atlas-plant-test-gate/);
  assert.ok(folderImporter.includes('id={"atlas-projectile-link-" + candidate.key}'));
  assert.ok(folderImporter.includes("<FxProjectileLibrary"));
});


test("Atlas Import retains the projectile library and trajectory editor", () => {
  assert.ok(folderImporter.includes('import FxProjectileLibrary from "./FxProjectileLibrary.jsx"'));
  assert.match(folderImporter, /<FxProjectileLibrary[\s\S]*?asset=\{selectedCharacter\}[\s\S]*?draftMode onDraftChange=/);
  assert.match(projectileLibrary, /ProjectileTrajectoryEditor/);
});


test("Atlas authoring rehydrates saved controls whenever the selected asset revision changes", () => {
  const authoring = readFileSync(new URL("../app/fx-studio/TypeSpecificAuthoring.jsx", import.meta.url), "utf8");
  assert.match(authoring, /key=\{\x60\$\{asset\.id\}:\$\{asset\.revision \|\| 1\}\x60\}/);
});

test("Atlas Import cards, dialogs, controls and workflow windows match the main Studio home palette", () => {
  assert.match(importPageCss, /--atlas-home-bg:#17140d/);
  assert.match(importPageCss, /--atlas-home-gold:#e8bd65/);
  assert.match(importPageCss, /--atlas-home-panel:#2b2418/);
  assert.match(importPageCss, /linear-gradient\(135deg,#e8bd65,#a97835\)/);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-conflict-dialog/);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-atlas-dashboard-package/);
  assert.match(importPageCss, /\.fx-atlas-import-page input:focus-visible/);
  assert.match(importPageCss, /\.fx-atlas-import-page \.fx-kit-live-preview/);
});


test("Atlas Import removes inherited green accents from every interactive surface", () => {
  const finalPalette = importPageCss.slice(importPageCss.lastIndexOf("/* Final Atlas palette audit:"));
  for (const selector of [
    ".fx-atlas-dashboard-banner",
    ".fx-atlas-appearance-controls",
    ".fx-atlas-game-size-control",
    ".fx-atlas-import-audio-loop-setting input:checked",
    ".fx-atlas-import-transport button.is-primary",
    ".fx-atlas-import-range-row button",
    ".fx-atlas-preview--import .fx-atlas-preview-heading",
    ".fx-atlas-import-animation-tabs button.is-active",
    ".fx-atlas-animation-audio-track",
    ".fx-atlas-animation-audio-waveform i",
    ".fx-atlas-import-all-ranges",
    ".fx-atlas-import-preview-overlay",
    ".fx-atlas-package-import",
    ".fx-atlas-package-result",
    ".fx-projectile-character",
    ".fx-projectile-message",
    ".fx-atlas-projectile-empty-state",
    ".fx-atlas-dashboard-package>summary:before",
    ".fx-atlas-import-page button:hover"
  ]) assert.ok(finalPalette.includes(selector), "missing final Studio palette override for " + selector);
  assert.match(finalPalette, /accent-color:#d6a653!important/);
  assert.match(finalPalette, /linear-gradient\(135deg,#e8bd65,#a97835\)!important/);
  assert.doesNotMatch(finalPalette, /#(?:16834d|176b43|24834c|64d8b4|a9d65c|719b65|294126|b8f879|138d58)\b/i);
});


test("Atlas Import legacy source rules use the Studio palette instead of green or light themes", () => {
  const legacyDashboard = importPageCss.slice(importPageCss.indexOf(".fx-atlas-import-dashboard{"), importPageCss.indexOf(".fx-atlas-dashboard-footer{"));
  assert.match(importPageCss, /\.fx-atlas-import-page\.fx-standalone\{[\s\S]*?background:radial-gradient\(ellipse at 85% 0%,#475a36,transparent 35%\),linear-gradient\(145deg,#17140d,#241b12 58%,#14130d\)!important/);
  assert.match(legacyDashboard, /background:linear-gradient\(145deg,#2b2418,#1d1b13\)!important/);
  assert.doesNotMatch(legacyDashboard, /#(?:85d72c|176e2b|359d18|8beb1e|31a918|14762c|b8f879|138a2c)\b/i);
  const legacyStandalone = importPageCss.slice(importPageCss.indexOf(".fx-atlas-import-page.fx-standalone{"), importPageCss.indexOf(".fx-atlas-import-page .fx-standalone-head{"));
  assert.doesNotMatch(legacyStandalone, /#(?:eef3f9|e7eef6|f5f7fb|17243a|356b4b|465a73)\\b/i);
});


test("Atlas folder character name input supports Arabic text direction and composition", () => {
  assert.ok(folderImporter.includes('dir="auto" lang="ar" inputMode="text"'));
  assert.match(folderImporter, /else onNameChange\(candidate\.key, event\.target\.value\)/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-identity-fields input\[type="text"\]\s*\{[^}]*direction:rtl;text-align:right;unicode-bidi:plaintext/s);
});

test("Folder Atlas passes the combat settings callback to each candidate", () => {
  assert.match(folderImporter, /onCombatSettingsChange=\{changeCombatSettings\}/);
  assert.match(folderImporter, /onChange: \(value\) => \{ if \(selectedCharacter\)[\s\S]*?else onCombatSettingsChange\(candidate\.key, value\); \}/);
  assert.match(folderImporter, /projectileEditorManaged: true/);
  assert.doesNotMatch(folderImporter, /onProjectileChange:/);
});

test("Folder Atlas identity fields let the user edit type and display name only", () => {
  assert.match(folderImporter, /<AtlasAnimationPreview key=\{[\s\S]*?identityFields=\{candidate\.validation\.valid \? <section className="fx-atlas-identity-fields"/);
  assert.match(folderImporter, /نوع الشخصية<select required value=\{selectedCharacter\?\.type \|\| candidate\.type \|\| ""\}/);
  assert.ok(folderImporter.includes('onNameChange(candidate.key, event.target.value)'));
  assert.ok(folderImporter.includes('function changeName(key, name)'));
  assert.ok(folderImporter.includes('maxLength={80} required'));
});

test("Atlas character imports show accessible success and failure notifications", () => {
  assert.match(importer, /<AtlasFolderImport/);
  assert.match(folderImporter, /fx-atlas-import-notice is-\" \+ notice\.type/);
  assert.match(folderImporter, /setNotice\(\{ type: \"success\", message: summaryMessage \}\)/);
  assert.match(folderImporter, /setNotice\(\{ type: \"error\", message: \"فشل استيراد الشخصية \"/);
  assert.match(atlasCss, /\.fx-atlas-import-notice\.is-success/);
  assert.match(atlasCss, /\.fx-atlas-import-notice\.is-error/);
});


test("Monster editor mirrors the Atlas workspace and removes the parallel single-image editor", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /import AtlasAnimationPreview from "\.\.\/\.\.\/fx-studio\/AtlasImportAnimationPreview\.jsx"/);
  assert.match(singleImage, /identityFields=\{identityFields\}/);
  assert.match(singleImage, /characterCombatSettings=\{characterCombatSettings\}/);
  assert.match(singleImage, /belowFrameLibrary=\{belowFrameLibrary\}/);
  assert.match(singleImage, /operation: "set-monster-workspace-settings"/);
  assert.match(singleImage, /operation: "set-atlas-audio-cues"/);
  assert.match(singleImage, /<UnifiedMonsterCombatEditor[\s\S]*?asset=\{asset\}[\s\S]*?assets=\{assets\}/);
  assert.match(singleImage, /<FxProjectileLibrary[\s\S]*?asset=\{asset\}[\s\S]*?disabled=\{readOnly \|\| Boolean\(busyAction\)\}/);
  assert.match(folderImporter, /<FxProjectileLibrary[\s\S]*?asset=\{selectedCharacter\}[\s\S]*?draftMode onDraftChange=/);
  assert.match(projectileLibrary, /fieldset disabled=\{disabled\|\|busy\}/);
  assert.match(projectileLibrary, /<ProjectileTrajectoryEditor[\s\S]*?disabled=\{disabled\|\|busy\}/);
  assert.match(trajectoryEditor, /disabled=false/);
  assert.match(trajectoryEditor, /pointerEvents:disabled\?"none":"auto"/);
  assert.doesNotMatch(singleImage, /SINGLE_IMAGE_MONSTER_STATES|StateMotionControls|MotionPreview|MonsterStatusEffectsEditor/);
  assert.match(preview, /characterCombatSettings &&/);
  assert.match(preview, /onSaveGameScale/);
  assert.match(preview, /const isAtlasWorkspace = previewMode === "import" \|\| previewMode === "workspace"/);
  assert.match(preview, /isAtlasWorkspace && <AtlasFrameLibrary/);
  assert.match(preview, /isAtlasWorkspace && <nav className="fx-atlas-import-animation-tabs"/);
});
test("Atlas monster gameplay settings are persisted through the unified Studio asset route", () => {
  assert.match(assetsRoute, /operation==="set-character-combat-settings"/);
  assert.match(assetsRoute, /async function setAssetCombatSettings/);
  assert.match(assetsRoute, /createStudioPlantCombatProfile\(\{\.\.\.current,\.\.\.requested,behavior,projectile\}\)/);
  assert.match(assetsRoute, /expectedRevision/);
});
test("Atlas-imported monsters expose and persist the full 1x-10x gameplay scale", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /onGameScaleChange=\{setScalePercent\}/);
  assert.match(singleImage, /settings: \{ name, scale: scalePercent \/ 100/);
  assert.match(singleImage, /operation: "set-monster-workspace-settings"/);
  assert.match(preview, /AtlasGameScaleControl value=\{gameScalePercent\}/);
  assert.match(preview, /disabled=\{workspaceDisabled\}/);
  assert.match(assetsRoute, /scale < 1 \|\| scale > 10/);
  assert.match(battleScene, /monsterSizeFactor = PhaserMath\.Clamp\(\(Number\(studioMonster\.combat\?\.sizePercent\) \|\| 100\) \/ 100, 0\.25, 10\)/);
});

test("Atlas-imported monster identity is editable through one revision-checked Studio operation", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /operation: "set-monster-workspace-settings"/);
  assert.match(assetsRoute, /async function setAssetName\(id,requested,expectedRevision\)/);
  assert.match(assetsRoute, /operation==="set-asset-name"/);
  assert.match(assetsRoute, /name\.length>80/);
});

test("Atlas folder picker exposes the same audio formats as the shared editor", () => {
  assert.match(folderImporter, /accept="\.png,\.webp,\.json,\.jpg,\.jpeg,\.gif,\.mp3,\.wav,\.ogg,\.m4a,audio\/mpeg,audio\/wav,audio\/ogg,audio\/mp4"/);
});

test("Atlas folder import selects the newly saved candidate for unified combat editing", () => {
  assert.match(folderImporter, /const matchingAssetId = candidate\.result\?\.assetId \|\| candidate\.id/);
  assert.match(folderImporter, /const defaultSelectedCharacterId = !selectionTouched/);
  assert.match(folderImporter, /const activeSelectedCharacterId = selectedCharacterId \|\| defaultSelectedCharacterId/);
  assert.match(folderImporter, /selectedCharacter\?\.id/);
});

test("Atlas import accepts the same audio formats as the saved Studio editor", () => {
  const sharedAudio = readFileSync(new URL("../app/fx-studio/AtlasAudioFileManagement.jsx", import.meta.url), "utf8");
  assert.ok(atlasClient.includes('mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4"'));
  assert.ok(atlasClient.includes('/\\.(?:mp3|wav|ogg|m4a)$/i'));
  assert.ok(audioCues.includes('mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4"'));
  assert.ok(sharedAudio.includes('accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4"'));
});

test("Atlas import and monster editor share per-file audio cue controls", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.ok(preview.includes('Array.isArray(audioFiles) && audioFiles.length > 0 && <section className="fx-atlas-audio-cue-editor"'));
  assert.ok(preview.includes('previewMode === "import"'));
  assert.ok(preview.includes("إزالة من حزمة الاستيراد"));
  assert.ok(preview.includes("getAtlasAudioStates(asset.type)"));
  assert.ok(folderImporter.includes("workspaceDisabled={disabled || workspaceBusy}"));
  assert.ok(folderImporter.includes("<AtlasAudioFileManagement"));
  assert.ok(singleImage.includes("<AtlasAudioFileManagement"));
  assert.ok(!preview.includes("replacePendingAudioFile"));
  assert.ok(!preview.includes("استبدال الملف الصوتي"));
});

test("Atlas audio state, frame, timing, and loop edits are persisted by the single-image monster editor", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /onAudioFilesChange=\{changeAudioFiles\}/);
  assert.match(singleImage, /operation: "set-atlas-audio-cues"/);
  assert.match(singleImage, /audioCues: audioFiles\.filter\(entry => entry\.assetId\)/);
  assert.match(assetsRoute, /async function setAtlasAudioCues\(id,audioCues,expectedRevision\)/);
  assert.match(assetsRoute, /operation==="set-atlas-audio-cues"/);
  assert.match(singleImage, /state: entry\.state,[\s\S]*?frameIndex: entry\.frameIndex == null \? null : Number\(entry\.frameIndex\),[\s\S]*?atMs: Number\(entry\.atMs \?\? 0\)/);
  assert.match(preview, /fx-atlas-audio-cue-editor/);
  assert.match(preview, /الحالة المرتبطة/);
  assert.match(preview, /إطار التشغيل/);
  assert.match(preview, /التوقيت الإضافي/);
  assert.match(assetsRoute, /updates\.set\(audioId,\{\.\.\.entry,assetId:audioId,state,frameIndex,atMs\}\)/);
  assert.match(assetsRoute, /ownerAudioState:cue\.state/);
  assert.match(assetsRoute, /atlasAudioCues:nextCues/);
});

test("Atlas import projectile workspace never silently selects an unrelated saved character", () => {
  assert.match(folderImporter, /const selectedCharacter = selectableCharacters\.find\(\(asset\) => asset\.id === activeSelectedCharacterId\) \|\| null;/);
  assert.match(folderImporter, /const matchingAssetId = candidate\.result\?\.assetId \|\| candidate\.id/);
  assert.match(folderImporter, /const activeSelectedCharacterId = selectedCharacterId \|\| defaultSelectedCharacterId/);
  assert.match(folderImporter, /selectedCharacter\s*\?\s*<>/);
  assert.ok(folderImporter.includes("اختر نباتاً أو وحشاً أو مزارعاً"));
});

test("Atlas import opens the unified combat editor for a matching existing character before re-import", () => {
  assert.match(folderImporter, /const matchingAssetId = candidate\.result\?\.assetId \|\| candidate\.id/);
  assert.match(folderImporter, /selectableCharacters\.some\(\(asset\) => asset\.id === matchingAssetId\)/);
  assert.match(folderImporter, /selectedCharacter\.type === "monster" && <UnifiedMonsterCombatEditor/);
});

test("re-inspecting the same Atlas folder starts a fresh draft editor session without remounting during edits", () => {
  assert.match(folderImporter, /const draftSessionCounter = useRef\(0\)/);
  assert.match(folderImporter, /const draftSessionId = \+\+draftSessionCounter\.current/);
  assert.match(folderImporter, /candidate\.draftSessionId = draftSessionId/);
  assert.match(folderImporter, /key=\{candidate\.key \+ ":" \+ candidate\.draftSessionId\}/);
});

test("Atlas re-import initializes editable settings from the existing Studio character", () => {
  assert.match(folderImporter, /const existingAsset = assets\.find\(\(asset\) => asset\.id === candidate\.id && asset\.type === candidate\.type && asset\.status !== "archived"\)/);
  assert.match(folderImporter, /candidate\.gameScalePercent = normalizeAtlasWorkspaceScalePercent\(existingCombat\.sizePercent\)/);
  assert.match(folderImporter, /\.\.\.getAtlasWorkspaceCombatSettings\(existingAsset \|\| \{ combat: existingCombat \}\)/);
  for (const field of [
    "projectileSpeed", "projectileHeight", "projectileSizePercent", "projectileCollisionRadius",
    "projectileRotation", "projectileRotationMode", "projectileRotationOffset",
    "projectileRotationSmoothing", "projectileRotationKeyframes", "projectileTrajectoryType",
    "projectileEffectColor", "projectilePathPoints", "projectileBaked", "projectileCurveX",
    "projectileCurveY", "projectileLaunchOffsetX", "projectileLaunchOffsetY",
    "projectileTargetOffsetX", "projectileTargetOffsetY"
  ]) {
    assert.ok(folderImporter.includes('"' + field + '"'), "re-import must hydrate editable " + field);
  }
  assert.match(folderImporter, /candidate\.projectileCombat = \{/);
  assert.match(folderImporter, /projectile: existingCombat\.projectile \|\| null/);
  assert.match(folderImporter, /existingProjectileFields[\s\S]*?projectile: existingCombat\.projectile/);
  assert.match(folderImporter, /candidate\.fxProfile = existingAsset\?\.fxProfile/);
  assert.match(folderImporter, /candidate\.projectileAttachment = existingAsset\?\.fxProfile\?\.profile\?\.projectileAttachment \|\| null/);
  assert.match(folderImporter, /projectileAttachment: candidate\.projectileAttachment \|\| candidate\.fxProfile\?\.profile\?\.projectileAttachment \|\| null/);
  assert.match(folderImporter, /candidate\.effects = Array\.isArray\(existingAsset\?\.effects\)/);
  assert.match(folderImporter, /candidate\.unifiedCombatProfile = existingAsset\?\.unifiedCombatProfile/);
  assert.match(folderImporter, /candidate\.projectileAssetId = existingCombat\.projectile\?\.id \|\| existingAsset\?\.fxProfile\?\.profile\?\.projectileAttachment\?\.assetId \|\| existingAsset\?\.projectile\?\.assetId \|\| ""/);
  assert.match(folderImporter, /candidate\.flipX = existingAsset\?\.flipX === true/);
});

test("Atlas import preview receives parsed Atlas combat settings just like the saved editor", () => {
  assert.match(folderImporter, /atlasCombat: candidate\.validation\.parsed\?\.atlasCombat \|\| null/);
  assert.match(folderImporter, /atlasCombat: candidate\.validation\.parsed\?\.atlasCombat \|\| null/);
  assert.match(preview, /function initialCombat\(asset\)[\s\S]*?if \(asset\.atlasCombat\)/);
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /asset=\{asset\}/);
});

test("Atlas import saves the preview facing direction into the same Studio asset field as the editor", () => {
  assert.match(preview, /onFacingDirectionChange = null/);
  assert.match(preview, /onFacingDirectionChange\?\.\(nextFlipX\)/);
  assert.match(preview, /isAtlasWorkspace && \(asset\.type === "monster" \|\| asset\.type === "plant"\)[\s\S]*?fx-atlas-facing-direction-toggle/);
  assert.match(preview, /operation: "set-facing-direction"[\s\S]*?flipX/);
  assert.match(folderImporter, /onFacingDirectionChange=/);
  assert.match(folderImporter, /candidate\.flipX === true/);
  assert.match(atlasClient, /candidate\.facingDirectionEdited === true\) form\.set\("flipX", candidate\.flipX === true \? "true" : "false"\)/);
  assert.match(assetsRoute, /flipX:form\.has\("flipX"\)\?String\(form\.get\("flipX"\)\)==="true":Boolean\(existing\?\.flipX\)/);
});

test("Atlas import and monster editor render identity fields in the shared Atlas preview heading", () => {
  assert.match(folderImporter, /<AtlasAnimationPreview key=\{[\s\S]*?identityFields=\{candidate\.validation\.valid \?/);
  assert.match(folderImporter, /<label>نوع الشخصية<select required value=\{selectedCharacter\?\.type \|\| candidate\.type \|\| ""\}/);
  assert.match(folderImporter, /<label>اسم الشخصية<input/);
  assert.match(folderImporter, /<section className="fx-atlas-identity-fields" aria-label="هوية الشخصية">/);
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /identityFields=\{identityFields\}/);
  assert.match(preview, /<h3>\{previewMode === "import" \? "استيراد شخصيات Atlas" : "محرر Atlas الموحد"\}<\/h3>\{identityFields\}/);
});

test("shared plant and monster editor renders the selected character identity inside the Atlas preview heading", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /identityFields=\{identityFields\}/);
  assert.match(singleImage, /<section className="fx-atlas-identity-fields" aria-label="هوية الشخصية">[\s\S]*?<label>نوع الشخصية[\s\S]*?<select value=\{asset.type\} disabled[\s\S]*?<label>اسم/);
  assert.match(folderImporter, /<label>نوع الشخصية<select required value=\{selectedCharacter\?\.type \|\| candidate\.type \|\| ""\}/);
  assert.match(folderImporter, /<label>اسم الشخصية<input/);
  assert.match(preview, /<h3>\{previewMode === "import" \? "استيراد شخصيات Atlas" : "محرر Atlas الموحد"\}<\/h3>\{identityFields\}/);
});

test("shared editor saves monster settings atomically and plant settings through the existing character routes", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /async function saveAllCharacterSettings\(\)/);
  assert.match(singleImage, /operation: "set-monster-workspace-settings"/);
  assert.match(singleImage, /expectedRevision: latest\.revision \|\| 1/);
  assert.match(singleImage, /settings: \{ name, scale: scalePercent \/ 100, combatSettings: mergedCombatSettings \}/);
  assert.match(singleImage, /حفظ جميع إعدادات الوحش/);
  assert.match(singleImage, /deferSave/);
});

test("monster editor uses the same projectile workspace accordion structure as Atlas import", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /<details id="atlas-projectile-link" className="fx-atlas-dashboard-accordion fx-atlas-dashboard-card" open>/);
  assert.match(singleImage, /<summary><span><small>إعدادات الهجوم<\/small><strong>ربط قذيفة بالشخصية<\/strong><\/span><\/summary>/);
  assert.match(singleImage, /fx-atlas-character-loadout fx-atlas-dashboard-card fx-atlas-dashboard-projectile/);
  assert.match(singleImage, /<FxProjectileLibrary[\s\S]*?<UnifiedMonsterCombatEditor/);
});

test("monster editor places identity in the shared Atlas heading rather than outside the workspace", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  const previewDetailsPosition = singleImage.indexOf("<details open>");
  const previewPosition = singleImage.indexOf("<AtlasAnimationPreview", previewDetailsPosition);
  assert.ok(previewDetailsPosition >= 0 && previewPosition > previewDetailsPosition);
  assert.match(singleImage.slice(previewDetailsPosition, previewPosition), /<summary>معاينة الإطارات والأنيميشن<\/summary>/);
  assert.match(singleImage, /identityFields=\{identityFields\}/);
  assert.doesNotMatch(singleImage, /return <div className="fx-atlas-monster-editor">\s*\{identityFields\}/);
});

test("monster editor has no per-section save controls", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImage, /async function saveAllCharacterSettings\(\)/);
  assert.match(singleImage, /onSave: undefined/);
  assert.match(singleImage, /onSaveGameScale=\{undefined\}/);
  assert.doesNotMatch(singleImage, /onClick=\{saveWorkspaceIdentity\}|onSave: saveWorkspaceSettings/);
});


test("Atlas monster editor manages owned audio files through the same Atlas workspace", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(assetsRoute, /async function manageAtlasAudio\(form\)/);
  assert.match(assetsRoute, /form\.has\("atlasAudioOperation"\)/);
  assert.match(assetsRoute, /ownerAssetId===id&&ownedIds\.has\(targetId\)/);
  assert.match(assetsRoute, /operation==="remove"/);
  assert.match(assetsRoute, /withFileRollback\(mutationPaths/);
  assert.match(assetsRoute, /normalizeMonsterBehavior\(behavior/);
  assert.match(singleImage, /atlasAudioOperation/);
  assert.match(singleImage, /<AtlasAudioFileManagement/);
  assert.match(singleImage, /onRemoveAudioFile=/);
  assert.match(preview, /audioManagement/);
  assert.match(preview, /حذف ملف الصوت/);
  assert.match(atlasCss, /\.fx-atlas-audio-management/);
});

test("Atlas audio frame edits preserve the selected animation frame start time", () => {
  assert.match(preview, /getAtlasAnimationFrameStartMs\(animations\?\.\[state\], frameIndex/);
  assert.match(assetsRoute, /ownerAudioState:cue\.state/);
  assert.match(assetsRoute, /events\[cue\.state\]/);
  assert.match(assetsRoute, /safeAssetPath\(existing\.path\)/);
});

test("Replacing an owned Atlas audio file preserves its cue metadata when its event state is unchanged", () => {
  assert.match(assetsRoute, /const previousCue=operation==="replace"\?\(cues\.find\(item=>item\.assetId===existing\.id\)\|\|existing\.atlasAudioCue\|\|\{\}\):\{\}/);
  assert.match(assetsRoute, /existing\.ownerAudioState===state\?\{\.\.\.previousCue,state\}/);
});


test("Atlas import refreshes the selected Studio character after projectile loadout saves", () => {
  assert.match(folderImporter, /<FxProjectileLibrary[\s\S]*?asset=\{selectedCharacter\}[\s\S]*?draftMode onDraftChange=/);
  assert.match(folderImporter, /<UnifiedMonsterCombatEditor[\s\S]*?draftMode[\s\S]*?onDraftChange=/);
  assert.match(singleImagePageForRefresh(), /<FxProjectileLibrary[\s\S]*?asset=\{asset\}[\s\S]*?draftMode onDraftChange=/);
});

function singleImagePageForRefresh() {
  return readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
}

test("saved Atlas characters keep identity editing in the import workspace and persist names with revision checks", () => {
  assert.match(folderImporter, /disabled=\{disabled \|\| Boolean\(selectedCharacter\)\}/);
  assert.match(folderImporter, /operation: "set-asset-name"/);
  assert.match(folderImporter, /expectedRevision: latest\.revision \|\| 1/);
  assert.match(folderImporter, /await onAssetSaved\?\.\(selectedCharacter\.id\)/);
  assert.match(folderImporter, /يُحفظ الاسم مع بقية إعدادات الشخصية من الزر الموحد أسفل الصفحة/);
});

test("selecting a saved Studio asset loads and saves that asset's own identity, scale, and combat values", () => {
  assert.match(folderImporter, /const workspaceName = activeWorkspaceOverrides\?\.name \?\?/);
  assert.match(folderImporter, /const workspaceScalePercent = normalizeAtlasWorkspaceScalePercent\(activeWorkspaceOverrides\?\.scalePercent/);
  assert.match(folderImporter, /const workspaceCombatSettings = activeWorkspaceOverrides\?\.combatSettings \?\? savedWorkspaceCombatSettings/);
  assert.match(folderImporter, /settings: \{ name, scale, combatSettings: settings \}/);
  assert.match(folderImporter, /const name = String\(overrides\.name/);
  assert.match(folderImporter, /gameScalePercent=\{workspaceScalePercent\}/);
  assert.match(folderImporter, /value: workspaceCombatSettings/);
});

test("Atlas import workspace and saved monster editor clamp the game scale to the same 1x-10x range", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(folderImporter, /const workspaceScalePercent = normalizeAtlasWorkspaceScalePercent\(activeWorkspaceOverrides\?\.scalePercent/);
  assert.match(singleImage, /const scalePercent = normalizeAtlasWorkspaceScalePercent\(activeWorkspaceOverrides\?\.scalePercent/);
});

test("editing projectile loadout or unified combat after review requires reviewing the Atlas candidate again", () => {
  assert.match(folderImporter, /onProjectileDraftChange=\{\(key, value\) => setCandidates\(\(current\) => current\.map\(\(item\) => item\.key === key \? \{ \.\.\.item, \.\.\.value, reviewed: false \} : item\)\)\}/);
});

test("editing a saved Atlas character never mutates the pending import draft", () => {
  assert.match(folderImporter, /onAnimationsChange=/);
  assert.match(folderImporter, /onGameScaleChange=\{\(value\) => \{ if \(selectedCharacter\) setWorkspaceOverrides[\s\S]*?else onGameScaleChange\(candidate\.key, value\); \}\}/);
  assert.match(folderImporter, /onFacingDirectionChange=/);
  assert.match(folderImporter, /if \(selectedCharacter\) setWorkspaceOverrides[\s\S]*?else onCombatSettingsChange\(candidate\.key, value\)/);
  assert.doesNotMatch(folderImporter, /onProjectileChange:/);
  assert.match(folderImporter, /onDraftChange=\{\(value\) => onProjectileDraftChange\?\.\(candidate\.key, value\)\}/);
});

test("saved Atlas candidates switch the import preview into the persisted Studio workspace", () => {
  assert.match(folderImporter, /previewMode=\{selectedCharacter \? "workspace" : "import"\}/);
  assert.match(folderImporter, /sourceWarnings=\{selectedCharacter \? \[\] : \(candidate\.validation\.parsed\.warnings \|\| \[\]\)\}/);
  assert.match(folderImporter, /asset=\{selectedCharacter \|\| candidateDraftAsset\}/);
  assert.match(folderImporter, /onSaved=\{onAssetSaved\}/);
  assert.match(folderImporter, /const activeWorkspaceOverrides = workspaceOverrides\?\.assetId === selectedCharacter\?\.id/);
  assert.match(folderImporter, /if \(nextId !== selectedCharacter\?\.id\) setWorkspaceOverrides\(null\); setSelectedCharacterId\(nextId\)/);
  assert.match(folderImporter, /audioFiles=\{selectedCharacter \? \(activeWorkspaceOverrides\?\.audioCues \|\| savedAudioFiles\)/);
  assert.match(folderImporter, /operation: "set-atlas-audio-cues"/);
  assert.match(folderImporter, /atlasAudioOperation/);
  assert.match(folderImporter, /audioManagement=\{selectedCharacter \? savedAudioManagement : draftAudioManagement\}/);
  assert.match(folderImporter, /onRemoveAudioFile=/);
  assert.match(folderImporter, /operation: "set-monster-workspace-settings"/);
  assert.match(folderImporter, /operation: "set-monster-workspace-settings"/);
  assert.match(folderImporter, /import \{ getAtlasWorkspaceCombatSettings, mergeAtlasWorkspaceCombatSettings, normalizeAtlasWorkspaceScalePercent \} from "\.\/atlasWorkspaceCombatSettings\.mjs"/);
  assert.match(folderImporter, /mergeAtlasWorkspaceCombatSettings\(workspaceCombatSettings, latest\.combat \|\| \{\}\)/);
  assert.match(folderImporter, /onSaveGameScale=\{undefined\}/);
});

test("saved plant and monster editor exposes one save-all action for identity, combat, and scale", () => {
  const singleImagePage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(singleImagePage, /onSave: undefined/);
  assert.match(singleImagePage, /onSaveGameScale=\{undefined\}/);
  assert.match(singleImagePage, /حفظ جميع إعدادات الوحش/);
  assert.match(singleImagePage, /operation: "set-monster-workspace-settings"/);
  assert.match(singleImagePage, /settings: \{ name, scale: scalePercent \/ 100, combatSettings: mergedCombatSettings \}/);
});

test("saved Atlas workspace persists the edited selected-character name, not the import draft name", () => {
  assert.match(folderImporter, /const name = String\(overrides\.name[\s\S]*?expectedRevision: latest\.revision \|\| 1/);
  assert.doesNotMatch(folderImporter, /operation: "set-asset-name",[\\s\\S]{0,180}name: candidate\\.name\\.trim\\(\\)/);
});

test("saved Atlas workspace displays the selected asset type rather than the import draft type", () => {
  assert.match(folderImporter, /value=\{selectedCharacter\?\.type \|\| candidate\.type \|\| ""\}/);
});

test("saving saved Atlas combat and scale does not implicitly save the pending identity edit", () => {
  assert.match(folderImporter, /settings: \{ name, scale, combatSettings: settings \}/);
  assert.match(folderImporter, /operation: "set-asset-name"/);
});

test("saved Atlas character selection is stable after manual selection", () => {
  assert.match(folderImporter, /const \[selectionTouched, setSelectionTouched\] = useState\(false\)/);
  assert.match(folderImporter, /const matchingAssetId = candidate\.result\?\.assetId \|\| candidate\.id/);
  assert.match(folderImporter, /const activeSelectedCharacterId = selectedCharacterId \|\| defaultSelectedCharacterId/);
  assert.match(folderImporter, /const nextId = event\.target\.value; setSelectionTouched\(true\); if \(nextId !== selectedCharacter\?\.id\) setWorkspaceOverrides\(null\); setSelectedCharacterId\(nextId\)/);
  assert.match(folderImporter, /useMemo\(\(\) => assets\.filter/);
});


test("Atlas import and saved monster editor use the same shared saved-audio file controls", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  const sharedAudio = readFileSync(new URL("../app/fx-studio/AtlasAudioFileManagement.jsx", import.meta.url), "utf8");
  assert.match(folderImporter, /import AtlasAudioFileManagement/);
  assert.match(singleImage, /import AtlasAudioFileManagement/);
  assert.match(folderImporter, /<AtlasAudioFileManagement[\s\S]*?onManage=\{manageSavedAudio\}/);
  assert.match(singleImage, /<AtlasAudioFileManagement[\s\S]*?onManage=\{manageAudioFile\}/);
  assert.match(sharedAudio, /getAtlasAudioStates\(assetType\)/);
  assert.ok(sharedAudio.includes('selectedId ? "replace" : "add"'));
  assert.match(sharedAudio, /entry\.name \|\| entry\.filename \|\| entry\.assetId/);
  assert.match(sharedAudio, /disabled=\{disabled \|\| busy\}/);
});

test("Atlas import and saved monster editor use the same add and replace audio controls", () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  const sharedAudio = readFileSync(new URL("../app/fx-studio/AtlasAudioFileManagement.jsx", import.meta.url), "utf8");
  assert.ok(folderImporter.includes("<AtlasAudioFileManagement"));
  assert.ok(folderImporter.includes("draftMode"));
  assert.ok(folderImporter.includes("onDraftFilesChange="));
  assert.ok(folderImporter.includes("onManage={manageSavedAudio}"));
  assert.ok(singleImage.includes("<AtlasAudioFileManagement"));
  assert.ok(singleImage.includes("onManage={manageAudioFile}"));
  assert.ok(sharedAudio.includes("getAtlasAudioStates(assetType)"));
  assert.ok(sharedAudio.includes("onDraftFilesChange?.(next)"));
  assert.ok(sharedAudio.includes('selectedId ? "replace" : "add"'));
  assert.ok(!preview.includes("fx-atlas-add-audio-button"));
  assert.ok(!preview.includes("addAudioFiles"));
});


test("Atlas reimport drafts preserve legacy monster combat inputs used by the saved editor migration", () => {
  const unifiedProfile = readFileSync(new URL("../game/studio/unifiedMonsterCombatProfile.mjs", import.meta.url), "utf8");
  assert.match(folderImporter, /candidate\.savedCombat = existingCombat/);
  assert.match(folderImporter, /existingAsset\?\.atlasUserEdits\?\.atlasCombat\?\.userEdited === true && existingAsset\.atlasCombat && candidate\.validation\.valid/);
  assert.match(folderImporter, /parsed: \{ \.\.\.candidate\.validation\.parsed, atlasCombat: existingAsset\.atlasCombat \}/);
  assert.match(folderImporter, /\.\.\.\(candidate\.savedCombat \|\| \{\}\),[\s\S]*?\.\.\.\(candidate\.combatSettings \|\| \{\}\)/);
  assert.match(folderImporter, /candidate\.monsterBehavior = existingAsset\?\.monsterBehavior \|\| null/);
  assert.match(folderImporter, /candidate\.projectileTextureKey = existingAsset\?\.projectileTextureKey \|\| null/);
  assert.match(folderImporter, /candidate\.fxLoadoutProjectileTextureKey = existingAsset\?\.fxLoadoutProjectileTextureKey \|\| null/);
  assert.match(folderImporter, /candidate\.projectile = existingAsset\?\.projectile \|\| null/);
  assert.match(folderImporter, /candidate\.projectileImpactAnchor = existingAsset\?\.projectileImpactAnchor \|\| null/);
  assert.match(folderImporter, /projectile: candidate\.projectile \|\| null/);
  assert.match(folderImporter, /projectileImpactAnchor: candidate\.projectileImpactAnchor \|\| null/);
  assert.match(folderImporter, /candidate\.monsterProductionProfile = existingAsset\?\.monsterProductionProfile \|\| null/);
  assert.match(folderImporter, /monsterProductionProfile: candidate\.monsterProductionProfile \|\| candidate\.validation\.parsed\?\.monsterProductionProfile \|\| null/);
  assert.match(folderImporter, /monsterBehavior: candidate\.monsterBehavior \|\| candidate\.validation\.parsed\?\.monsterBehavior \|\| null/);
  assert.match(folderImporter, /atlasAudio: candidate\.atlasAudio \|\| candidate\.validation\.parsed\?\.atlasAudio \|\| \[\]/);
  assert.match(folderImporter, /behavior: candidate\.behavior \|\| candidate\.combatSettings\?\.behavior \|\| candidate\.validation\.parsed\?\.combat\?\.mode \|\| null/);
  assert.match(folderImporter, /atlasFormat: candidate\.validation\.parsed\?\.format \|\| null/);
  assert.match(folderImporter, /atlasAudio: candidate\.atlasAudio \|\| candidate\.validation\.parsed\?\.atlasAudio \|\| \[\]/);
  assert.match(folderImporter, /asset=\{selectedCharacter \|\| candidateDraftAsset\}/);
  assert.match(folderImporter, /const candidateDraftAsset = \{[\s\S]*?width: candidate\.validation\.actualDimensions\?\.width[\s\S]*?frameCount: candidate\.validation\.frameCount[\s\S]*?fxProfile: candidate\.fxProfile[\s\S]*?effects: candidate\.effects/);
  assert.match(folderImporter, /monsterProductionProfile: candidate\.monsterProductionProfile \|\| candidate\.validation\.parsed\?\.monsterProductionProfile \|\| null/);
  assert.match(folderImporter, /projectileTextureKey: candidate\.projectileTextureKey \|\| null/);
  assert.match(folderImporter, /fxLoadoutProjectileTextureKey: candidate\.fxLoadoutProjectileTextureKey \|\| null/);
  assert.match(unifiedProfile, /asset\.monsterBehavior\?\.attacks/);
  assert.match(unifiedProfile, /asset\.projectileTextureKey \|\| asset\.fxLoadoutProjectileTextureKey/);
});

test("Atlas import workspace and saved monster editor hydrate combat and scale from one shared contract", async () => {
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  const workspaceSettings = readFileSync(new URL("../app/fx-studio/atlasWorkspaceCombatSettings.mjs", import.meta.url), "utf8");
  const { getAtlasWorkspaceCombatSettings, normalizeAtlasWorkspaceScalePercent } = await import("../app/fx-studio/atlasWorkspaceCombatSettings.mjs");
  assert.deepEqual(getAtlasWorkspaceCombatSettings({ combat: { mode: "projectile", hp: 240, damage: 42, range: 640 } }), {
    behavior: "projectile", hp: 240, energyCost: 60, damage: 42, cooldownMs: 1800,
    attackCount: 1, attackCooldownsMs: [1800],
    range: 640, rangeStage: 8, rangeStageUserEdited: false, energyAmount: 15, energyIntervalMs: 12000, statusEffectId: ""
  });
  assert.equal(normalizeAtlasWorkspaceScalePercent(45), 100);
  assert.equal(normalizeAtlasWorkspaceScalePercent(550), 550);
  assert.equal(normalizeAtlasWorkspaceScalePercent(1500), 1000);
  assert.match(folderImporter, /getAtlasWorkspaceCombatSettings\(selectedCharacter\)/);
  assert.match(folderImporter, /candidate\.combatSettings = \{[\s\S]*?\.\.\.getAtlasWorkspaceCombatSettings\(existingAsset \|\| \{ combat: existingCombat \}\)/);
  assert.match(folderImporter, /candidate\.gameScalePercent = normalizeAtlasWorkspaceScalePercent\(existingCombat\.sizePercent\)/);
  assert.match(singleImage, /getAtlasWorkspaceCombatSettings\(asset\)/);
  assert.match(folderImporter, /normalizeAtlasWorkspaceScalePercent\(activeWorkspaceOverrides\?\.scalePercent/);
  assert.match(singleImage, /normalizeAtlasWorkspaceScalePercent\(activeWorkspaceOverrides\?\.scalePercent \?\? asset\.combat\?\.sizePercent\)/);
  for (const field of ["behavior", "hp", "energyCost", "damage", "cooldownMs", "range", "energyAmount", "energyIntervalMs", "statusEffectId"]) {
    assert.ok(workspaceSettings.includes(field + ":"), "shared Atlas combat hydration is missing " + field);
  }
  assert.match(workspaceSettings, /return Math\.max\(100, Math\.min\(1000/);
});

test("monster empty-square attack range is explicit and shared by Atlas import and saved editor", () => {
  const unified = readFileSync(new URL("../app/fx-studio/UnifiedMonsterCombatEditor.jsx", import.meta.url), "utf8");
  const rangeControl = readFileSync(new URL("../app/fx-studio/AttackRangeCellsControl.jsx", import.meta.url), "utf8");
  const folderImporter = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
  const singleImage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
  assert.match(unified, /AttackRangeCellsControl label="عدد المربعات الفارغة بين الوحش والنبتة"/);
  assert.match(rangeControl, /role="group" aria-label=\{label\}/);
  assert.match(rangeControl, /<span>\{label\}<\/span>/);
  assert.match(unified, /rangeStage, range:/);
  assert.match(folderImporter, /<UnifiedMonsterCombatEditor[\s\S]*?draftMode[\s\S]*?onDraftChange=/);
  assert.match(singleImage, /<UnifiedMonsterCombatEditor[\s\S]*?asset=\{asset\}/);
});

test("Atlas import and saved monster Apply buttons align with start/end fields on mobile", () => {
  assert.match(atlasCss, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(58px,auto\)!important/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-fields \.fx-atlas-import-range-apply\{[\s\S]*grid-column:auto!important;[\s\S]*height:40px!important/);
  assert.match(atlasCss, /\.fx-atlas-unified-range-row\{[\s\S]*grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(0,1fr\) minmax\(76px,auto\)!important/);
  assert.match(atlasCss, /\.fx-atlas-unified-range-row>\.fx-atlas-unified-range-apply\{[\s\S]*grid-column:auto!important/);
});


test("saved Atlas movement ranges keep their Apply action fully visible on narrow screens", () => {
  const savedPreview = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
  assert.match(savedPreview, /className="fx-atlas-unified-range-apply">تطبيق النطاق/);
  assert.match(atlasCss, /\.fx-atlas-unified-range-row\{[^}]*height:auto!important;[^}]*overflow:visible/);
  assert.match(atlasCss, /\.fx-atlas-unified-range-row>\.fx-atlas-unified-range-apply\{[\s\S]*?grid-column:auto!important;[\s\S]*?height:40px!important/);
  assert.match(atlasCss, /background:linear-gradient\(180deg,#3b3930,#292820\)/);
  assert.match(atlasCss, /accent-color:#d9aa50/);
});


test("mobile Atlas import range cards grow naturally and do not clip the Apply button", () => {
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-all-ranges\{[\s\S]*?max-height:none!important;[\s\S]*?overflow:visible!important/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-row\{[\s\S]*?height:auto!important;[\s\S]*?overflow:visible!important/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-fields\{[\s\S]*?grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(58px,auto\)!important/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-fields \.fx-atlas-import-range-apply\{[\s\S]*?min-height:40px!important;[\s\S]*?height:40px!important/);
});


test("Atlas import and monster editor keep Apply beside both range fields on narrow screens", () => {
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-import-range-fields>button\.fx-atlas-import-range-apply\{[\s\S]*?grid-column:3!important;grid-row:1!important/);
  assert.match(atlasCss, /\.fx-atlas-unified-range-row>button:last-child\.fx-atlas-unified-range-apply\{[\s\S]*?grid-column:3!important;grid-row:2!important/);
  assert.match(atlasCss, /@media\(max-width:760px\)[\s\S]*?grid-column:3!important;grid-row:1!important[\s\S]*?grid-column:3!important;grid-row:2!important/);
});


test("saved monster editor groups start, end and Apply in one dedicated controls row", () => {
  const savedPreview = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
  assert.match(savedPreview, /className="fx-atlas-unified-range-controls"[\s\S]*?البداية[\s\S]*?النهاية[\s\S]*?className="fx-atlas-unified-range-apply"/);
  assert.match(atlasCss, /\.fx-atlas-unified-range-controls\{[\s\S]*?grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(76px,auto\)!important/);
  assert.match(atlasCss, /\.fx-atlas-unified-range-controls>\.fx-atlas-unified-range-apply\{[\s\S]*?grid-column:3!important;[\s\S]*?grid-row:1!important/);
  assert.match(atlasCss, /@media\(max-width:640px\)[\s\S]*?\.fx-atlas-unified-range-controls\{[\s\S]*?minmax\(58px,auto\)!important/);
});
test("selected empty-cell attack range is visually distinct in the shared Atlas and monster editor control", () => {
  const rangeControl = readFileSync(new URL("../app/fx-studio/AttackRangeCellsControl.jsx", import.meta.url), "utf8");
  assert.match(rangeControl, /className=\{selected \? "is-selected" : ""\}/);
  assert.match(atlasCss, /button\.is-selected\{border:2px solid #f6c75b;background:linear-gradient/);
  assert.match(atlasCss, /button\.is-selected strong,\.fx-attack-range-cells button\.is-selected small/);
  assert.match(atlasCss, /button:focus-visible\{outline:3px solid #fff/);
});

test("Atlas import and saved monster editor keep start, end and Apply controls on one row on small screens",()=>{
 const finalRangeControls=atlasCss.slice(atlasCss.lastIndexOf("/* Keep animation start/end and Apply controls on one row at every viewport. */"));
 const importRangeRule=finalRangeControls;
 const savedRangeRule=finalRangeControls;
 assert.match(importRangeRule,/display:grid!important/);
 assert.match(importRangeRule,/grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(82px,auto\)!important/);
 assert.match(importRangeRule,/\.fx-atlas-animation-range>label:nth-of-type\(1\)[\s\S]*grid-column:1!important;grid-row:2!important/);
 assert.match(importRangeRule,/\.fx-atlas-animation-range>label:nth-of-type\(2\)[\s\S]*grid-column:2!important;grid-row:2!important/);
 assert.match(importRangeRule,/\.fx-atlas-animation-range>button[\s\S]*grid-column:3!important;grid-row:2!important/);
 assert.match(importRangeRule,/@media\(max-width:640px\)[\s\S]*minmax\(58px,auto\)!important/);
 assert.match(savedRangeRule,/grid-template-columns:minmax\(64px,\.72fr\) minmax\(0,1fr\) minmax\(0,1fr\) minmax\(76px,auto\)!important/);
 assert.match(savedRangeRule,/grid-column:4!important;grid-row:1!important/);
 assert.match(savedRangeRule,/@media\(max-width:640px\)[\s\S]*minmax\(58px,auto\)!important/);
});


test("plant projectile range defaults to the full eight-column lane across Atlas, persistence, and battle runtime", () => {
  const atlasSettings = readFileSync(new URL("../app/fx-studio/AtlasCombatSettings.jsx", import.meta.url), "utf8");
  const workspaceSettings = readFileSync(new URL("../app/fx-studio/atlasWorkspaceCombatSettings.mjs", import.meta.url), "utf8");
  const formData = readFileSync(new URL("../app/fx-studio/assetFormData.js", import.meta.url), "utf8");
  const plantProfiles = readFileSync(new URL("../game/studio/plantProfiles.mjs", import.meta.url), "utf8");
  assert.match(atlasSettings, /rangeStage: 8/);
  assert.match(atlasSettings, /settings\.rangeStage \?\? 8/);
  assert.match(workspaceSettings, /rangeStage: resolvePlantProjectileRangeStage\(combat\)/);
  assert.match(formData, /combat\.rangeStage \?\? 8/);
  assert.match(assetsRoute, /previous\?\.rangeStage\?\?8/);
  assert.match(plantProfiles, /rangeStage = 8/);
  assert.match(battleScene, /resolvePlantProjectileRangeStage\(studioProfile, COLUMNS\)/);
});


test("legacy default plant projectile range migrates to full lane without overriding an explicit Atlas range", () => {
  const atlasSettings = readFileSync(new URL("../app/fx-studio/AtlasCombatSettings.jsx", import.meta.url), "utf8");
  const workspaceSettings = readFileSync(new URL("../app/fx-studio/atlasWorkspaceCombatSettings.mjs", import.meta.url), "utf8");
  const range = readFileSync(new URL("../game/studio/attackRangeCells.mjs", import.meta.url), "utf8");
  const profile = readFileSync(new URL("../game/studio/plantProfiles.mjs", import.meta.url), "utf8");
  const formData = readFileSync(new URL("../app/fx-studio/assetFormData.js", import.meta.url), "utf8");
  assert.match(range, /mode === "projectile" && stage === 4 && combat\?\.rangeStageUserEdited !== true/);
  assert.match(profile, /rangeStageUserEdited = false/);
  assert.match(profile, /rangeStageUserEdited: rangeStageUserEdited === true/);
  assert.match(formData, /rangeStageUserEdited: String\(combat\.rangeStageUserEdited === true\)/);
  assert.match(workspaceSettings, /rangeStage: resolvePlantProjectileRangeStage\(combat\)/);
  assert.match(workspaceSettings, /rangeStageUserEdited: combat\.rangeStageUserEdited === true/);
  assert.match(battleScene, /resolvePlantProjectileRangeStage\(studioProfile, COLUMNS\)/);
  assert.match(atlasSettings, /key === "rangeStage" \? \{ rangeStageUserEdited: true \}/);
});


test("saved monster editor movement cards visually match Import Atlas range cards", () => {
  const styles = readFileSync(new URL("../app/fx-studio/fx-studio-additions.css", import.meta.url), "utf8");
  const parity = styles.slice(styles.lastIndexOf("/* Saved monster editor: mirror the Import Atlas movement-range card geometry and skin. */"));
  assert.match(parity, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
  assert.match(parity, /padding:14px!important/);
  assert.match(parity, /border-radius:12px!important/);
  assert.match(parity, /background:#fff!important/);
  assert.match(parity, /grid-template-columns:minmax\(64px,\.72fr\) minmax\(0,1fr\) minmax\(0,1fr\) minmax\(64px,auto\)!important/);
  assert.match(parity, /height:40px!important/);
  assert.match(parity, /background:#16834d!important/);
  assert.match(parity, /@media\(max-width:760px\)[\s\S]*grid-template-columns:minmax\(0,1fr\)!important/);
});


test("Atlas POST accepts farmer imports and routes them to the shared Atlas save validation", () => {
  assert.match(assetsRoute, /\(isAtlasImport&&!\["plant","monster","farmer"\]\.includes\(type\)\)/);
  assert.match(assetsRoute, /const supportedGrid=parsed\.format==="sprite-sheet-json"/);
  assert.match(assetsRoute, /const supportedTrimmed=parsed\.format==="custom-trimmed-atlas-json"/);
  assert.match(assetsRoute, /if\(!supportedGrid&&!supportedTrimmed\)/);
  assert.match(assetsRoute, /saveAtlasImport\(form,old,registrySha,identity\.id,type,null\)/);
});
