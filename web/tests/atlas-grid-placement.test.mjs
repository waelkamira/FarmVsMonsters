import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const gridCalibration = JSON.parse(read("../game/data/farm-grid-calibration.json"));
const battleScene = read("../game/scenes/BattleScene.js");
const battleGridEditor = read("../app/studio/battle-grid/BattleGridEditor.jsx");

test("monster lane positions reuse calibrated cell-centroid paths without a second half-cell offset", () => {
  const method = battleScene.match(/monsterLanePoint\(localX, row\) \{([\s\S]*?)\n  \}/)?.[1] || "";
  assert.match(method, /return this\.lanePoint\(localX, row\)/);
  assert.doesNotMatch(method, /position\.y\s*\+=|bottomY\s*-\s*topY/);

  const nodes = gridCalibration.grid.controlPoints;
  const rows = gridCalibration.grid.rows;
  const columns = gridCalibration.grid.columns;
  assert.equal(nodes.length, rows + 1);
  assert.ok(nodes.every((line) => line.length === columns + 1));

  // The lane reference is the polygon centroid of each soil cell. A monster
  // must use this same center as the corresponding plant, not the lower edge.
  const polygon = [nodes[2][3], nodes[2][4], nodes[3][4], nodes[3][3]];
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const current = polygon[i];
    const next = polygon[(i + 1) % polygon.length];
    const cross = current.x * next.y - next.x * current.y;
    twiceArea += cross;
    cx += (current.x + next.x) * cross;
    cy += (current.y + next.y) * cross;
  }
  const centerY = cy / (3 * twiceArea);
  const lowerEdgeY = (nodes[3][3].y + nodes[3][4].y) / 2;
  assert.ok(Math.abs(centerY - lowerEdgeY) > 5, "test cell must distinguish its centroid from its lower edge");
});

test("gridToWorld offsets use the selected cell edge lengths instead of global average cell dimensions", () => {
  const start = battleScene.indexOf("gridToWorld(col, row");
  const end = battleScene.indexOf("gridCellCenter(col, row)", start);
  const gridToWorld = battleScene.slice(start, end);
  assert.ok(gridToWorld.includes("Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y)"));
  assert.ok(gridToWorld.includes("Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y)"));
});

test("a failed stage-grid load blocks publishing and saving fallback calibration", () => {
  assert.ok(battleGridEditor.includes("if (gridLoadError) return;"));
  assert.ok(battleGridEditor.includes('disabled={!validation.valid || saving || Boolean(gridLoadError) || storage !== "local"}'));
  assert.ok(battleGridEditor.includes("if (gridLoadError) { setNotice"));
});

test("battle-grid editor never shows an old background while the saved image or Phaser preview is loading", () => {
  assert.match(battleGridEditor, /const \[backgroundState, setBackgroundState\] = useState\(\{ stage: 1, src: "" \}\)/);
  assert.match(battleGridEditor, /const background = backgroundState\.stage === stage \? backgroundState\.src : ""/);
  assert.match(battleGridEditor, /await preloadBackgroundImage\(requestedBackground\)/);
  assert.ok(battleGridEditor.indexOf("await preloadBackgroundImage(requestedBackground)") < battleGridEditor.indexOf("setBackgroundState({ stage, src: loadedBackground })"));
  assert.match(battleGridEditor, /background\s*\?\s*<img className="bge-background"/);
  assert.match(battleGridEditor, /bge-background-loading/);
  assert.match(battleGridEditor, /hudPayload\?\.layout\?\.background/);
  assert.doesNotMatch(battleGridEditor, /uploadBackground|saveBackgroundDraft|testBackgroundInGame|saveBattleHudDraft/);
  assert.doesNotMatch(battleGridEditor, /stageConfig\?\.stages/);
  assert.match(battleGridEditor, /farm-studio-battle-hud-bindings/);
  assert.match(battleGridEditor, /previewState\.stage === stage && previewState\.ready/);
  assert.match(battleGridEditor, /visibility: previewReady \? "visible" : "hidden"/);
  assert.match(battleGridEditor, /bge-frame-loading/);
});

test("an unconfigured stage explicitly identifies the calibration fallback instead of claiming saved geometry loaded", () => {
  assert.match(battleGridEditor, /hasSavedStageGrid = validateGridNodes\(payload\.controlPoints, COLUMNS, ROWS\)\.valid/);
  assert.match(battleGridEditor, /لا توجد شبكة مخصصة محفوظة لهذه المرحلة بعد/);
  assert.match(battleGridEditor, /عدّل الشبكة ثم احفظها لتصبح هي المعتمدة في اللعبة/);
});

test("the calibrated planting mesh stays hidden in gameplay and is available only as a Studio alignment aid", () => {
  const drawGrid = battleScene.match(/drawPlantingGrid\(\) \{([\s\S]*?)\n  \}/)?.[1] || "";
  assert.match(drawGrid, /this\.plantingGrid = this\.add\.graphics\(\)\.setDepth\(9\.6\)\.setVisible\(false\)/);
  assert.match(drawGrid, /this\.isStudioHudEditorPreview && wasVisible/);
  assert.match(drawGrid, /this\.plantingGrid\.fillStyle\([^\n]*0\.82\)/);
  assert.match(drawGrid, /lineStyle\(3\.2, 0xc8ff68, 0\.98\)/);
  assert.match(drawGrid, /this.gridNodes\[row\]\[col\]/);
  assert.match(drawGrid, /this.gridNodes\[row\]\[col \+ 1\]/);
  assert.match(drawGrid, /this.gridNodes\[row \+ 1\]\[col\]/);
  assert.match(drawGrid, /lineBetween\(/);
  assert.match(battleScene, /farm-studio-battle-hud-editor-grid/);
  assert.match(battleScene, /scene\.plantingGrid\?\.setVisible\(event\.data\.visible === true\)/);
  const preview = battleScene.match(/updatePlantingPreview\(pointer\) \{([\s\S]*?)\n  \}/)?.[1] || "";
  assert.doesNotMatch(preview, /if \(!this\.selectedPlant\) return/);
  assert.match(preview, /hasSelection/);
  assert.match(preview, /this\.plantingPreviewCell = \{ col, row, occupied, canPlant, hasSelection \}/);
});

test("trimmed Atlas plants use their visible-frame planting anchor while monsters retain bottom-center grounding", () => {
  assert.ok(battleScene.includes("this.add.sprite(0, 2, textureKey, idleFrame).setOrigin(0.5, 1).setScale(uniformScale)"));
  assert.ok(battleScene.includes("applyStudioPlantAtlasFrameAnchor(artwork, studioPlant)"));
  assert.ok(battleScene.includes('artwork.on("animationupdate", applyFrameAnchor)'));
  assert.ok(battleScene.includes(".setOrigin(0.5, 1).setFlipX(true)"));
  assert.ok(battleScene.includes("monster01Sprite.setScale(artworkScale)"));
});

test("monster sizePercent is applied once by the runtime profile before lane rendering", () => {
  const spawn = battleScene.slice(battleScene.indexOf("spawnMonster(spawnIndex"), battleScene.indexOf("spawnMonster(spawnIndex") + 12000);
  const profiles = read("../game/studio/monsterProfiles.mjs");
  assert.match(profiles, /widthScale:base\.widthScale\*custom\.widthScale\* \(Number\(combatConfig\?\.sizePercent\)\|\|100\)\/100/);
  assert.match(profiles, /heightScale:base\.heightScale\*custom\.heightScale\* \(Number\(combatConfig\?\.sizePercent\)\|\|100\)\/100/);
  assert.match(spawn, /const finalScaleX = profile\.widthScale/);
  assert.match(spawn, /const finalScaleY = profile\.heightScale/);
  assert.doesNotMatch(spawn, /gameScaleFactor|monsterScale \* profile\.(?:width|height)Scale/);
});

test("gameplay cell polygons and centers use the same live mesh geometry as Studio", () => {
  assert.match(battleScene, /import \{[^}]*gridCellCenter as getGridCellCenter, gridCellPolygon[^}]*\} from "\.\.\/studio\/battleGridMesh\.mjs"/);
  const polygonMethod = battleScene.match(/cellPolygon\(col, row\) \{([\s\S]*?)\n  \}/)?.[1] || "";
  const centerMethod = battleScene.match(/gridCellCenter\(col, row\) \{([\s\S]*?)\n  \}/)?.[1] || "";
  assert.match(polygonMethod, /return gridCellPolygon\(this\.gridNodes, col, row\)/);
  assert.match(centerMethod, /return getGridCellCenter\(this\.gridNodes, col, row\)/);
  assert.match(battleScene, /this\.gridNodes = validateGridNodes\(remoteGridNodes, COLUMNS, LANES\)\.valid/);
  assert.match(battleScene, /if \(this\.pointInPolygon\(x, y, this\.cellPolygon\(col, row\)\)\) return \{ col, row \}/);
});
