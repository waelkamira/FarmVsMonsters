import test from "node:test";
import assert from "node:assert/strict";
import { getSpriteFrameRectangles, getSpriteSheetDivisibilityWarning, inferSpriteGrid, isValidSpriteGrid, resolveSpriteThumbnailGrid } from "../game/studio/spriteSheetGrid.mjs";
import { validateCharacterStateAnimation } from "../game/studio/characterStateAnimations.mjs";
import { convertFxKitProfileToSkeletalRig } from "../game/studio/fxKitAdapter.mjs";

test("existing exact grids are still inferred the same way", () => {
  assert.deepEqual(inferSpriteGrid(900, 900, 9), { rows: 3, columns: 3 });
  assert.deepEqual(inferSpriteGrid(2400, 100, 24), { rows: 1, columns: 24 });
  assert.deepEqual(inferSpriteGrid(512, 256, 1), { rows: 1, columns: 1 });
  assert.throws(() => inferSpriteGrid(100, 100, 25), /between 1 and 24/);
});
test("frame counts that are not divisible get a padded grid with no empty row", () => {
  assert.deepEqual(inferSpriteGrid(700, 100, 7), { rows: 1, columns: 7 });
  const grid = inferSpriteGrid(400, 200, 7);
  assert.ok(isValidSpriteGrid(grid.rows, grid.columns, 7));
  assert.deepEqual(grid, { rows: 2, columns: 4 });
  const prime = inferSpriteGrid(500, 500, 13);
  assert.ok(isValidSpriteGrid(prime.rows, prime.columns, 13));
  assert.ok(prime.rows > 1, "a 13-frame square sheet should not be one long strip");
});
test("grid validity: last row may be partial, empty rows and too few cells are rejected", () => {
  assert.equal(isValidSpriteGrid(2, 4, 7), true);
  assert.equal(isValidSpriteGrid(2, 4, 8), true);
  assert.equal(isValidSpriteGrid(3, 4, 7), false);
  assert.equal(isValidSpriteGrid(2, 3, 7), false);
});
test("thumbnail grid keeps an authored partial grid instead of guessing a square", () => {
  assert.deepEqual(resolveSpriteThumbnailGrid(7, 2, 4), { rows: 2, columns: 4 });
  assert.deepEqual(resolveSpriteThumbnailGrid(9, 3, 3), { rows: 3, columns: 3 });
  assert.deepEqual(resolveSpriteThumbnailGrid(7, 1, 3), { rows: 3, columns: 3 });
});
test("divisibility warning reports uneven sheets", () => {
  assert.equal(getSpriteSheetDivisibilityWarning(900, 900, 3, 3), null);
  assert.match(getSpriteSheetDivisibilityWarning(1001, 900, 3, 3), /العرض/);
  assert.equal(getSpriteFrameRectangles(1001, 701, 3, 3).length, 9);
});
test("character state sheets accept a partial last row but reject empty rows and mismatches", () => {
  const state = { stateId: "burn", path: "/assets/monsters/states/x.png", rows: 2, columns: 4, frameCount: 7, fps: 12 };
  assert.equal(validateCharacterStateAnimation(state).valid, true);
  assert.equal(validateCharacterStateAnimation({ ...state, rows: 3 }).valid, false);
  assert.equal(validateCharacterStateAnimation({ ...state, rows: 1, columns: 3, frameCount: 6 }).valid, false);
});
test("FX adapter loops stay seamless with shake enabled and long muzzles are accepted", () => {
  const rig = convertFxKitProfileToSkeletalRig({ partAssetId: "p-1", canvas: { width: 240, height: 300 }, profile: { move: { shake: 4, bob: .05, tilt: 6 } } });
  for (const id of ["idle", "move"]) {
    const keys = rig.clips.find((clip) => clip.id === id).tracks[0].keyframes;
    for (const field of ["x", "y", "rotation", "scaleX", "scaleY"]) assert.ok(Math.abs(keys[0][field] - keys.at(-1)[field]) < 1e-6, id + "." + field);
  }
  assert.doesNotThrow(() => convertFxKitProfileToSkeletalRig({ partAssetId: "p-1", canvas: { width: 240, height: 300 }, muzzle: { x: 300, y: 90 } }));
});
