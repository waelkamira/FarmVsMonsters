import test from "node:test";
import assert from "node:assert/strict";
import { parseAtlasImport, validateAtlasStudioData } from "../game/studio/atlasImporter.mjs";
import {
  createStudioAtlasAnimationDefinition,
  getStudioAtlasAnimationDefinitions
} from "../game/studio/atlasRuntime.mjs";
import { texturePackerFixture, customTrimmedFixture } from "./fixtures/atlas-animation-contract.mjs";

test("TexturePacker contract preserves independent named clips, duplicate references, order, durations, FPS and loop", () => {
  const parsed = parseAtlasImport(texturePackerFixture());
  assert.equal(parsed.format, "texturepacker-hash");
  assert.deepEqual(Object.keys(parsed.animations), ["idle", "attack", "victory"]);
  assert.deepEqual(parsed.animations.idle.frames.map((entry) => entry.frame), ["stand", "stand"]);
  assert.deepEqual(parsed.animations.attack.frames, [
    { frame: "stand", durationMs: 80 },
    { frame: "strike", durationMs: 95 },
    { frame: "recovery", durationMs: 170 }
  ]);
  assert.equal(parsed.animations.attack.fps, 12);
  assert.equal(parsed.animations.attack.loop, false);
  assert.deepEqual(parsed.animations.victory.frames, [
    { frame: "recovery", durationMs: 140 },
    { frame: "stand", durationMs: 220 }
  ]);
  assert.deepEqual(parsed.animations.victory.frameDurationsMs, [140, 220]);
  assert.deepEqual(parsed.frames[0].sourceSize, { w: 20, h: 24 });
  assert.deepEqual(parsed.frames[0].spriteSourceSize, { x: 4, y: 5, w: 12, h: 16 });
});

test("shared frame references across clips are valid and deleting one clip cannot mutate another", () => {
  const parsed = parseAtlasImport(texturePackerFixture());
  const before = structuredClone(parsed.animations);
  const next = structuredClone(parsed.animations);
  delete next.attack;
  assert.deepEqual(next.idle, before.idle);
  assert.deepEqual(next.victory, before.victory);
  assert.deepEqual(parsed.animations.attack.frames.map((entry) => entry.frame), ["stand", "strike", "recovery"]);
});

test("custom trimmed Atlas contract preserves logical dimensions, offsets and arbitrary state names", () => {
  const parsed = parseAtlasImport(customTrimmedFixture());
  assert.equal(parsed.format, "custom-trimmed-atlas-json");
  assert.deepEqual(parsed.animations.attack.frames.map((entry) => entry.frame), ["1", "0", "1"]);
  assert.deepEqual(parsed.animations.walk.frames.map((entry) => entry.frame), ["0", "1"]);
  assert.deepEqual(
    [parsed.frames[0].logicalWidth, parsed.frames[0].logicalHeight, parsed.frames[0].offsetX, parsed.frames[0].offsetY],
    [24, 24, 6, 4]
  );
});

test("server-side validation round-trip preserves authored clip definitions exactly", () => {
  const parsed = parseAtlasImport(texturePackerFixture());
  const validated = validateAtlasStudioData({
    atlasFrames: parsed.frames,
    atlasAnimations: parsed.animations,
    atlasFrameConfig: parsed.frameConfig
  });
  assert.deepEqual(validated.atlasAnimations, parsed.animations);
});

test("Phaser runtime definitions consume the same ordered references and per-frame timing", () => {
  const parsed = parseAtlasImport(texturePackerFixture());
  const asset = { atlasAnimations: parsed.animations, atlasFrameConfig: parsed.frameConfig };
  const attack = createStudioAtlasAnimationDefinition(asset, "atlas-test", "attack", "preview");
  assert.deepEqual(attack.frames.map(({ frame, duration }) => [frame, duration]), [
    ["stand", 80], ["strike", 95], ["recovery", 170]
  ]);
  assert.equal(attack.frameRate, 12);
  assert.equal(attack.repeat, 0);
  assert.equal(getStudioAtlasAnimationDefinitions(asset, "atlas-test", "preview").length, 3);
});

test("validator accepts string, frame, name, index and numeric references without losing clip order", () => {
  const parsed = parseAtlasImport(texturePackerFixture());
  const atlasAnimations = {
    string: { frames: ["stand", "strike"], fps: 10 },
    frame: { frames: [{ frame: "stand" }], fps: 10 },
    name: { frames: [{ name: "strike" }], fps: 10 },
    index: { frames: [{ index: 2 }], fps: 10 },
    numeric: { frames: [0], fps: 10 }
  };
  const validated = validateAtlasStudioData({
    atlasFrames: parsed.frames,
    atlasAnimations,
    atlasFrameConfig: parsed.frameConfig
  });
  assert.deepEqual({ ...validated.atlasAnimations }, atlasAnimations);
});

test("Phaser runtime accepts every frame-reference form validated for legacy asset revisions", () => {
  const atlasFrames = [{ name: "stand" }, { name: "strike" }, { name: "recovery" }];
  const asset = {
    atlasFrames,
    atlasFrameConfig: { fps: 10 },
    atlasAnimations: {
      stringRef: { frames: ["stand"], fps: 10, loop: true },
      namedRef: { frames: [{ name: "strike", durationMs: 120 }], fps: 10, loop: false },
      indexedRef: { frames: [{ index: 2 }], fps: 10, loop: false },
      numericRef: { frames: [0], fps: 10, loop: false },
      durationArray: { frames: ["stand", "strike"], frameDurationsMs: [60, 80], fps: 12, loop: false }
    }
  };
  assert.equal(createStudioAtlasAnimationDefinition(asset, "atlas-test", "stringRef", "preview").frames[0].frame, "stand");
  assert.deepEqual(
    createStudioAtlasAnimationDefinition(asset, "atlas-test", "namedRef", "preview").frames.map(({ frame, duration }) => [frame, duration]),
    [["strike", 120]]
  );
  assert.equal(createStudioAtlasAnimationDefinition(asset, "atlas-test", "indexedRef", "preview").frames[0].frame, "recovery");
  assert.equal(createStudioAtlasAnimationDefinition(asset, "atlas-test", "numericRef", "preview").frames[0].frame, "stand");
  assert.deepEqual(
    createStudioAtlasAnimationDefinition(asset, "atlas-test", "durationArray", "preview").frames.map(({ frame, duration }) => [frame, duration]),
    [["stand", 60], ["strike", 80]]
  );
});

test("invalid empty clips and missing frame references are rejected before persistence", () => {
  const parsed = parseAtlasImport(texturePackerFixture());
  assert.throws(() => validateAtlasStudioData({
    atlasFrames: parsed.frames,
    atlasAnimations: { ...parsed.animations, empty: { frames: [], fps: 10, loop: false } }
  }), /non-empty frames array/);
  assert.throws(() => validateAtlasStudioData({
    atlasFrames: parsed.frames,
    atlasAnimations: { broken: { frames: [{ frame: "not-present" }], fps: 10, loop: false } }
  }), /references missing frame/);
});
