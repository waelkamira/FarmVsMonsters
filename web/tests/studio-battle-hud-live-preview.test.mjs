import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INITIAL_ENERGY } from "../game/rules/phaseOneRules.mjs";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const battle = read("../game/scenes/BattleScene.js");
const buttons = read("../game/scenes/BattleHudButtons.js");
const pauseScene = read("../game/scenes/PauseScene.js");
const editor = read("../app/studio/battle-hud/BattleHudEditor.jsx");
const editorCss = read("../app/studio/battle-hud/battle-hud-editor.css");
const game = read("../app/game/page.js");
const phaser = read("../game/PhaserGame.jsx");
const stageConfig = JSON.parse(read("../game/data/stageEncounterConfig.json"));
const livePreviewScript = read("../scripts/test-battle-hud-live-preview.mjs");
const plantRegistry = JSON.parse(read("../game/data/studioAssetRegistry.json"));
test("Phaser startup timeout distinguishes preload from a stalled BattleScene create", () => {
  assert.match(phaser, /farm-battle-scene-start/);
  assert.match(phaser, /farm-battle-scene-load-progress/);
  assert.match(phaser, /farm-battle-scene-load-error/);
  assert.match(phaser, /preload or asset loading/);
  assert.match(phaser, /failed assets:/);
  assert.match(phaser, /create-timeout/);
  assert.match(battle, /__farmBattleSceneCreatePhase = "initialize-stage"/);
  assert.match(battle, /__farmBattleSceneCreatePhase = "register-plant-assets"/);
  assert.match(battle, /__farmBattleSceneCreatePhase = "register-monster-assets"/);
  assert.match(battle, /__farmBattleSceneCreatePhase = "create-battlefield-and-hud"/);
});
test("Battle HUD editor previews the real battle scene before saving the local draft", () => {
  assert.match(editor, /معاينة بدون علامات التحرير/);
  assert.doesNotMatch(editor, /const sync=async\(\)=>/);
  assert.match(editor, /const save=async\(\)=>/);
  assert.match(editor, /تم حفظ المسودة محلياً فقط/);
  assert.match(editor, /studioHudPreview=1/);
  assert.match(editor, /saveBattleHudDraft\(\{version:1,layouts,changedStages,headSha,baseLayouts:savedBaseLayouts\}\)/);
  assert.match(battle, /loadBattleHudDraft/);
  assert.match(battle, /studioHudPreview/);
  assert.match(battle, /draft\?\.layouts\?\.\[stageKey\]/);
  assert.match(game, /isStagePlaytest/);
});
test("opening Settings passes the initial menu mode through Phaser scene launch data",()=>{
 assert.match(battle,/this\.scene\.launch\("PauseScene", \{ menuMode: "settings" \}\)/);
 assert.match(pauseScene,/init\(data = \{\}\)/);
 assert.match(pauseScene,/this\.initialMenuMode = data\.menuMode === "settings" \? "settings" : "pause"/);
 assert.match(pauseScene,/studioParams\.get\("studioHudPreview"\) === "1"/);
 assert.match(pauseScene,/studioParams\.get\("studioHudEditor"\) === "1"/);
 assert.match(pauseScene,/this\.menuMode = this\.initialMenuMode \|\| "pause"/);
});
test("stage background fills the game canvas and battlefield guide no longer moves that background", () => {
  assert.match(battle, /setDisplaySize\(1120, 680\)\.setPosition\(560, 340\)/);
  assert.doesNotMatch(battle, /battlefield:\s*\[scene\.farmBackground\]/);
});

test("Battle HUD preview waits for the saved background image to decode before publishing readiness bindings", () => {
  const decodeStart = battle.indexOf("await new Promise((resolve) => {", battle.indexOf("const backgroundKey"));
  const decodeEnd = battle.indexOf("image.src = objectUrl;", decodeStart);
  const backgroundLoad = battle.slice(decodeStart, decodeEnd);
  assert.match(backgroundLoad, /image\.onload/);
  assert.match(backgroundLoad, /image\.onerror/);
  assert.match(backgroundLoad, /stage-background-timeout/);
  assert.match(backgroundLoad, /applyBackground\(\)/);
  assert.ok(battle.indexOf("await new Promise((resolve) => {", battle.indexOf("const backgroundKey")) < battle.indexOf("farm-studio-battle-hud-bindings"));
});
test("the editor shows the actual Phaser stage and updates its live layout without symbolic stand-ins", () => {
  assert.match(editor, /className=\{"bh-live-battle"/);
  assert.match(editor, /studioHudPreview=1/);
  assert.match(editor, /farm-studio-battle-hud-layout/);
  assert.match(editor, /H=680/);
  assert.doesNotMatch(editor, /bh-plant-card-art|bh-farmer-preview|مساحة المعركة · حدود إرشادية فقط/);
  assert.match(battle, /studioQuery\.get\("studioHudPreview"\)/);
  assert.match(battle, /farm-studio-battle-scene-ready/);
  assert.match(battle, /studioHudBackgroundVersion/);
});

test("Phaser preview startup failures are reported to the HUD editor and can be retried", () => {
  assert.match(phaser, /farm-studio-battle-scene-error/);
  assert.match(editor, /battleFrameError/);
  assert.match(editor, /farm-studio-battle-scene-ready/);
  assert.match(editor, /إعادة تشغيل المعاينة/);
  assert.match(editor, /setTimeout/);
});
test("the real Phaser plant card contains only its sprite, live cost, cooldown and hit target",()=>{
 assert.doesNotMatch(battle,/plantName|plant-name/);
 assert.match(battle,/card\.add\(\[selectionFrame, panel, icon, cost, cooldownLabel, selectionBadge, selectionCheck\]\)/);
 assert.match(battle,/const cost = this\.add\.text\(0, 52\.5, locked \? "—" : String\(costLabel\)/);
 assert.match(battle,/panel\.on\("pointerdown"/);
});
test("the HUD editor preview is a clean static composition with every assigned stage plant card", () => {
  assert.match(battle, /this\.isStudioHudEditorPreview = studioTestParams\.get\("studioHudEditor"\) === "1"/);
  assert.match(battle, /this\.isStudioPlaytest \|\| this\.isStudioHudEditorPreview/);
  assert.match(battle, /editorStageTypes/);
  assert.match(battle, /stagePlantEntries/);
  assert.match(battle, /if \(this\.isStudioHudEditorPreview\) \{[\s\S]*?return;/);
  assert.match(battle, /document\.documentElement\.lang === "ar"/);
  assert.match(editor, /studioHudEditor=1/);
});


test("HUD editor handles bind live text values and transparent interactive hit zones",()=>{
 assert.match(battle,/const boundElements = \[\]/);
 assert.match(battle,/missingElements\.push\(\{ id: element\.id/);
 assert.match(battle,/target\.getBounds\?\.\(\)/);
 assert.match(battle,/farm-studio-battle-hud-bindings/);
 assert.match(editor,/farm-studio-battle-hud-bindings/);
 assert.match(editor,/const boundElementById=new Map\(battleFrameBindings\.map/);
 assert.match(editor,/doc\.elements\.filter\(e=>e\.visible\)/);
 assert.match(editor,/left:e\.x\*zoom,top:e\.y\*zoom,width:e\.width\*zoom,height:e\.height\*zoom/);
 assert.match(editor,/zIndex:e\.id===PLANT_CONTAINER_ID\?10000:e\.plantCardsFrame===true\?0:e\.id\.startsWith\("plant-card-"\)\?20000:10\+/);
 assert.match(editor,/bh-binding-warning/);
 assert.match(editor,/selected===e\.id&&!e\.locked&&e\.id!==PLANT_CONTAINER_ID&&<i className="bh-resize-handle"/);
 assert.match(battle,/const hit = scene\.add\.zone/);
 assert.match(editor,/رفع صورة عنصر/);
});
test("HUD bindings target plain live values without decorative counter frames",()=>{
 assert.match(battle,/this\.hudCounterFrames = \[\]/);
 assert.match(battle,/this\.hudCounterHighlights = \[\]/);
 assert.match(battle,/score: \[scene\.hudValueTexts\?\.\[0\]\]/);
 assert.match(battle,/health: \[scene\.hudValueTexts\?\.\[1\]\]/);
 assert.match(battle,/targetCount: targets\.length/);
 assert.match(battle,/targetTypes: targets\.map/);
 assert.match(battle,/energy: \[scene\.energyValueText\]/);
 assert.match(battle,/wave: \[scene\.waveProgressLabel\]/);
 assert.match(battle,/menu: \[scene\.battleMenuControl\]/);
 assert.doesNotMatch(battle,/hudCounterFrames\?\.\[0\]/);
});
test("HUD editor and runtime do not create per-element custom image placeholders",()=>{
 assert.match(editor,/uploadElementImage/);
 assert.doesNotMatch(battle,/Custom image has no uploaded artwork/);
 assert.doesNotMatch(battle,/const face = scene\.add\.rectangle\(0, 0, element\.width/);
 assert.match(battle,/const hit = scene\.add\.zone/);
});
test("Phaser ready and runtime-error messages cancel the preview startup timeout", () => {
  assert.match(editor, /farm-studio-battle-scene-ready[\s\S]*?window\.clearTimeout\(timeout\)/);
  assert.match(editor, /farm-studio-battle-scene-error[\s\S]*?window\.clearTimeout\(timeout\)/);
});

test("real plant cards keep their loaded Studio texture and plain energy cost",()=>{
 assert.match(battle,/if \(imageKey && this\.textures\.exists\(imageKey\)\)/);
 assert.match(battle,/icon = hasFrames[\s\S]*?this\.add\.image\(0, 0, imageKey\)/);
 assert.match(battle,/locked \? "—" : String\(costLabel\)/);
 assert.doesNotMatch(battle,/plantName|🍄/);
 assert.match(battle,/this\.stagePlantEntries = this\.stagePlantEntries\.filter\(\(entry\) => \{[\s\S]*?this\.textures\.exists\(studioPlant\.textureKey\)/);
});
test("uncaught iframe runtime errors and HUD layout failures are surfaced in the editor", () => {
  assert.match(phaser, /forwardRuntimeError/);
  assert.match(phaser, /window\.addEventListener\("error", handleWindowError\)/);
  assert.match(phaser, /window\.addEventListener\("unhandledrejection", handleUnhandledRejection\)/);
  assert.match(phaser, /phase: "preload-timeout"/);
  assert.match(battle, /phase: "hud-layout"/);
  assert.match(editor, /تعذر تشغيل معاينة Phaser/);
});

test("HUD preview binds real plant cards and current stage counters",()=>{
 assert.match(battle,/this\.plantCardsByType\[plant\.type\] = this\.createPlantCard/);
 assert.match(battle,/this\.energyValueText = this\.add\.text\(82, barY, String\(this\.energy\)/);
 assert.match(battle,/this\.waveText = this\.add\.text/);
 assert.match(buttons,/this\.battleMenuControl = trigger/);
 assert.match(buttons,/const hit = this\.add\.zone\(0, 0, 76, 76\)/);
});
test("plant cards retain their hit target and no longer support per-element artwork replacement",()=>{
 assert.match(battle,/card\.setData\("plantArtwork", icon\)\.setData\("plantCost", cost\)/);
 assert.match(battle,/panel\.on\("pointerdown"/);
 assert.doesNotMatch(battle,/plantName/);
 assert.match(battle,/getData\("studioArtwork"\)/);
});
test("missing HUD binding warnings include the actual Phaser resolution reason", () => {
  assert.match(editor, /item\.id\+" \("\+\(item\.reason\|\|"سبب غير محدد"\)\+"\)"/);
  assert.match(battle, /No live Phaser object matched this HUD element/);
  assert.match(battle, /The live Phaser object has no measurable bounds/);
});

test("default editor element coordinates match the text-only Phaser HUD",()=>{
 assert.match(editor,/\["energy","الطاقة","⚡",82,30,124,42\]/);
 assert.match(editor,/\["score","العملات","✦",214,30,88,42\]/);
 assert.match(editor,/\["health","صحة المزرعة","♥",310,30,88,42\]/);
 assert.match(editor,/\["stage-progress","النباتات المزروعة","🌱",406,30,88,42\]/);
 assert.match(editor,/\["defeated","الوحوش المهزومة","☠",506,30,96,42\]/);
 assert.match(editor,/\["wave","مؤشر تقدم الموجة","🏁",680,30,170,38\]/);
 assert.match(editor,/\["monster-count","عداد الموجة","👾",875,30,87,38\]/);
 assert.match(editor,/y:old\?\.y\?\?144,width:old\?\.width\?\?84,height:old\?\.height\?\?108/);
 assert.match(battle,/defeated: \[scene\.hudValueTexts\?\.\[3\]\]/);
});
test("plant cards keep sprite geometry independent from removed decorative overlays",()=>{
 assert.match(battle,/icon\.setOrigin\(iconLayout\.originX, iconLayout\.originY\)/);
 assert.match(battle,/card\.add\(\[selectionFrame, panel, icon, cost, cooldownLabel, selectionBadge, selectionCheck\]\)/);
 assert.match(battle,/image\.src = imageSource/);
});
test("plant cards stay bound to the real stage roster without rendering a shared tray panel", () => {
  assert.match(editor, /item\.visible!==false&&item\.enabled!==false&&item\.unlocked!==false/);
  assert.match(editor, /buildPlantCardElements\(allPlants,rawLayout\.elements\|\|\[\],savedPlantIds\)/);
  assert.ok(editor.includes('item.id!=="plant-tray"'), "legacy saved tray entries must be discarded");
  assert.doesNotMatch(editor, /\["plant-tray",/);
  assert.doesNotMatch(battle, /seedPacketTray|battle-hud-loadout/);
  assert.doesNotMatch(livePreviewScript, /plant-tray|battle-hud-loadout/);
  assert.match(battle, /scene\.plantCardsByType/);
  assert.match(battle, /editorStageTypes/);
});

test("Stage 1 Pumpkin is resolved from the actual stage roster and Studio asset registry", () => {
  const pumpkinEntry = stageConfig.stages["1"].plants.find((plant) => plant.id === "p009");
  const pumpkinAsset = plantRegistry.assets.find((asset) => asset.id === "p009");
  assert.ok(pumpkinEntry, "Stage 1 must include the configured Pumpkin");
  assert.equal(pumpkinEntry.unlocked, true);
  assert.equal(pumpkinAsset?.name, "اليقطين");
  assert.equal(pumpkinAsset?.status, "testing");
  assert.equal(typeof pumpkinAsset?.path, "string");
  assert.match(editor, /assetsById\.get\(String\(entry\.id\)\.toLowerCase\(\)\)/);
  assert.match(editor, /image:asset\.previewUrl\|\|asset\.path\|\|""/);
  assert.match(battle, /this\.studioPlantsByType = Object\.fromEntries\(this\.studioPlants\.map/);
  assert.match(battle, /this\.plantCardsByType\[plant\.type\] = this\.createPlantCard/);
});

test("clean preview removes editor hit targets while live game hit zones remain interactive",()=>{
 assert.match(editor,/!previewMode&&!battleTestMode&&<div className="bh-editor-hit-layer"[\s\S]*?doc\.elements\.filter\(e=>e\.visible\)/);
 assert.match(editor,/onPointerDown=\{ev=>pointerDown\(ev,e\)\}/);
 assert.match(editor,/selected===e\.id&&!e\.locked&&e\.id!==PLANT_CONTAINER_ID&&<i className="bh-resize-handle"/);
 assert.match(battle,/panel\.on\("pointerdown"/);
 assert.match(buttons,/hit\.on\("pointerdown"/);
});
test("missing stage plant textures are reported without per-element HUD image loading",()=>{
 assert.match(battle,/missingStagePlantAssets/);
 assert.match(battle,/phase: "plant-assets"/);
 assert.match(battle,/Stage plants are missing loaded Studio textures/);
 assert.match(editor,/farm-studio-battle-scene-error/);
 assert.doesNotMatch(battle,/Uploaded HUD image failed to decode|phase: "asset-load"/);
});
test("editor preview reads the real initial energy and configured stage wave state", () => {
  const stageOne = stageConfig.stages["1"];
  const expectedWaveCount = Math.max(1, ...stageOne.monsters.map((entry) => Math.max(1, Number(entry.wave) || 1)));
  const expectedMonsterCount = stageOne.monsters.reduce((sum, entry) => sum + Math.max(1, Number(entry.count) || 1), 0);
  assert.equal(INITIAL_ENERGY, 150);
  assert.equal(expectedWaveCount, 2);
  assert.equal(expectedMonsterCount, 6);
  assert.match(battle, /this\.energy = INITIAL_ENERGY/);
  assert.match(battle, /this\.totalWaves = this\.stageWaveCount/);
  assert.match(battle, /this\.waveText\.setText\(Math\.min\(this\.wave, this\.totalWaves\) \+ "\/" \+ this\.totalWaves\)/);
  assert.match(battle, /this\.energyValueText\) this\.energyValueText\.setText\(String\(this\.energy\)\)/);
});

test("editor binding metadata exposes live values and plant texture without decorative labels", () => {
  assert.match(battle, /liveValue: liveValues\[element\.id\]/);
  assert.match(battle, /plantId: element\.plantId/);
  assert.match(battle, /plantCost: primaryTarget\?\.getData\?\.\("plantCost"\)\?\.text/);
  assert.match(battle, /plantTextureKey: plantArtwork\?\.texture\?\.key/);
  assert.match(editor, /setBattleFrameBindings\(Array\.isArray\(event\.data\.elements\)/);
  assert.match(editor, /const boundElementById=new Map\(battleFrameBindings\.map/);
  assert.match(editor, /data-live-value=\{boundElementById\.get\(e\.id\)\?\.liveValue\|\|undefined\}/);
  assert.match(editor, /data-plant-id=\{boundElementById\.get\(e\.id\)\?\.plantId\|\|undefined\}/);
  assert.match(editor, /data-plant-cost=\{boundElementById\.get\(e\.id\)\?\.plantCost\|\|undefined\}/);
  assert.match(editor, /data-plant-texture=\{boundElementById\.get\(e\.id\)\?\.plantTextureKey\|\|undefined\}/);
  assert.match(editor, /data-plant-artwork-visible=\{boundElementById\.get\(e\.id\)\?\.plantArtworkVisible\?"true":"false"\}/);
});

test("live binding metadata exposes real counter values and plant artwork identity", () => {
  assert.match(battle, /liveValue: liveValues\[element\.id\]/);
  assert.match(battle, /plantId: element\.plantId/);
  assert.match(battle, /plantCost: primaryTarget\?\.getData\?\.\("plantCost"\)\?\.text/);
  assert.match(battle, /plantTextureKey: plantArtwork\?\.texture\?\.key/);
  assert.match(editor, /setBattleFrameBindings\(Array\.isArray\(event\.data\.elements\)/);
  assert.match(editor, /const boundElementById=new Map\(battleFrameBindings\.map/);
  assert.match(editor, /data-live-value=\{boundElementById\.get\(e\.id\)\?\.liveValue\|\|undefined\}/);
  assert.match(editor, /data-plant-id=\{boundElementById\.get\(e\.id\)\?\.plantId\|\|undefined\}/);
  assert.match(editor, /data-plant-cost=\{boundElementById\.get\(e\.id\)\?\.plantCost\|\|undefined\}/);
  assert.match(editor, /data-plant-texture=\{boundElementById\.get\(e\.id\)\?\.plantTextureKey\|\|undefined\}/);
  assert.match(editor, /data-plant-artwork-visible=\{boundElementById\.get\(e\.id\)\?\.plantArtworkVisible\?"true":"false"\}/);
});

test("stage background HTTP, response, decode and fetch failures are reported to the editor", () => {
  assert.match(battle, /reportStudioHudError\("stage-background-http"/);
  assert.match(battle, /reportStudioHudError\("stage-background-response"/);
  assert.match(battle, /reportStudioHudError\("stage-background-decode"/);
  assert.match(battle, /reportStudioHudError\("stage-background-fetch"/);
  assert.match(battle, /phase,[\s\S]*?farm-studio-battle-scene-error/);
});

test("HUD editor preview suppresses transient battle prompts without hiding live counters", () => {
  assert.match(battle, /if \(this\.isStudioHudEditorPreview\) \{\s*this\.messageText\?\.setText\(""\);\s*this\.waveBanner\?\.setVisible\(false\);/);
});

test("the empty status message panel is hidden by default in the live HUD preview", () => {
  assert.match(editor, /visible:id!=="message"/);
});


test("battle preview does not request the unused decorative HUD asset that returns 404", () => {
  assert.doesNotMatch(battle, /hud-decorations|Decorative fantasy leaves, mushrooms and golden ornaments/);
});


test("saved HUD layouts cannot display an empty status message background in editor preview", () => {
  assert.match(battle, /emptyEditorStatusMessage = scene\.isStudioHudEditorPreview &&/);
  assert.match(battle, /element\.id === "message" && !String\(target\.text \|\| ""\)\.trim\(\)/);
  assert.match(battle, /element\.id === "instruction"/);
  assert.match(battle, /setVisible\(element\.visible !== false && !emptyEditorStatusMessage\)/);
});


test("browser integration drags and resizes the real Studio-bound Phaser plant card", () => {
  assert.match(livePreviewScript, /bh-object\[data-plant-id="p009"\]/);
  assert.match(livePreviewScript, /page\.mouse\.move\(beforeMove\.x/);
  assert.match(livePreviewScript, /\.bh-resize-handle/);
  assert.match(livePreviewScript, /resize must update the editor hit target bounds/);
  assert.match(livePreviewScript, /individual resize must change the actual Phaser card dimensions/);
  assert.match(livePreviewScript, /studio-plant-testing-p009/);
});


test("browser integration verifies every real plant texture remains visible under transparent handles and in clean preview", () => {
  assert.match(livePreviewScript, /every Stage 1 card must show its real artwork/);
  assert.match(livePreviewScript, /selection handles must stay visually transparent over real HUD art/);
  assert.match(livePreviewScript, /clean preview must remove editor hit areas and show the actual Phaser HUD/);
  assert.match(livePreviewScript, /stage-1-live-phaser-editor-clean-preview\.png/);
});


test("HUD runtime has no replacement artwork layer over live values",()=>{
 assert.match(battle,/getData\("studioArtwork"\)/);
 assert.doesNotMatch(battle,/Replace only the button face/);
 assert.match(battle,/energyValueText/);
 assert.match(battle,/waveProgressLabel/);
});
test("HUD runtime does not replace Phaser HUD objects with per-element images",()=>{
 assert.doesNotMatch(battle,/studioArtworkVisibility|studioOriginalArtworkState/);
 assert.match(battle,/image\.src = imageSource/);
 assert.match(battle,/const hit = scene\.add\.zone/);
});
test("Studio HUD editor exposes per-element image upload workflow",()=>{
 assert.match(editor,/رفع صورة عنصر/);
 assert.match(editor,/استبدال صورة العنصر/);
 assert.match(editor,/uploadElementImage/);
 assert.match(editorCss,/\.bh-file-button/);
 assert.doesNotMatch(livePreviewScript,/farm-studio-battle-hud-artwork-applied|farm-studio-battle-hud-artwork-restored/);
 assert.doesNotMatch(battle,/farm-studio-battle-hud-artwork-applied|farm-studio-battle-hud-artwork-restored/);
});


test("Battle HUD test control stays visible above the viewport and reports unavailable stages when clicked",()=>{
 assert.match(editor,/<div className="bh-viewport"><button type="button" className=\{"bh-battle-test-toggle"/);
 assert.match(editor,/onClick=\{toggleBattleTest\}/);
 assert.match(editor,/disabled=\{busy\}/);
 assert.doesNotMatch(editor,/disabled=\{busy\|\|!stageConfigured\|\|!ready\}/);
 assert.match(editor,/if\(!ready\|\|!stageConfigured\)\{setNotice\(/);
 assert.doesNotMatch(editor,/<div className="bh-canvas"[^>]*>[\s\S]*?bh-battle-test-toggle/);
 assert.match(editor,/const saved=await save\(\);if\(!saved\)return;[\s\S]*?setBattleTestMode\(true\)/);
 assert.match(editor,/studioPlaytest=1&studioHudPreview=1/);
 assert.doesNotMatch(editor,/studioPlaytest=1&studioHudPreview=1&studioHudEditor=1/);
 assert.match(editor,/bh-live-battle-test-mode/);
 assert.match(editor,/tabIndex=\{previewMode\|\|battleTestMode\?0:-1\}/);
 assert.match(editor,/!previewMode&&!battleTestMode&&<div className="bh-editor-hit-layer"[\s\S]*?doc\.elements\.filter/);
 assert.match(editorCss,/\.bh-viewport > \.bh-battle-test-toggle\{[^}]*position:absolute;[^}]*z-index:9999/s);
 assert.match(editorCss,/\.bh-live-battle\.bh-live-battle-test-mode\{pointer-events:auto\}/);
});

test("HUD mouse editing captures the pointer on the canvas and scales drags from its rendered bounds",()=>{
 assert.match(editor,/const canvasRef=useRef\(null\)/);
 assert.match(editor,/scale=Number\.isFinite\(zoom\)&&zoom>0\?zoom:1/);
 assert.match(editor,/window\.addEventListener\("pointermove",pointerMove/);
 assert.match(editor,/window\.addEventListener\("pointerup",pointerUp/);
 assert.match(editor,/window\.addEventListener\("pointercancel",pointerUp/);
 assert.match(editor,/window\.removeEventListener\("pointermove",pointerMove/);
 assert.match(editor,/e\.currentTarget\.closest\?\.\("\.bh-editor-hit-layer"\)/);
 assert.match(editor,/hitLayer\.setPointerCapture\(e\.pointerId\)/);
 assert.match(editor,/bh-editor-hit-layer[^>]*onLostPointerCapture=\{pointerUp\}/);
 assert.match(editor,/window\.addEventListener\("pointermove",pointerMove/);
 assert.match(editor,/window\.addEventListener\("pointerup",pointerUp/);
 assert.match(editor,/d\.pointerId!==e\.pointerId/);
 assert.match(editor,/mode==="resize"/);
 assert.match(editor,/const patch=\{x:Math\.round[\s\S]*?updatePlantContainer\(patch\)/);
});

test("custom HUD images are fetched and validated before Phaser decoding, with a static-asset fallback and per-element failure isolation",()=>{
 assert.match(battle,/const requestImage = async \(source\) =>/);
 assert.match(battle,/credentials: "same-origin"/);
 assert.match(battle,/response\.ok/);
 assert.match(battle,/response\.blob\(\)/);
 assert.match(battle,/URL\.createObjectURL\(blob\)/);
 assert.match(battle,/parsed\.pathname === "\/api\/studio\/battle-hud"/);
 assert.match(battle,/requestImage\(fallbackSource\)/);
 assert.match(battle,/URL\.revokeObjectURL\(objectUrl\)/);
 assert.match(battle,/تعذر فك ترميز الصورة المختارة/);
 assert.match(battle,/missingElements\.push\(\{ id: element\.id, reason \}\)/);
 assert.match(battle,/imageElement\.setVisible\(false\);[\s\S]*?continue;/);
 assert.match(battle,/image\.src = imageSource/);
});

test("HUD editor uses a dedicated pointer-enabled hit layer above a non-interactive Phaser iframe",()=>{
 assert.match(editor,/className="bh-editor-hit-layer"/);
 assert.match(editor,/doc\.elements\.filter\(e=>e\.visible\)\.map/);
 assert.match(editor,/scale=Number\.isFinite\(zoom\)&&zoom>0\?zoom:1/);
 assert.match(editor,/document\.documentElement\.classList\.add\("bh-hud-dragging"\)/);
 assert.match(editor,/document\.documentElement\.classList\.remove\("bh-hud-dragging"\)/);
 assert.match(editorCss,/\.bh-canvas>\.bh-editor-hit-layer\{[^}]*z-index:20;pointer-events:none/s);
 assert.match(editorCss,/\.bh-canvas>\.bh-editor-hit-layer>\.bh-hit-target\{[^}]*pointer-events:auto!important/s);
 assert.match(editorCss,/\.bh-canvas>\.bh-live-battle:not\(\.bh-live-battle-interactive\):not\(\.bh-live-battle-test-mode\)\{pointer-events:none!important;\}/);
  assert.doesNotMatch(editorCss,/\.bh-canvas>\.bh-live-battle\{[^}]*pointer-events:none!important/);
});
