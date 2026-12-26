import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const editor = read("../app/studio/battle-hud/BattleHudEditor.jsx");
const css = read("../app/studio/battle-hud/battle-hud-editor.css");
const scene = read("../game/scenes/BattleScene.js");
const preview = read("../scripts/test-battle-hud-live-preview.mjs");

test("HUD editor groups live elements and custom uploaded image layers",()=>{
  assert.match(editor,/const LAYER_GROUPS=/);
  assert.match(editor,/function layerGroupFor\(item\)/);
  assert.match(editor,/tab==="layers"/);
  assert.match(editor,/بطاقات النباتات/);
  assert.match(editor,/مؤشرات الحالة والموجة/);
  assert.match(editor,/الأزرار والتحكم/);
  assert.match(editor,/الصور الزخرفية · خلف عناصر اللعب/);
  assert.match(editor,/const group=layerGroupFor\(target\)/);
  assert.match(editor,/\(item\.id==="custom-image"\|\|item\.id\.startsWith\("custom-image-"\)\)&&<>/);
  assert.match(editor,/key==="z"/);
  assert.match(editor,/custom-image-/);
  assert.match(editor,/return \{\.\.\.item,z:0,decorativeLayer:"background"\}/);
  assert.match(editor,/sort\(\(a,b\)=>\(Number\(b\.z\)\|\|0\)-\(Number\(a\.z\)\|\|0\)\)/);
  assert.match(editor,/const ordered=d\.elements\.filter\(item=>layerGroupFor\(item\)===group\)/);
  assert.match(editor,/bh-layer-row/);
});
test("HUD layers can select, hide, show, and reorder the actual Phaser depth", () => {
  assert.match(editor, /const moveLayer=useCallback/);
  assert.match(editor, /update\(item.id,\{visible:!item.visible\}\)/);
  assert.match(editor, /moveLayer\(item.id,-1\)/);
  assert.match(editor, /moveLayer\(item.id,1\)/);
  assert.match(scene, /const isCustomImage = element\.id === "custom-image" \|\| element\.id\.startsWith\("custom-image-"\)/);
  assert.match(scene, /target\.setDepth\(isCustomImage[\s\S]*?\? \(Number\(element\.z\) \|\| 0\)[\s\S]*?: \/\^plant-card-\/\.test\(element\.id\)[\s\S]*?\? 9\.8/);
  assert.match(scene, /scene\.add\.layer\(\)\.setDepth\(-4\.9\)/);
  assert.match(css, /\.bh-layer-row/);
});

test("unconfigured stages never render a fabricated Phaser battle preview", () => {
  assert.match(editor, /stageConfigured,setStageConfigured/);
  assert.match(editor, /setStageConfigured\(stageDataAvailable\)/);
  assert.match(editor, /bh-stage-unavailable/);
  assert.match(editor, /لا توجد لها بيانات مرحلة معتمدة في Studio/);
  assert.match(preview, /unconfigured stage must not display a fake or permanently loading Phaser scene/);
});

test("live preview exposes real wave progress and verifies partial and completed progress", () => {
  assert.match(scene, /window\.__farmStudioBattleHudScene = this/);
  assert.match(preview, /scene\.waveDefeatedMonsters = scene\.waveSize/);
  assert.match(preview, /waveProgress\.partial\.text/);
  assert.match(preview, /waveProgress\.full\.text/);
});


test("uploaded custom images render in an isolated Phaser layer below functional HUD", () => {
  assert.match(scene, /const hasDecorativeImages = elements\.some/);
  assert.match(scene, /scene\.add\.layer\(\)\.setDepth\(-4\.9\)/);
  assert.match(scene, /decorativeLayer\.add\(imageElement\)/);
  assert.match(scene, /imageElement\.displayList !== decorativeLayer/);
  assert.match(scene, /scene\.studioHudDecorativeLayer\.setDepth\(-4\.9\)/);
  assert.match(scene, /Depth is local to studioHudDecorativeLayer/);
  assert.match(scene, /\? \(Number\(element\.z\) \|\| 0\)/);
  assert.match(scene, /setDepth\(44\)/);
  assert.match(scene, /scene\.add\.layer\(\)\.setDepth\(20\)/);
  assert.match(scene, /plantCardsLayer\.add\(card\)/);
  assert.match(scene, /card\.displayList !== plantCardsLayer/);
  assert.match(scene, /setDepth\(9\.8\)/);
});
