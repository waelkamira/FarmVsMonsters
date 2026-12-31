import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const manager = read("../app/studio/StageRosterManager.jsx");
const page = read("../app/studio/stages/page.jsx");
const styles = read("../app/studio/stage-roster.css");
const campaign = read("../app/studio/StageCampaignManager.jsx");
const campaignStyles = read("../app/studio/stage-campaign.css");
const visual = read("../scripts/test-stage-campaign-visual.mjs");
const workflow = read("../../.github/workflows/web-validation.yml");
const navigation = read("../app/studio/StudioNavigation.jsx");

test("unified stage editor reuses the existing stage roster manager and persistence workflow", () => {
  assert.match(page, /StageCampaignManager/);
  assert.match(campaign, /StageRosterManager key=\{selectedStageId\} kind="both" initialStage=\{selectedStageId\} embedded initialAssets=\{assets\}/);
  assert.match(campaign, /selectedRecipe\.monster\.wave/);
  assert.match(campaign, /selectedRecipe\.plant\.visible&&selectedRecipe\.plant\.unlocked&&selectedRecipe\.plant\.enabled/);
  assert.match(campaign, /selectedRecipe\.description/);
  assert.match(campaign, /sc-preview-button/);
  assert.match(campaign, /sc-battle-test-button/);
  assert.match(campaign, /ref=\{stageTestRef\}/);
  assert.match(campaign, /stageTestRef\.current\?\.testStage\(\)/);
  assert.match(manager, /useImperativeHandle\(ref,\(\)=>\(\{testStage/);
  assert.match(campaignStyles, /grid-auto-rows:62px/);
  assert.match(manager, /kind==="both"\?"plant":kind/);
  assert.match(manager, /currentKind=kind==="both"\?activeKind:kind/);
  assert.match(manager, /requestStageEncounterSave\(configToSave,sha\)/);
  assert.match(manager, /addStagePlantOnce\(currentPlants,newEntry\)/);
  assert.match(manager, /function remove\(index\)/);
  assert.match(manager, /function duplicate\(index\)/);
  assert.match(manager, /setActiveKind\("plant"\)/);
  assert.match(manager, /setActiveKind\("monster"\)/);
});

test("unified stage editor keeps plant and monster assignments in the same stage configuration", () => {
  assert.match(manager, /stageSettings\[isMonster\?"monsters":"plants"\]/);
  assert.match(manager, /\[isMonster\?"monsters":"plants"\]:next/);
  assert.match(manager, /plantsConfigured:true/);
  assert.match(manager, /monstersConfigured/);
  assert.match(manager, /farmerId/);
  assert.match(manager, /stage-roster-kind-tabs/);
});

test("unified stage editor exposes the existing test, review, and draft-save lifecycle", () => {
  assert.match(manager, /function testStage\(\)/);
  assert.match(manager, /function save\(\)/);
  assert.match(manager, /studio\/stages\/review\?stage=/);
  assert.match(read("../game/studio/stagePlaytestWindow.mjs"), /stage\/1\/select\?stage=/);
  assert.match(manager, /stage-roster-note/);
});

test("Stage 1 campaign preview uses the farm-green, wood, and gold visual system", () => {
  assert.match(styles, /linear-gradient\(145deg,#17140d,#241b12 58%,#14130d\)/);
  assert.match(campaignStyles, /--sc-forest:#173d2b/);
  assert.match(campaignStyles, /--sc-gold:#e9c16e/);
  assert.match(campaignStyles, /stage-one-empty-preview\.svg/);
  assert.match(campaignStyles, /\.sc-published-mark\.is-published[^}]*#16834d/);
});

test("unified stage editor tabs remain keyboard-focus visible and responsive", () => {
  assert.match(styles, /\.stage-roster-kind-tabs/);
  assert.match(styles, /:focus-visible/);
  assert.match(campaignStyles, /\.sc-stage-list/);
  assert.match(campaignStyles, /@media\(max-width:620px\)/);
});

test("switching editor sections keeps the same loaded draft and never reloads over unsaved edits", () => {
  const loadCallback = manager.slice(manager.indexOf("const load="), manager.indexOf("function markPending()"));
  assert.match(manager, /activeKindRef\.current=currentKind/);
  assert.match(loadCallback, /\},\[kind,initialAssets\]\);/);
  assert.doesNotMatch(loadCallback, /\},\[currentKind\]\);/);
});

test("unified stage playtest requires an enabled monster group even while the plants tab is active", () => {
  assert.match(manager, /\(isMonster\|\|kind==="both"\)&&!\(stageSettings\.monsters\|\|\[\]\)\.some\(entry=>entry\.enabled!==false\)/);
});

test("Studio primary navigation points to the unified stage editor", () => {
  assert.match(navigation, /href: "\/studio\/stages", label: "محرر المراحل"/);
  assert.match(navigation, /href: "\/studio\/stages\/plants"/);
  assert.match(navigation, /href: "\/studio\/stages\/monsters"/);
});


test("stage editor lists 24 stages and selects Stage 1 by default with publication checks", () => {
  assert.match(campaign, /const STAGE_COUNT=24/);
  assert.match(campaign, /Array\.from\(\{length:STAGE_COUNT\}/);
  assert.match(campaign, /const \[openStage,setOpenStage\]=useState\(null\)/);
  assert.match(campaign, /className="sc-stage-list"/);
  assert.match(campaign, /aria-expanded=\{isOpen\}/);
  assert.match(campaign, /publishedStages\[String\(stageId\)\]\?\.published===true/);
  assert.match(campaign, /publishedStages\[String\(stageId-1\)\]\?\.published===true/);
  assert.match(campaign, /sc-published-mark/);
});

test("Stage 1 visual mockup omits character artwork but keeps the real roster editor available", () => {
  assert.match(campaign, /sc-roster-placeholder-grid/);
  assert.match(campaign, /selectedPlants\.length/);
  assert.match(campaign, /selectedMonsters\.length/);
  assert.match(campaign, /selectedFarmer=findStageRosterAsset\(assets,"farmer",selectedStage\?\.farmerId\)/);
  assert.match(campaign, /RosterPreview entries=\{selectedPlants\}/);
  assert.match(campaign, /RosterPreview entries=\{selectedMonsters\}/);
  assert.match(campaign, /className="sc-editor-details"/);
  assert.match(campaign, /onToggle=\{event=>setEditorExpanded\(event\.currentTarget\.open\)\}/);
  assert.match(campaign, /<details className="sc-editor-details"[\s\S]*?<StageRosterManager key=\{selectedStageId\}/);
  assert.doesNotMatch(campaign, /\{editorExpanded&&<StageRosterManager/);
  assert.match(campaign, /StageRosterManager key=\{selectedStageId\} kind="both" initialStage=\{selectedStageId\} embedded initialAssets=\{assets\}/);
});

test("stage publish UI requires saved edits and a previous published stage, then uses the central release workflow", () => {
  assert.match(campaign, /isDirty\(stageId\)/);
  assert.match(campaign, /stageHasRequiredRoster\(stage\)/);
  assert.match(campaign, /selectedUsablePlantLimit/);
  assert.match(campaign, /selectedPlantLimit>0&&selectedUsablePlantLimit===0/);
  assert.match(campaign, /Assigned plant placement limit/);
  assert.match(campaign, /Usable plant placement capacity/);
  assert.match(campaign, /t\("Assigned plant placement limit"\).*t\("Usable plant placement capacity"\)/);
  const stageReview = read("../app/studio/stages/review/StageReleaseReviewClient.jsx");
  assert.match(stageReview, /inherited===undefined\|\|inherited===null\?`افتراضي \(1×\)`:`موروث من وصفة المرحلة/);
  assert.match(campaign, /t\("You must publish the previous stage before this one\."\)/);
  assert.match(campaign, /api\/studio\/stage-release/);
  assert.match(campaign, /router\.push\("\/studio\/release\?stagePublish=1&stage="/);
  assert.match(campaign, /sessionStorage\.setItem\("fvm:stage-publish-request"/);
  assert.doesNotMatch(campaign, /api\/studio\/source-sync|api\/studio\/release-center|loadBattleHudDraft|clearBattleHudDraft/);
  const releaseClient = read("../app/studio/release/ReleaseCenterClient.jsx");
  assert.match(releaseClient, /stagePublish/);
  assert.match(releaseClient, /loadBattleHudDraft/);
  assert.match(releaseClient, /clearBattleHudDraft/);
  assert.match(releaseClient, /options\.stageId\?"تم إرسال المرحلة "/);
});

test("embedded roster editor is locked to the accordion stage and reports unsaved changes", () => {
  assert.match(manager, /initialStage=1,embedded=false,readOnly=false,onDirtyChange,onDraftSaved/);
  assert.match(manager, /useState\(initialStage\)/);
  assert.match(manager, /onDirtyChange\?\.\(true\)/);
  assert.match(manager, /onDirtyChange\?\.\(false\)/);
  assert.match(manager, /kind!=="both"&&<label>رقم المرحلة/);
});


test("Playwright verifies the 24-stage editor at desktop and mobile sizes and uploads screenshots in CI", () => {
  assert.match(workflow, /node scripts\/test-stage-campaign-visual\.mjs/);
  assert.match(workflow, /stage-campaign-visual-regression/);
  assert.match(visual, /width: 1440/);
  assert.match(visual, /width: 390/);
  assert.match(visual, /exactly 24 stage rows must render/);
  assert.match(visual, /stage-roster-farmer-library/);
  assert.match(visual, /farmerCard\.background/);
  assert.match(visual, /farmer library must retain the dark Studio editor surface/);
  const libraryVisual = read("../scripts/test-studio-asset-libraries-visual.mjs");
  assert.match(libraryVisual, /studio-library-tabs/);
  assert.match(libraryVisual, /farmerTestButton\.isEnabled\(\)/);
  assert.match(workflow, /node scripts\/test-studio-asset-libraries-visual\.mjs/);
  assert.match(workflow, /studio-character-libraries-visual-regression/);
  assert.match(visual, /Stage 1 remains selected after the user opens it/);
  assert.match(visual, /stage 3 cannot publish/);
  assert.match(visual, /overflowDiagnostics\.scrollWidth <= overflowDiagnostics\.innerWidth \+ 1/);
});


test("campaign stage editor and farmer assignment use the shared locale dictionary", () => {
  const localeProvider = read("../app/LocaleProvider.jsx");
  assert.match(campaign, /useLocale\(\)/);
  assert.match(campaign, /dir=\{locale==="ar"\?"rtl":"ltr"\}/);
  assert.match(localeProvider, /"Stage Management": "إدارة المراحل"/);
  assert.match(localeProvider, /"Publish stage": "نشر المرحلة"/);
  assert.match(localeProvider, /"A Studio release is currently running/);
  assert.match(manager, /stage-roster-farmer-library/);
  assert.match(manager, /اختر مزارعاً واحداً لهذه المرحلة قبل نشرها/);
  assert.match(localeProvider, /"Choose a farmer for this stage": "اختر مزارعاً للمرحلة"/);
});


test("farm-wood stage reference keeps generated battlefield art and compact mobile navigation", () => {
  const referenceStyles = read("../app/studio/stage-campaign-reference.css");
  assert.match(referenceStyles, /stage-one-empty-farm\.webp/);
  assert.ok(referenceStyles.includes(".stage-campaign .sc-main-nav{"));
  assert.match(referenceStyles, /flex:1 1 0/);
  assert.match(referenceStyles, /overflow:hidden/);
});
