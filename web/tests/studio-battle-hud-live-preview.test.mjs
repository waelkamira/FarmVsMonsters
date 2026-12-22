import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const battle = read("../game/scenes/BattleScene.js");
const editor = read("../app/studio/battle-hud/BattleHudEditor.jsx");
const game = read("../app/game/page.js");
test("Battle HUD editor can test the saved local stage draft in the real battle scene", () => {
  assert.match(editor, /اختبار في ساحة المعركة/);
  assert.match(editor, /studioHudPreview=1/);
  assert.match(editor, /saveBattleHudDraft\(\{version:1,layouts,changedStages,headSha\}\)/);
  assert.match(battle, /loadBattleHudDraft/);
  assert.match(battle, /studioHudPreview/);
  assert.match(battle, /draft\?\.layouts\?\.\[stageKey\]/);
  assert.match(game, /isStagePlaytest/);
});
test("stage background fills the game canvas and battlefield guide no longer moves that background", () => {
  assert.match(battle, /setDisplaySize\(1120, 700\)\.setPosition\(560, 350\)/);
  assert.doesNotMatch(battle, /battlefield:\s*\[scene\.farmBackground\]/);
});
