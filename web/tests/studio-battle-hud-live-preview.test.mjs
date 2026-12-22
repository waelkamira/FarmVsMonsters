import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const battle = read("../game/scenes/BattleScene.js");
const editor = read("../app/studio/battle-hud/BattleHudEditor.jsx");
const game = read("../app/game/page.js");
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
  assert.match(editor, /className="bh-live-battle"/);
  assert.match(editor, /studioHudPreview=1/);
  assert.match(editor, /farm-studio-battle-hud-layout/);
  assert.match(editor, /H=680/);
  assert.doesNotMatch(editor, /bh-plant-card-art|bh-farmer-preview|مساحة المعركة · حدود إرشادية فقط/);
  assert.match(battle, /studioQuery\.get\("studioHudPreview"\)/);
  assert.match(battle, /farm-studio-battle-scene-ready/);
  assert.match(battle, /studioHudBackgroundVersion/);
});

test("the HUD editor preview is a clean static composition with every assigned stage plant card", () => {
  assert.match(battle, /studioHudEditorPreview = studioTestParams\.get\("studioHudEditor"\) === "1"/);
  assert.match(battle, /this\.isStudioPlaytest \|\| this\.isStudioHudEditorPreview/);
  assert.match(battle, /selectedTypes = \[\.\.\.availableTypes\]\.slice\(0, MAX_SEED_PACKETS\)/);
  assert.match(battle, /if \(this\.isStudioHudEditorPreview\) \{[\s\S]*?return;/);
  assert.match(battle, /document\.documentElement\.lang === "ar"/);
  assert.match(editor, /studioHudEditor=1/);
});
