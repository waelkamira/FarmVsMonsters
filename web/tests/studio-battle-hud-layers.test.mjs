import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const editor = read("../app/studio/battle-hud/BattleHudEditor.jsx");
const css = read("../app/studio/battle-hud/battle-hud-editor.css");
const scene = read("../game/scenes/BattleScene.js");
const preview = read("../scripts/test-battle-hud-live-preview.mjs");

test("HUD editor provides grouped layers for every real and custom HUD element", () => {
  assert.match(editor, /const LAYER_GROUPS=/);
  assert.match(editor, /function layerGroupFor\(item\)/);
  assert.match(editor, /tab==="layers"/);
  assert.match(editor, /بطاقات النباتات/);
  assert.match(editor, /مؤشرات الحالة والموجة/);
  assert.match(editor, /الأزرار والتحكم/);
  assert.match(editor, /الصور المخصصة/);
  assert.match(editor, /bh-layer-row/);
});

test("HUD layers can select, hide, show, and reorder the actual Phaser depth", () => {
  assert.match(editor, /const moveLayer=useCallback/);
  assert.match(editor, /update\(item\.id,\{visible:!item\.visible\}\)/);
  assert.match(editor, /moveLayer\(item\.id,-1\)/);
  assert.match(editor, /moveLayer\(item\.id,1\)/);
  assert.match(scene, /target\.setDepth\(50 \+ \(Number\(element\.z\) \|\| 0\)\)/);
  assert.match(css, /\.bh-layer-row/);
  assert.match(css, /\.bh-object\.bh-hit-target\{[^}]*background:transparent!important/);
});

test("unconfigured stages show an explicit status instead of a permanently loading fake battle scene", () => {
  assert.match(editor, /stageConfigured,setStageConfigured/);
  assert.match(editor, /setStageConfigured\(stageDataAvailable\)/);
  assert.match(editor, /bh-stage-unavailable/);
  assert.match(editor, /لا توجد لها بيانات مرحلة معتمدة في Studio/);
  assert.match(preview, /unconfigured stage must not display a fake or permanently loading Phaser scene/);
});

test("wave progress fill and marker visibly advance when defeated-monster progress changes", () => {
  assert.match(scene, /window\.__farmStudioBattleHudScene = this/);
  assert.match(scene, /this\.waveProgressFill\.setDisplaySize\(fillWidth, 10\)/);
  assert.match(scene, /this\.waveProgressMarker\?\.setX\(615 \+ trackWidth \* progress\)/);
  assert.match(preview, /scene\.waveDefeatedMonsters = Math\.max\(0, Math\.min\(scene\.waveSize - 1/);
  assert.match(preview, /scene\.waveProgressFill\.displayWidth/);
  assert.match(preview, /scene\.waveProgressMarker\.x/);
});
