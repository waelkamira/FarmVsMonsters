import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import gridCalibration from "../game/data/farm-grid-calibration.json" with { type: "json" };

const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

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
  const lowerEdgeY = (nodes[2][3].y + nodes[2][4].y + nodes[3][3].y + nodes[3][4].y) / 4;
  assert.ok(Math.abs(centerY - lowerEdgeY) > 5, "test cell must distinguish its centroid from its lower edge");
});

test("imported Atlas plants and monsters are grounded by their bottom-center artwork anchor", () => {
  assert.match(battleScene, /setOrigin\(0\.5, 1\)\.setDisplaySize\(width, displayHeight\)/);
  assert.match(battleScene, /\.setOrigin\(0\.5, 1\)\.setFlipX\(true\)\.setScale\(0\.918\)/);
});

test("monster sizePercent is applied once when the runtime profile reaches the lane scale", () => {
  const spawn = battleScene.slice(battleScene.indexOf("spawnMonster(spawnIndex"), battleScene.indexOf("spawnMonster(spawnIndex") + 12000);
  assert.match(spawn, /finalScaleX = monsterScale \* profile\.widthScale \* 0\.72/);
  assert.match(spawn, /finalScaleY = monsterScale \* profile\.heightScale \* 0\.72/);
  assert.doesNotMatch(spawn, /gameScaleFactor/);
});
