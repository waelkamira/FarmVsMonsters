import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildStudioAtlasAnimationRanges,
  buildStudioAtlasAnimationTimeline,
  drawStudioAtlasPreviewFrame,
  getStudioAtlasAnimationWarnings,
  getStudioAtlasPositionTimeMs,
  getStudioAtlasPreviewAnimation,
  getStudioAtlasPreviewFrame,
  getUnusedStudioAtlasFrames,
  moveStudioAtlasTimelinePosition,
  rebuildStudioAtlasAnimations
} from "../game/studio/atlasPreview.mjs";
import { createStudioMonsterProfile, resolveStudioMonsterRuntimeProfile } from "../game/studio/monsterProfiles.mjs";

const editor = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("atlas monster preview chooses the first idle animation frame and falls back to the first atlas frame", () => {
  const frames = [
    { name: "0", index: 0 },
    { name: "8", index: 1 },
    { name: "12", index: 2 }
  ];

  assert.equal(getStudioAtlasPreviewFrame({
    atlasFrames: frames,
    atlasAnimations: { walk: { frames: [{ frame: "8" }] }, idle: { frames: [{ frame: "12" }] } }
  }), frames[2]);
  assert.equal(getStudioAtlasPreviewFrame({ atlasFrames: frames, atlasAnimations: {} }), frames[0]);
  assert.equal(getStudioAtlasPreviewFrame({ atlasFrames: [] }), null);
});

test("atlas monster preview crops the source rectangle into its logical frame at the authored offset", () => {
  const calls = [];
  const context = {
    canvas: {},
    clearRect(...args) { calls.push(["clearRect", ...args]); },
    drawImage(...args) { calls.push(["drawImage", ...args]); }
  };
  const image = { naturalWidth: 100, naturalHeight: 80 };
  const frame = {
    x: 30, y: 20, width: 14, height: 18,
    logicalWidth: 40, logicalHeight: 32, offsetX: 9, offsetY: 6
  };

  assert.equal(drawStudioAtlasPreviewFrame(context, image, frame), true);
  assert.equal(context.canvas.width, 40);
  assert.equal(context.canvas.height, 32);
  assert.deepEqual(calls, [
    ["clearRect", 0, 0, 40, 32],
    ["drawImage", image, 30, 20, 14, 18, 9, 6, 14, 18]
  ]);
  assert.equal(drawStudioAtlasPreviewFrame(context, image, { ...frame, offsetX: 28 }), false);
});

test("atlas animation preview preserves arbitrary names, ordered duplicate references, FPS, and frame durations", () => {
  const asset = {
    atlasFrames: [{ index: 0 }, { index: 2 }],
    atlasFrameConfig: { fps: 12 },
    atlasAnimations: {
      victory: {
        frames: [{ frame: "2", durationMs: 80 }, { frame: "0" }, { frame: "2" }],
        frameDurationsMs: [null, 40, 120],
        loop: false
      }
    }
  };

  const animation = getStudioAtlasPreviewAnimation(asset, "victory");

  assert.equal(animation.name, "victory");
  assert.deepEqual(animation.frames.map(({ frame }) => frame.index), [2, 0, 2]);
  assert.deepEqual(animation.frames.map(({ durationMs }) => durationMs), [80, 40, 120]);
  assert.equal(animation.fps, 12);
  assert.equal(animation.loop, false);
});

test("atlas animation timeline rebuild retains duplicate references and individual timing", () => {
  const animations = {
    walk: { frames: [{ frame: "0" }, { frame: "1" }], fps: 12, loop: true },
    attack: {
      frames: [{ frame: "2" }, { frame: "2" }, { frame: "1" }],
      frameDurationsMs: [80, 120, 60],
      fps: 12,
      loop: false
    }
  };
  const timeline = buildStudioAtlasAnimationTimeline(animations);
  const ranges = buildStudioAtlasAnimationRanges(animations);
  ranges.attack = { start: 2, end: 4 };

  const rebuilt = rebuildStudioAtlasAnimations(animations, ranges, timeline);

  assert.deepEqual(rebuilt.attack.frames, [{ frame: "2" }, { frame: "2" }, { frame: "1" }]);
  assert.deepEqual(rebuilt.attack.frameDurationsMs, [80, 120, 60]);
  assert.equal(rebuilt.attack.loop, false);
  assert.equal(rebuilt.attack.fps, 12);
  assert.equal(getStudioAtlasPositionTimeMs(rebuilt.attack, 2, 12), 200);
  assert.equal(getStudioAtlasPositionTimeMs({ frames: [{ frame: "0" }, { frame: "1" }] }, 1, 12), 1000 / 12);
});

test("atlas timeline steps one position in either direction and wraps within the selected clip", () => {
  assert.equal(moveStudioAtlasTimelinePosition(2, 1, 1, 3), 3);
  assert.equal(moveStudioAtlasTimelinePosition(2, -1, 1, 3), 1);
  assert.equal(moveStudioAtlasTimelinePosition(3, 1, 1, 3), 1);
  assert.equal(moveStudioAtlasTimelinePosition(1, -1, 1, 3), 3);
});

test("atlas editor reports empty clips, hit positions outside attack, and large animation transitions", () => {
  const atlasFrames = [
    { name: "0", index: 0, width: 10, height: 12, offsetX: 0, offsetY: 0 },
    { name: "1", index: 1, width: 30, height: 12, offsetX: 12, offsetY: 0 },
    { name: "2", index: 2, width: 12, height: 12, offsetX: 0, offsetY: 0 }
  ];
  const atlasAnimations = {
    walk: { frames: [{ frame: "0" }] },
    attack: { frames: [{ frame: "2" }, { frame: "1" }] },
    hurt: { frames: [{ frame: "0" }, { frame: "1" }] },
    empty: { frames: [{ frame: "0" }] }
  };
  const ranges = buildStudioAtlasAnimationRanges(atlasAnimations);
  const timeline = buildStudioAtlasAnimationTimeline(atlasAnimations);
  ranges.empty = { start: 4, end: 3 };
  const warnings = getStudioAtlasAnimationWarnings({
    atlasFrames,
    atlasAnimations,
    atlasCombat: { hitFrame: 2 },
    ranges,
    timeline
  });

  assert.ok(warnings.some((warning) => warning.code === "empty-animation" && warning.animationName === "empty"));
  assert.ok(warnings.some((warning) => warning.code === "hit-frame-out-of-range" && warning.frameCount === 2));
  assert.ok(warnings.some((warning) => warning.code === "transition-to-walk-difference" && warning.animationName === "attack"));
  assert.deepEqual(
    getUnusedStudioAtlasFrames(atlasFrames, { walk: { frames: [{ frame: "0" }] } }).map((frame) => frame.name),
    ["1", "2"]
  );
});

test("atlas preview uses the available walk clip as idle when no idle clip exists", () => {
  const animation = getStudioAtlasPreviewAnimation({
    atlasFrames: [{ index: 0 }],
    atlasAnimations: { walk: { frames: [0], fps: 12 } }
  }, "idle");

  assert.equal(animation.name, "walk");
  assert.equal(animation.frames.length, 1);
});

test("atlas animation canvas aligns different cropped frames in a shared logical box", () => {
  const calls = [];
  const context = {
    canvas: {},
    clearRect(...args) { calls.push(["clearRect", ...args]); },
    drawImage(...args) { calls.push(["drawImage", ...args]); }
  };
  const image = { naturalWidth: 100, naturalHeight: 80 };
  const frame = {
    x: 8, y: 12, width: 10, height: 14,
    logicalWidth: 24, logicalHeight: 24, offsetX: 4, offsetY: 7
  };

  assert.equal(drawStudioAtlasPreviewFrame(context, image, frame, { width: 40, height: 40 }), true);
  assert.deepEqual(calls[1], ["drawImage", image, 8, 12, 10, 14, 12, 23, 10, 14]);
});

test("monster size control is passed to the preview and applied by the runtime profile", () => {
  assert.match(editor, /updateMonsterScale\(value\).*widthScale:value,heightScale:value/);
  assert.match(editor, /sizeScale=\{monsterProfile\.widthScale\}/);
  assert.match(battleScene, /const finalScaleX = monsterScale \* profile\.widthScale/);
  assert.match(battleScene, /const finalScaleY = monsterScale \* profile\.heightScale/);
  const scaled = resolveStudioMonsterRuntimeProfile(
    { hp: 100, maxHp: 100, speed: 10, plantDamage: 5, attackIntervalMs: 1000, widthScale: 1, heightScale: 1 },
    createStudioMonsterProfile({ widthScale: 1.5, heightScale: 1.5 })
  );
  assert.equal(scaled.widthScale, 1.5);
  assert.equal(scaled.heightScale, 1.5);
});
