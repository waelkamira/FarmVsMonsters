import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attackRangeStageToPlantRange, plantRangeToAttackRangeStage, normalizeAttackRangeStage, resolvePlantProjectileRangeStage } from "../game/studio/attackRangeCells.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const atlasCombat = read("../app/fx-studio/AtlasCombatSettings.jsx");
const monsterEditor = read("../app/fx-studio/UnifiedMonsterCombatEditor.jsx");
const importer = read("../app/fx-studio/AtlasFolderImport.jsx");
const monsterPage = read("../app/studio/single-image/page.jsx");
const plantEditor = read("../app/studio/atlas-import/page.jsx");
const plantAtlasSettings = read("../app/fx-studio/AtlasCombatSettings.jsx");
const folderImporter = read("../app/fx-studio/AtlasFolderImport.jsx");
const battleScene = read("../game/scenes/BattleScene.js");

test("plant range stages are cell counts and legacy pixel values migrate only on read", () => {
  for (let stage = 1; stage <= 8; stage += 1) {
    assert.equal(normalizeAttackRangeStage(attackRangeStageToPlantRange(stage)), stage);
    assert.equal(attackRangeStageToPlantRange(stage), stage);
  }
  assert.equal(plantRangeToAttackRangeStage(500), 4);
  assert.equal(resolvePlantProjectileRangeStage({ mode: "projectile", rangeStage: 4 }), 8);
  assert.equal(resolvePlantProjectileRangeStage({ mode: "projectile", rangeStage: 4, rangeStageUserEdited: true }), 4);
  assert.equal(resolvePlantProjectileRangeStage({ mode: "projectile", rangeStage: 6, rangeStageUserEdited: true }), 6);
  assert.equal(resolvePlantProjectileRangeStage({ mode: "melee", rangeStage: 4 }), 4);
});

test("Atlas import exposes the same empty-cell range selector for plant and monster attacks", () => {
  assert.match(atlasCombat, /AttackRangeCellsControl/);
  assert.match(atlasCombat, /normalizeAttackRangeStage/);
  assert.match(monsterEditor, /AttackRangeCellsControl/);
  assert.match(monsterEditor, /attack\.rangeStage/);
  assert.match(importer, /<details id=\{\"atlas-projectile-link-\" \+ candidate\.key\}[^>]*open/);
});

test("saved plant and monster editors keep their Atlas range controls visible", () => {
  assert.match(plantEditor, /<AtlasImportPanel assets=\{assets\}/);
  assert.match(plantAtlasSettings, /AttackRangeCellsControl/);
  assert.match(plantAtlasSettings, /rangeStage/);
  assert.match(folderImporter, /characterCombatSettings=\{/);
  assert.match(monsterPage, /<details id="atlas-projectile-link"[^>]*open/);
  assert.match(monsterEditor, /<details className="fx-unified-attack-details" key=\{attack\.id\} open/);
});


test("monster and plant zero-range targeting use exact board-cell occupancy", () => {
  assert.match(battleScene, /resolveUnifiedGridCellDistance/);
  assert.match(battleScene, /attackerColumn,\s*targetColumn/);
  assert.match(battleScene, /resolvePlantProjectileRangeStage/);
  assert.match(battleScene, /monsterColumn === plantColumn/);
  assert.match(battleScene, /plantRangeStage === 1 \? 0 : plantRangeStage/);
  assert.match(battleScene, /resolveCombatGridCell/);
});
