import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const gridCalibration = JSON.parse(read("../game/data/farm-grid-calibration.json"));
const battleScene = read("../game/scenes/BattleScene.js");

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

test("trimmed Atlas plants use their visible-frame planting anchor while monsters retain bottom-center grounding", () => {
  assert.match(battleScene, /this\\.add\\.sprite\\(0, 2, textureKey, idleFrame\\)\\.setOrigin\\(0\\.5, 1\\)\\.setScale\\(uniformScale\\)/);
  assert.match(battleScene, /applyStudioPlantAtlasFrameAnchor\\(artwork, studioPlant\\)/);
  assert.match(battleScene, /artwork\\.on\\("animationupdate", applyFrameAnchor\\)/);
  assert.match(battleScene, /this\\.add\\.sprite\\(0, 0, customMonsterTexture, customMonsterIdleFrame\\)[\\s\\S]*?\\.setOrigin\\(0\\.5, 1\\)\\.setFlipX\\(true\\)/);
  assert.match(battleScene, /monster01Sprite\\.setScale\\(artworkScale\\)/);
});;

test("monster sizePercent is applied once when the runtime profile reaches the lane scale", () => {
  const spawn = battleScene.slice(battleScene.indexOf("spawnMonster(spawnIndex"), battleScene.indexOf("spawnMonster(spawnIndex") + 12000);
  assert.match(spawn, /finalScaleX = monsterScale \* profile\.widthScale/);
  assert.match(spawn, /finalScaleY = monsterScale \* profile\.heightScale/);
  assert.doesNotMatch(spawn, /gameScaleFactor/);
});
