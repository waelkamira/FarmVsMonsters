import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INITIAL_ENERGY } from "../game/rules/phaseOneRules.mjs";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const battle = read("../game/scenes/BattleScene.js");
const buttons = read("../game/scenes/BattleHudButtons.js");
const editor = read("../app/studio/battle-hud/BattleHudEditor.jsx");
const game = read("../app/game/page.js");
const phaser = read("../game/PhaserGame.jsx");
const stageConfig = JSON.parse(read("../game/data/stageEncounterConfig.json"));
const livePreviewScript = read("../scripts/test-battle-hud-live-preview.mjs");
const plantRegistry = JSON.parse(read("../game/data/studioAssetRegistry.json"));
test("Battle HUD editor can test the saved local stage draft in the real battle scene", () => {
  assert.match(editor, /اختبار في المعركة/);
  assert.match(editor, /studioHudPreview=1/);
  assert.match(editor, /saveBattleHudDraft\(\{version:1,layouts,changedStages,headSha\}\)/);
  assert.match(battle, /loadBattleHudDraft/);
  assert.match(battle, /studioHudPreview/);
  assert.match(battle, /draft\?\.layouts\?\.\[stageKey\]/);
  assert.match(game, /isStagePlaytest/);
});
test("stage background fills the game canvas and battlefield guide no longer moves that background", () => {
  assert.match(battle, /setDisplaySize\(1120, 680\)\.setPosition\(560, 340\)/);
  assert.doesNotMatch(battle, /battlefield:\s*\[scene\.farmBackground\]/);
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
test("the real Phaser plant card displays its stage plant name alongside artwork and cost", () => {
  assert.match(battle, /const plantName = this\.add\.text\(0, -42, String\(title \|\| type\)/);
  assert.match(battle, /card\.add\(\[cardGlass, panel, icon, costBadge, cost, plantName/);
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


test("HUD editor handles are created only for live Phaser bindings and use their measured bounds", () => {
  assert.match(battle, /const boundElements = \[\]/);
  assert.match(battle, /missingElements\.push\(\{ id: element\.id/);
  assert.match(battle, /target\.getBounds\?\.\(\)/);
  assert.match(battle, /farm-studio-battle-hud-bindings/);
  assert.match(editor, /farm-studio-battle-hud-bindings/);
  assert.match(editor, /boundElementById\.has\(e\.id\)/);
  assert.match(editor, /left:bounds\.x\*zoom,top:bounds\.y\*zoom,width:bounds\.width\*zoom,height:bounds\.height\*zoom/);
  assert.match(editor, /bh-binding-warning/);
  assert.match(editor, /!\["custom-button","custom-image"\]\.includes\(x\.id\)/);
  assert.match(battle, /element\.id === "custom-image" \|\| element\.id\.startsWith\("custom-image-"\)/);
});

test("HUD element bindings include complete counter frames and live data, not text-only fragments", () => {
  assert.match(battle, /this\.hudCounterFrames = \[\]/);
  assert.match(battle, /this\.hudCounterHighlights = \[\]/);
  assert.match(battle, /score: \[scene\.hudCounterFrames\?\.\[0\], scene\.hudCounterHighlights\?\.\[0\], scene\.hudLabelTexts\?\.\[0\], scene\.hudValueTexts\?\.\[0\]\]/);
  assert.match(battle, /health: \[scene\.hudCounterFrames\?\.\[1\], scene\.hudCounterHighlights\?\.\[1\], scene\.hudLabelTexts\?\.\[1\], scene\.hudValueTexts\?\.\[1\]\]/);
  assert.match(battle, /targetCount: targets\.length/);
  assert.match(battle, /targetTypes: targets\.map/);
  assert.match(battle, /energy: \[scene\.energyBank\]/);
  assert.match(battle, /wave: \[scene\.waveProgressFrame, scene\.waveProgressTrack, scene\.waveProgressFill, scene\.waveProgressMarker, scene\.waveProgressLabel\]/);
  assert.match(battle, /menu: \[scene\.battleMenuControl\]/);
});

test("custom image entries never render geometric or text placeholders before artwork is uploaded", () => {
  assert.match(battle, /Custom image has no uploaded artwork; no placeholder is rendered/);
  assert.doesNotMatch(battle, /const face = scene\.add\.rectangle\(0, 0, element\.width, element\.height, 0x1e5036/);
  assert.doesNotMatch(battle, /scene\.add\.text\(0, 0, "صورة مخصصة"/);
});

test("Phaser ready and runtime-error messages cancel the preview startup timeout", () => {
  assert.match(editor, /farm-studio-battle-scene-ready[\s\S]*?window\.clearTimeout\(timeout\)/);
  assert.match(editor, /farm-studio-battle-scene-error[\s\S]*?window\.clearTimeout\(timeout\)/);
});

test("real plant cards use their loaded Studio texture, visible plant name and energy cost", () => {
  assert.match(battle, /if \(imageKey && this\.textures\.exists\(imageKey\)\)/);
  assert.match(battle, /icon = hasFrames[\s\S]*?this\.add\.image\(0, 0, imageKey\)/);
  assert.match(battle, /"🍄 " \+ costLabel/);
  assert.match(battle, /this\.stagePlantEntries = this\.stagePlantEntries\.filter\(\(entry\) => \{[\s\S]*?this\.textures\.exists\(studioPlant\.textureKey\)/);
});

test("uncaught iframe runtime errors and HUD layout failures are surfaced in the editor", () => {
  assert.match(phaser, /forwardRuntimeError/);
  assert.match(phaser, /window\.addEventListener\("error", handleWindowError\)/);
  assert.match(phaser, /window\.addEventListener\("unhandledrejection", handleUnhandledRejection\)/);
  assert.match(phaser, /phase: "startup-timeout"/);
  assert.match(battle, /phase: "hud-layout"/);
  assert.match(editor, /تعذر تشغيل معاينة Phaser/);
});

test("HUD preview binds complete live plant cards and current stage counters", () => {
  assert.match(battle, /this\.plantCardsByType\[plant\.type\] = this\.createPlantCard/);
  assert.match(battle, /this\.energyValueText = this\.add\.text\(22, 0, String\(this\.energy\)/);
  assert.match(battle, /this\.waveText = this\.add\.text/);
  assert.match(buttons, /this\.battleMenuControl = trigger/);
  assert.match(buttons, /audioBadge\.on\("pointerdown"/);
});

test("replacing plant artwork preserves the real card name, cost and interaction", () => {
  assert.match(battle, /card\.setData\("plantArtwork", icon\)\.setData\("plantName", plantName\)\.setData\("plantCost", cost\)/);
  assert.match(battle, /else if \(element\.id\.startsWith\("plant-card-"\)\)/);
  assert.match(battle, /plantArtwork\?\.setVisible\(false\)/);
  assert.match(battle, /target\.addAt\(image, Math\.max\(0, artworkIndex\)\)/);
  assert.match(battle, /const plantName = this\.add\.text\(0, -42, String\(title \|\| type\)/);
  assert.match(battle, /\)\.setOrigin\(0\.5\)/);
  assert.match(battle, /panel\.on\("pointerdown"/);
});

test("missing HUD binding warnings include the actual Phaser resolution reason", () => {
  assert.match(editor, /item\.id\+" \("\+\(item\.reason\|\|"سبب غير محدد"\)\+"\)"/);
  assert.match(battle, /No live Phaser object matched this HUD element/);
  assert.match(battle, /The live Phaser object has no measurable bounds/);
});

test("default editor element coordinates match the live Phaser HUD instead of approximate placeholders", () => {
  assert.match(editor, /\["energy","الطاقة","⚡",82,30,124,42\]/);
  assert.match(editor, /\["score","العملات","✦",214,30,88,42\]/);
  assert.match(editor, /\["health","صحة المزرعة","♥",310,30,88,42\]/);
  assert.match(editor, /\["stage-progress","النباتات المزروعة","🌱",406,30,88,42\]/);
  assert.match(editor, /\["defeated","الوحوش المهزومة","☠",506,30,96,42\]/);
  assert.match(editor, /\["wave","مؤشر تقدم الموجة","🏁",680,30,170,38\]/);
  assert.match(editor, /\["monster-count","عداد الموجة","👾",875,30,87,38\]/);
  assert.match(editor, /y:old\?\.y\?\?144,width:old\?\.width\?\?84,height:old\?\.height\?\?108/);
  assert.match(battle, /defeated: \[scene\.hudCounterFrames\?\.\[3\], scene\.hudCounterHighlights\?\.\[3\], scene\.hudLabelTexts\?\.\[3\], scene\.hudValueTexts\?\.\[3\]\]/);
});

test("plant card artwork replacement respects the card's single resize transform", () => {
  assert.match(battle, /scene\.add\.image\(0, 0, key\)\.setDisplaySize\(72, 70\)/);
  assert.match(battle, /the card container scale below applies the editor resize once/);
});

test("plant cards stay bound to the real stage roster without rendering a shared tray panel", () => {
  assert.match(editor, /item\.visible!==false&&item\.enabled!==false&&item\.unlocked!==false/);
  assert.match(editor, /buildPlantCardElements\(plants,rawLayout\.elements\|\|\[\]\)/);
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

test("clean preview removes editor hit targets so real game controls remain interactive", () => {
  assert.match(editor, /!previewMode&&doc\.elements\.filter\(e=>e\.visible&&boundElementById\.has\(e\.id\)\)/);
  assert.match(editor, /if\(!previewMode\)pointerDown\(ev,e\)/);
  assert.match(battle, /panel\.on\("pointerdown"/);
  assert.match(buttons, /audioBadge\.on\("pointerdown"/);
});

test("missing stage plant textures and uploaded HUD image decode failures reach the editor", () => {
  assert.match(battle, /missingStagePlantAssets/);
  assert.match(battle, /phase: "plant-assets"/);
  assert.match(battle, /Stage plants are missing loaded Studio textures/);
  assert.match(battle, /phase: "asset-load"/);
  assert.match(battle, /Uploaded HUD image failed to decode/);
  assert.match(editor, /farm-studio-battle-scene-error/);
});

test("editor preview reads the real initial energy and configured stage wave state", () => {
  const stageOne = stageConfig.stages["1"];
  const expectedWaveCount = Math.max(1, ...stageOne.monsters.map((entry) => Math.max(1, Number(entry.wave) || 1)));
  const expectedMonsterCount = stageOne.monsters.reduce((sum, entry) => sum + Math.max(1, Number(entry.count) || 1), 0);
  assert.equal(INITIAL_ENERGY, 150);
  assert.equal(expectedWaveCount, 5);
  assert.equal(expectedMonsterCount, 8);
  assert.match(battle, /this\.energy = INITIAL_ENERGY/);
  assert.match(battle, /this\.totalWaves = this\.stageWaveCount/);
  assert.match(battle, /this\.waveText\.setText\(Math\.min\(this\.wave, this\.totalWaves\) \+ "\/" \+ this\.totalWaves\)/);
  assert.match(battle, /this\.energyValueText\) this\.energyValueText\.setText\(String\(this\.energy\)\)/);
});

test("editor binding metadata exposes the live Phaser value and actual plant texture", () => {
  assert.match(battle, /liveValue: liveValues\[element\.id\]/);
  assert.match(battle, /plantId: element\.plantId/);
  assert.match(battle, /plantName: primaryTarget\?\.getData\?\.\("plantName"\)\?\.text/);
  assert.match(battle, /plantCost: primaryTarget\?\.getData\?\.\("plantCost"\)\?\.text/);
  assert.match(battle, /plantTextureKey: plantArtwork\?\.texture\?\.key/);
  assert.match(editor, /data-live-value=\{bounds\.liveValue\|\|undefined\}/);
  assert.match(editor, /data-plant-id=\{bounds\.plantId\|\|undefined\}/);
  assert.match(editor, /data-plant-name=\{bounds\.plantName\|\|undefined\}/);
  assert.match(editor, /data-plant-cost=\{bounds\.plantCost\|\|undefined\}/);
  assert.match(editor, /data-plant-texture=\{bounds\.plantTextureKey\|\|undefined\}/);
});

test("live binding metadata exposes real Phaser counter values and plant artwork identity", () => {
  assert.match(battle, /liveValue: liveValues\[element\.id\]/);
  assert.match(battle, /plantId: element\.plantId/);
  assert.match(battle, /plantName: primaryTarget\?\.getData\?\.\("plantName"\)\?\.text/);
  assert.match(battle, /plantCost: primaryTarget\?\.getData\?\.\("plantCost"\)\?\.text/);
  assert.match(battle, /plantTextureKey: plantArtwork\?\.texture\?\.key/);
  assert.match(editor, /data-live-value=\{bounds\.liveValue\|\|undefined\}/);
  assert.match(editor, /data-plant-id=\{bounds\.plantId\|\|undefined\}/);
  assert.match(editor, /data-plant-name=\{bounds\.plantName\|\|undefined\}/);
  assert.match(editor, /data-plant-cost=\{bounds\.plantCost\|\|undefined\}/);
  assert.match(editor, /data-plant-texture=\{bounds\.plantTextureKey\|\|undefined\}/);
});

test("stage background HTTP, response, decode and fetch failures are reported to the editor", () => {
  assert.match(battle, /reportStudioHudError\("stage-background-http"/);
  assert.match(battle, /reportStudioHudError\("stage-background-response"/);
  assert.match(battle, /reportStudioHudError\("stage-background-decode"/);
  assert.match(battle, /reportStudioHudError\("stage-background-fetch"/);
  assert.match(battle, /phase,[\s\S]*?farm-studio-battle-scene-error/);
});

test("HUD editor preview suppresses transient battle prompts without hiding live counters", () => {
  assert.ok(battle.includes('if (this.isStudioHudEditorPreview) {\n      this.messageText?.setText("");\n      this.waveBanner?.setVisible(false);'));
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
  assert.match(livePreviewScript, /resize must update the real Phaser card bounds/);
  assert.match(livePreviewScript, /studio-plant-testing-p009/);
});


test("browser integration verifies every real plant texture remains visible under transparent handles and in clean preview", () => {
  assert.match(livePreviewScript, /every Stage 1 card must show its real artwork/);
  assert.match(livePreviewScript, /selection handles must stay visually transparent over real HUD art/);
  assert.match(livePreviewScript, /clean preview must remove editor hit areas and show the actual Phaser HUD/);
  assert.match(livePreviewScript, /stage-1-live-phaser-editor-clean-preview\.png/);
});


test("uploaded HUD artwork preserves live text labels and values above the replacement image", () => {
  assert.ok(battle.includes('child.type === "Text" || child === scene.energyValueText'));
  assert.ok(battle.includes("Replace only the button face"));
  assert.ok(!battle.includes('target.getData("studioLabel")?.setVisible(false)'));
});

test("uploaded artwork replaces non-text Phaser HUD objects and restores their original visibility", () => {
  assert.ok(battle.includes("Rectangles and other non-text display objects cannot accept a"));
  assert.ok(battle.includes("scene.add.image(target.x, target.y, key)"));
  assert.ok(battle.includes("studioArtworkVisibility"));
  assert.ok(battle.includes("setDisplaySize(baseline.width, baseline.height)"));
  assert.ok(battle.includes('target.getData("studioArtwork")?.destroy?.()'));
  assert.ok(battle.includes('candidate.type === "Text" || candidate.type === "Zone"'));
});

test("browser integration uploads HUD artwork through Studio and verifies Phaser apply and restore acknowledgements", () => {
  assert.ok(livePreviewScript.includes("setInputFiles"));
  assert.ok(livePreviewScript.includes("farm-studio-battle-hud-artwork-applied"));
  assert.ok(livePreviewScript.includes("farm-studio-battle-hud-artwork-restored"));
  assert.ok(battle.includes("farm-studio-battle-hud-artwork-applied"));
  assert.ok(battle.includes("farm-studio-battle-hud-artwork-restored"));
  assert.ok(livePreviewScript.includes("uploaded energy artwork must preserve the live energy value"));
});
