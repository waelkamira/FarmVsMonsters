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

test("real stage plant cards render independently without a shared tray dock", () => {
  assert.doesNotMatch(battle, /trayWidth|seedPacketTray|battle-hud-loadout/);
  assert.match(battle, /this\.plantCardsByType\[plant\.type\] = this\.createPlantCard/);
  assert.match(editor, /buildPlantCardElements\(plants,rawLayout\.elements\|\|\[\]\)/);
  assert.match(editor, /setSelected\(plants\.length\?plantElementId\(plants\[0\]\.id\):""\)/);
  assert.match(editor, /item\.id!=="plant-tray"/);
});
