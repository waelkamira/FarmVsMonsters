import test from "node:test";
import assert from "node:assert/strict";
import calibration from "../game/data/farm-grid-calibration.json" with { type: "json" };
import { cloneGridNodes, gridCellCenter, gridCellPolygon, resolveGridCellFromBoardCoordinates, validateGridNodes } from "../game/studio/battleGridMesh.mjs";

test("accepts the authored 8x5 freeform calibration mesh", () => {
  assert.deepEqual(validateGridNodes(calibration.grid.controlPoints), { valid: true, reason: "" });
});

test("rejects collapsed, reversed and non-finite grid points", () => {
  const collapsed = cloneGridNodes(calibration.grid.controlPoints);
  collapsed[2][3] = { ...collapsed[2][2] };
  assert.equal(validateGridNodes(collapsed).valid, false);
  const reversed = cloneGridNodes(calibration.grid.controlPoints);
  [reversed[2][2], reversed[2][3]] = [reversed[2][3], reversed[2][2]];
  assert.equal(validateGridNodes(reversed).valid, false);
  const invalid = cloneGridNodes(calibration.grid.controlPoints);
  invalid[1][1].x = Number.NaN;
  assert.equal(validateGridNodes(invalid).valid, false);
});

test("computes a finite centroid for a perspective cell", () => {
  const center = gridCellCenter(calibration.grid.controlPoints, 3, 2);
  assert.ok(Number.isFinite(center.x));
  assert.ok(Number.isFinite(center.y));
  assert.ok(center.x > 500 && center.x < 650);
  assert.ok(center.y > 400 && center.y < 480);
});

test("clones mesh coordinates without sharing point objects", () => {
  const copy = cloneGridNodes(calibration.grid.controlPoints);
  copy[0][0].x += 10;
  assert.notEqual(copy[0][0].x, calibration.grid.controlPoints[0][0].x);
});

test("derives every planting-cell quadrilateral from the current edited grid lines", () => {
  const nodes = cloneGridNodes(calibration.grid.controlPoints);
  nodes[2][3] = { x: nodes[2][3].x + 7, y: nodes[2][3].y + 11 };
  const polygon = gridCellPolygon(nodes, 2, 1);
  assert.deepEqual(polygon, [nodes[1][2], nodes[1][3], nodes[2][3], nodes[2][2]]);
  assert.equal(polygon[2].x, calibration.grid.controlPoints[2][3].x + 7);
  assert.equal(polygon[2].y, calibration.grid.controlPoints[2][3].y + 11);
  assert.equal(gridCellPolygon(nodes, 3, 1)[3], nodes[2][3]);
  assert.equal(gridCellPolygon(nodes, 2, 2)[1], nodes[2][3]);
});


test("combat grid-cell resolution follows normalized calibrated coordinates with stable boundary ownership", () => {
  assert.deepEqual(resolveGridCellFromBoardCoordinates({ u: 0.375, v: 0.6, inside: true }, 8, 5), {
    col: 3, row: 3, inside: true
  });
  assert.deepEqual(resolveGridCellFromBoardCoordinates({ u: 0.5, v: 0.4, inside: true }, 8, 5, { col: 3, row: 1 }), {
    col: 3, row: 1, inside: true
  }, "the previous cell is retained inside the shared-edge hysteresis band");
  assert.deepEqual(resolveGridCellFromBoardCoordinates({ u: 0.5004, v: 0.4, inside: true }, 8, 5, { col: 3, row: 1 }), {
    col: 3, row: 1, inside: true
  }, "sub-pixel movement inside the hysteresis band does not switch the combat cell");
  assert.deepEqual(resolveGridCellFromBoardCoordinates({ u: 0.501, v: 0.4, inside: true }, 8, 5, { col: 3, row: 1 }), {
    col: 4, row: 1, inside: true
  }, "the column changes after the anchor moves beyond the shared-edge hysteresis band");
  assert.deepEqual(resolveGridCellFromBoardCoordinates({ u: -0.2, v: 1.2, inside: false }, 8, 5), {
    col: 0, row: 4, inside: false
  }, "monsters outside the board are clamped to the nearest edge cell");
  assert.throws(() => resolveGridCellFromBoardCoordinates({ u: NaN, v: 0 }, 8, 5), /INVALID_GRID_BOARD_COORDINATES/);
});
