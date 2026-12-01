import test from "node:test";
import assert from "node:assert/strict";
import { isValidSpriteGrid, getSpriteFrameRectangles } from "../game/studio/spriteSheetGrid.mjs";

test("accepts a partially filled final sprite row", () => {
  assert.equal(isValidSpriteGrid(2, 4, 7), true);
  assert.equal(isValidSpriteGrid(3, 4, 9), true);
});

test("rejects a completely empty final row and invalid dimensions", () => {
  assert.equal(isValidSpriteGrid(3, 4, 8), false);
  assert.equal(isValidSpriteGrid(0, 4, 7), false);
  assert.equal(isValidSpriteGrid(2, 4, 0), false);
});

test("frame rectangles still cover exactly the configured grid cells", () => {
  const frames = getSpriteFrameRectangles(800, 400, 2, 4);
  assert.equal(frames.length, 8);
  assert.deepEqual(frames[6], { index: 6, x: 400, y: 200, width: 200, height: 200 });
});
