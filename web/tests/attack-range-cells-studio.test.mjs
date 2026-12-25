import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attackRangeStageToPlantRange, plantRangeToAttackRangeStage } from "../game/studio/attackRangeCells.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const atlasCombat = read("../app/fx-studio/AtlasCombatSettings.jsx");
const monsterEditor = read("../app/fx-studio/UnifiedMonsterCombatEditor.jsx");
const importer = read("../app/fx-studio/AtlasFolderImport.jsx");
const monsterPage = read("../app/studio/single-image/page.jsx");
const plantEditor = read("../app/studio/page.js");
const battleScene = read("../game/scenes/BattleScene.js");

test("plant range stages remain grid-cell units and never convert through a fixed pixel size", () => {
  for (let stage = 1; stage <= 8; stage += 1) {
    assert.equal(plantRangeToAttackRangeStage(attackRangeStageToPlantRange(stage)), stage);
    assert.equal(attackRangeStageToPlantRange(stage), stage);
  }
  assert.equal(plantRangeToAttackRangeStage(4), 4);\n  assert.equal(plantRangeToAttackRangeStage(8, 6), 6);
});

test("Atlas import exposes the same empty-cell range selector for plant and monster attacks", () => {
  assert.match(atlasCombat, /AttackRangeCellsControl/);
  assert.match(atlasCombat, /normalizeAttackRangeStage/);
  assert.match(monsterEditor, /AttackRangeCellsControl/);
  assert.match(monsterEditor, /attack\.rangeStage/);
  assert.match(importer, /<details id=\{\"atlas-projectile-link-\" \+ candidate\.key\}[^>]*open/);
});

test("saved plant and monster editors keep their range controls visible", () => {
  assert.match(plantEditor, /AttackRangeCellsControl/);
  assert.match(plantEditor, /attackRangeStageToPlantRange/);
  assert.match(monsterPage, /<details id=\"atlas-projectile-link\"[^>]*open/);
  assert.match(monsterEditor, /<details className=\"fx-unified-attack-details\" key=\{attack\.id\} open/);
});


test("monster and plant zero-range targeting use exact board-cell occupancy", () => {
  assert.match(battleScene, /resolveUnifiedGridCellDistance/);
  assert.match(battleScene, /attackerColumn,\s*targetColumn/);
  assert.match(battleScene, /normalizeAttackRangeStage/);
  assert.match(battleScene, /monsterColumn === plantColumn/);
  assert.match(battleScene, /plantRangeStage === 1 \? 0 : plantRangeStage/);
  assert.match(battleScene, /resolveCombatGridCell/);
});
