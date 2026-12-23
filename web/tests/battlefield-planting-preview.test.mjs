import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const background = readFileSync(new URL("../public/assets/backgrounds/farm-battlefield-clean.svg", import.meta.url), "utf8");

test("battlefield placement preview follows the calibrated perspective cell polygon", () => {
  assert.match(scene, /this\.input\.on\("pointermove", \(pointer\) => this\.updatePlantingPreview\(pointer\)\)/);
  assert.match(scene, /const polygon = this\.cellPolygon\(col, row\)/);
  assert.match(scene, /const polygon = this\.cellPolygon\(col, row\)/);
  assert.match(scene, /const hasSelection = Boolean\(this\.selectedPlant\)/);
  assert.match(scene, /this\.plantingPreview\.fillPoints\(polygon, true\)/);
  assert.match(scene, /this\.add\.graphics\(\)\.setDepth\(9\.7\)/);
});

test("battlefield shows calibrated soil-cell boundaries without adding a baked square grid", () => {
  assert.doesNotMatch(scene, /drawBattleCellGlassOverlay|drawBattlefieldGlassCells/);
  assert.match(scene, /this\.load\.image\("farm-battlefield", "\/assets\/backgrounds\/farm-battlefield-clean\.svg"\)/);
  assert.doesNotMatch(background, /grassBase|sunWash|battleGrass/);
  assert.doesNotMatch(scene, /battlefield-grass-overlay|battlefieldGrassOverlay/);
  assert.doesNotMatch(scene, /setDepth\(-4\.9\)/);
  const drawField = scene.match(/  drawField\(\) \{([\s\S]*?)\n  \}/)?.[1] || "";
  assert.doesNotMatch(drawField, /fillPoints|strokePoints|for \(let row = 0; row < LANES/);
  const drawGrid = scene.match(/drawPlantingGrid\(\) \{([\s\S]*?)\n  \}/)?.[1] || "";
  assert.match(drawGrid, /this\.plantingGrid = this\.add\.graphics\(\)\.setDepth\(9\.6\)/);
  assert.match(drawGrid, /this\.plantingGrid\.fillStyle\(/);
  assert.match(drawGrid, /this\.plantingGrid\.fillPoints\(polygon, true\)/);
  assert.match(drawGrid, /this.gridNodes\[row\]\[col\]/);
  assert.match(drawGrid, /this.gridNodes\[row\]\[col \+ 1\]/);
  assert.match(drawGrid, /this.gridNodes\[row \+ 1\]\[col\]/);
  assert.match(drawGrid, /lineBetween\(/);
  assert.doesNotMatch(scene, /0x56351f|0xe7c36e, 0\.92\)\.setDepth\(40\)/);
  assert.match(scene, /this\.input\.on\("gameout"/);
});

test("occupied plant cells keep their contents while empty cells show contextual hover feedback", () => {
  assert.match(scene, /const occupied = this\.plants\.some\(\(plant\) => plant\.alive && plant\.col === col && plant\.row === row\)/);
  assert.match(scene, /const canPlant = Boolean\([\s\S]*?this\.energy >= config\.cost[\s\S]*?\)/);
  assert.match(scene, /this\.plantingPreview\.fillPoints\(polygon, true\)/);
  assert.match(scene, /this\.plantingPreview\.lineStyle\(hasSelection \? 3 : 2, stroke, hasSelection \? 0\.92 : 0\.58\)/);
  assert.match(scene, /this\.plantingPreviewCell = \{ col, row, occupied, canPlant, hasSelection \}/);
});
