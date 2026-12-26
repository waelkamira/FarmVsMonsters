import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const battle = read("game/scenes/BattleScene.js");
const editor = read("app/studio/battle-hud/BattleHudEditor.jsx");
const css = read("app/studio/battle-hud/battle-hud-editor.css");

test("the planting mesh is hidden by default and can only be shown in the Studio editor", () => {
  assert.match(battle, /this\.plantingGrid = this\.add\.graphics\(\)\.setDepth\(9\.6\)\.setVisible\(false\)/);
  assert.match(battle, /this\.isStudioHudEditorPreview && wasVisible/);
  assert.match(battle, /scene\.plantingGrid\?\.setVisible\(event\.data\.visible === true\)/);
  assert.match(battle, /!scene\.isStudioHudEditorPreview\) return/);
});

test("Studio shows the alignment grid only while a real Phaser element is being dragged or resized", () => {
  assert.match(editor, /type:"farm-studio-battle-hud-editor-grid",stage,visible:true/);
  assert.match(editor, /type:"farm-studio-battle-hud-editor-grid",stage,visible:false/);
  assert.match(editor, /onPointerDown=\{ev=>pointerDown\(ev,e,"resize"\)\}/);
  const layoutEffectStart = editor.lastIndexOf("useEffect(()=>{", editor.indexOf('type:"farm-studio-battle-hud-layout"'));
  const layoutEffectEnd = editor.indexOf(" },[battleFrameReady,doc,stage]);", layoutEffectStart);
  const layoutEffect = editor.slice(layoutEffectStart, layoutEffectEnd);
  assert.doesNotMatch(layoutEffect, /farm-studio-battle-hud-editor-grid/);
  assert.match(editor, /\},\[battleFrameReady,stage,battleFrameAttempt\]\)/);
});

test("editor-only instruction and empty message panels do not leak into the live preview", () => {
  assert.match(battle, /element\.id === "instruction"/);
  assert.match(battle, /emptyEditorStatusMessage/);
});

test("the real Phaser canvas is centered in the available Studio preview area", () => {
  assert.match(css, /\.bh-viewport\{display:flex;justify-content:safe center/);
  assert.match(editor, /className=\{\"bh-live-battle\"/);
});

test("legacy empty plant-card selections restore the configured stage roster while explicit empty selections stay empty",()=>{
 assert.match(editor,/rawLayout\.plantCardIdsExplicit===true\?/);
 assert.match(editor,/rawLayout\.plantCardIds\.length\?rawLayout\.plantCardIds:legacyElementPlantIds\.length\?legacyElementPlantIds:plants\.map\(plant=>plant\.id\)/);
 assert.match(editor,/plantCardIdsExplicit:true,plantCardIds:nextIds/);
 assert.match(editor,/plantCardIdsExplicit:true,plantCardIds:\(d\.plantCardIds/);
 assert.match(battle,/activeLayout\.plantCardIdsExplicit === true/);
 assert.match(battle,/plantCardElements\.length/);
});

test("real stage plant cards render independently without a shared tray dock", () => {
  assert.doesNotMatch(battle, /trayWidth|seedPacketTray|battle-hud-loadout/);
  assert.match(battle, /this\.plantCardsByType\[plant\.type\] = this\.createPlantCard/);
  assert.match(editor, /buildPlantCardElements\(allPlants,rawLayout\.elements\|\|\[\],savedPlantIds\)/);
  assert.match(editor, /setSelected\(\(groupCards\[0\]\?\.id\)\|\|\(plants\.length\?plantElementId\(plants\[0\]\.id\):""\)\)/);
  assert.match(editor, /item\.id!=="plant-tray"/);
});

test("plant cards are grouped by a resizable container and keep independent card controls", () => {
  assert.match(editor, /const PLANT_CONTAINER_ID="plant-cards-container"/);
  assert.match(editor, /function buildPlantContainerElement\(cards,existing=\[\]\)/);
  assert.match(editor, /function expandPlantContainerToFit\(container,cards\)/);
  assert.match(editor, /expandPlantContainerToFit\(container,cards\)/);
  assert.match(editor, /updatePlantContainer\(patch\)/);
  assert.match(editor, /bh-plant-cards-container/);
  assert.match(editor, /＋ إضافة بطاقة نبات/);
  assert.match(editor, /− إزالة آخر بطاقة/);
  assert.match(editor, /plantCardIds/);
  assert.match(css, /\.bh-plant-cards-container/);
  assert.match(battle, /element\.id === "plant-cards-container" \|\| element\.id === "wave-progress-bar"\) continue/);
  assert.match(battle, /scene\.createPlantCard\(/);
});
 
test("plant cards stay below depth-sorted battlefield actors, including Studio HUD overrides", () => {
  assert.match(battle, /this\.add\.container\(x, y\)\.setDepth\(9\.8\)/);
  assert.match(battle, /target\.setDepth\(isCustomImage[\s\S]*?\? \(Number\(element\.z\) \|\| 0\)[\s\S]*?: \/\^plant-card-\/\.test\(element\.id\)[\s\S]*?9\.8 \+ PhaserMath\.Clamp\(Number\(element\.z\) \|\| 0, -100, 100\) \/ 10000[\s\S]*?: 50 \+ \(Number\(element\.z\) \|\| 0\)\)/);
  assert.match(battle, /const depthForY = \(y\) => 10 \+ y \/ 1000/);
  assert.match(battle, /scene\.add\.layer\(\)\.setDepth\(0\.5\)/);
});
