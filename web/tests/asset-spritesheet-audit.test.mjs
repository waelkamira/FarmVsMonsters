import test from "node:test";
import assert from "node:assert/strict";
import { inspectSpritesheetFrameGrid } from "../scripts/asset-spritesheet-audit.mjs";

test("reports the exact grid and usable frame count for a complete spritesheet", () => {
  assert.deepEqual(inspectSpritesheetFrameGrid({
    key: "farmer-idle",
    url: "/assets/farmer-idle.png",
    type: "spritesheet",
    width: 1080,
    height: 720,
    frameConfig: { frameWidth: 360, frameHeight: 360 }
  }), {
    key: "farmer-idle",
    url: "/assets/farmer-idle.png",
    width: 1080,
    height: 720,
    frameWidth: 360,
    frameHeight: 360,
    margin: 0,
    spacing: 0,
    columns: 3,
    rows: 2,
    frameCount: 6,
    issues: []
  });
});

test("counts only complete frames in a partial grid", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "partial-sheet",
    url: "/assets/partial.png",
    type: "spritesheet",
    width: 1000,
    height: 720,
    frameConfig: { frameWidth: 360, frameHeight: 360 }
  });
  assert.equal(result.columns, 2);
  assert.equal(result.rows, 2);
  assert.equal(result.frameCount, 4);
  assert.deepEqual(result.issues, ["partial-frame-grid"]);
});

test("reports missing image dimensions for audit visibility", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "unknown-sheet",
    type: "spritesheet",
    frameConfig: { frameWidth: 32, frameHeight: 32 }
  });
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["missing-image-dimensions"]);
});

test("ignores non-spritesheet assets", () => {
  assert.equal(inspectSpritesheetFrameGrid({
    key: "radish",
    type: "image",
    width: 128,
    height: 128
  }), null);
});

test("reports an oversized frame without also reporting a partial grid", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "oversized-sheet",
    url: "/assets/oversized.png",
    type: "spritesheet",
    width: 200,
    height: 200,
    frameConfig: { frameWidth: 360, frameHeight: 360 }
  });
  assert.equal(result.columns, 0);
  assert.equal(result.rows, 0);
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["frame-exceeds-image"]);
});

test("honors margin and spacing when calculating the Phaser frame grid", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "spaced-sheet",
    type: "spritesheet",
    width: 336,
    height: 336,
    frameConfig: { frameWidth: 100, frameHeight: 100, margin: 10, spacing: 8 }
  });
  assert.equal(result.columns, 3);
  assert.equal(result.rows, 3);
  assert.equal(result.frameCount, 9);
  assert.equal(result.margin, 10);
  assert.equal(result.spacing, 8);
  assert.deepEqual(result.issues, []);
});

test("flags invalid margin or spacing instead of calculating a misleading grid", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "invalid-layout",
    type: "spritesheet",
    width: 320,
    height: 320,
    frameConfig: { frameWidth: 100, frameHeight: 100, margin: -1, spacing: 4 }
  });
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["invalid-frame-layout"]);
});

test("rejects fractional margin or spacing values", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "fractional-layout",
    type: "spritesheet",
    width: 336,
    height: 336,
    frameConfig: { frameWidth: 100, frameHeight: 100, margin: 10, spacing: 8.5 }
  });
  assert.equal(result.columns, 0);
  assert.equal(result.rows, 0);
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["invalid-frame-layout"]);
});

test("rejects unsafe integer frame geometry before grid arithmetic", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "unsafe-frame-layout",
    type: "spritesheet",
    width: Number.MAX_SAFE_INTEGER + 1,
    height: 320,
    frameConfig: { frameWidth: 100, frameHeight: 100, margin: 0, spacing: 0 }
  });
  assert.equal(result.columns, 0);
  assert.equal(result.rows, 0);
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["missing-image-dimensions"]);
});

test("rejects unsafe integer margin and spacing values", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "unsafe-layout",
    type: "spritesheet",
    width: 320,
    height: 320,
    frameConfig: { frameWidth: 100, frameHeight: 100, margin: 0, spacing: Number.MAX_SAFE_INTEGER + 1 }
  });
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["invalid-frame-layout"]);
});

test("rejects safe inputs whose derived grid arithmetic would exceed safe integer precision", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "overflowing-derived-layout",
    type: "spritesheet",
    width: Number.MAX_SAFE_INTEGER,
    height: 320,
    frameConfig: {
      frameWidth: 100,
      frameHeight: 100,
      margin: 0,
      spacing: 1
    }
  });
  assert.equal(result.columns, 0);
  assert.equal(result.rows, 0);
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["unsafe-frame-arithmetic"]);
});

test("rejects safe margin values when doubling the margin would overflow", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "overflowing-margin-layout",
    type: "spritesheet",
    width: 320,
    height: 320,
    frameConfig: {
      frameWidth: 100,
      frameHeight: 100,
      margin: Math.ceil(Number.MAX_SAFE_INTEGER / 2),
      spacing: 0
    }
  });
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["unsafe-frame-arithmetic"]);
});

test("rejects a frame count that exceeds the safe integer range", () => {
  const result = inspectSpritesheetFrameGrid({
    key: "overflowing-frame-count",
    type: "spritesheet",
    width: Number.MAX_SAFE_INTEGER,
    height: Number.MAX_SAFE_INTEGER,
    frameConfig: { frameWidth: 1, frameHeight: 1, margin: 0, spacing: 0 }
  });
  assert.equal(result.columns, 0);
  assert.equal(result.rows, 0);
  assert.equal(result.frameCount, 0);
  assert.deepEqual(result.issues, ["unsafe-frame-arithmetic"]);
});
