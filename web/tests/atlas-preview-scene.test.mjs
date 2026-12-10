import test from "node:test";
import assert from "node:assert/strict";
import {
  createStudioAtlasPreviewScene,
  registerStudioAtlasPreviewFrames,
  STUDIO_ATLAS_PREVIEW_SIZE
} from "../game/studio/atlasPreviewScene.mjs";

function createFakePhaser() {
  class Scene {
    constructor(config) { this.sceneConfig = config; }
  }
  return { Scene };
}

function createFakeSceneHarness(scene) {
  const frameRecords = new Map();
  const textures = new Map();
  const texture = {
    has: (name) => frameRecords.has(String(name)),
    add(name, sourceIndex, x, y, width, height) {
      const record = {
        name: String(name), sourceIndex, x, y, width, height, rotation: 0, trim: null,
        setRotation(value) { this.rotation = value; },
        setTrim(...value) { this.trim = value; }
      };
      frameRecords.set(String(name), record);
      return record;
    }
  };
  textures.set("atlas-image", texture);
  scene.textures = {
    addImage(key, image) {
      assert.equal(image, fakeImage);
      textures.set(key, texture);
      return texture;
    },
    get: (key) => textures.get(key),
    exists: (key) => textures.has(key),
    remove: (key) => textures.delete(key)
  };
  const animationDefinitions = new Map();
  scene.anims = {
    exists: (key) => animationDefinitions.has(key),
    create: (definition) => animationDefinitions.set(definition.key, definition),
    remove: (key) => animationDefinitions.delete(key)
  };
  const emitted = [];
  scene.events = { emit: (...args) => emitted.push(args) };
  scene.cameras = { main: { zoom: 1, setBackgroundColor() {}, setZoom(value) { this.zoom = value; } } };
  const sprite = {
    flipX: false, scale: 1, destroyed: false, listeners: new Map(),
    anims: {
      currentAnim: null, isPlaying: false, isPaused: false, timeScale: 1, progress: null,
      stop() { this.isPlaying = false; this.isPaused = false; },
      setProgress(value) { this.progress = value; },
      pause() { this.isPaused = true; this.isPlaying = false; },
      resume() { this.isPaused = false; this.isPlaying = true; }
    },
    setOrigin() { return this; },
    setScale(value) { this.scale = value; return this; },
    setFlipX(value) { this.flipX = value; return this; },
    on(name, callback) { this.listeners.set(name, callback); return this; },
    play(key) {
      this.anims.currentAnim = { key };
      this.anims.isPlaying = true;
      this.anims.isPaused = false;
      return this;
    },
    destroy() { this.destroyed = true; }
  };
  scene.add = {
    ellipse: () => ({}),
    sprite: (x, y, key, frame) => { sprite.position = { x, y }; sprite.textureKey = key; sprite.frameName = frame; return sprite; }
  };
  return { frameRecords, animationDefinitions, sprite, emitted, textures };
}

const fakeImage = { width: 128, height: 128 };
const frames = [
  { name: "0", index: 0, x: 0, y: 0, width: 24, height: 36, logicalWidth: 40, logicalHeight: 50, offsetX: 8, offsetY: 6, trimmed: true },
  { name: "1", index: 1, x: 24, y: 0, width: 30, height: 40, logicalWidth: 40, logicalHeight: 50, offsetX: 4, offsetY: 5, trimmed: true },
  { name: "rotated", index: 2, x: 54, y: 0, width: 18, height: 26, logicalWidth: 30, logicalHeight: 24, offsetX: 2, offsetY: 3, rotated: true, trimmed: true }
];
const animations = {
  walk: { frames: [{ frame: "0", durationMs: 80 }, { frame: "1", durationMs: 160 }], fps: 12, loop: true },
  attack: { frames: [{ frame: "1", durationMs: 120 }], fps: 8, loop: false }
};
const asset = { id: "M004", atlasFormat: "custom-trimmed-atlas-json", atlasFrameConfig: { fps: 10 }, atlasAnimations: animations };

test("Phaser preview registers trimmed and rotated Atlas frames with logical source geometry", () => {
  const texture = {
    records: new Map(),
    has(name) { return this.records.has(name); },
    add(name, sourceIndex, x, y, width, height) {
      const frame = { setTrim(...args) { this.trim = args; }, setRotation(value) { this.rotation = value; } };
      this.records.set(name, { x, y, width, height, frame });
      return frame;
    }
  };
  assert.equal(registerStudioAtlasPreviewFrames(texture, frames), true);
  assert.deepEqual(texture.records.get("0").frame.trim, [40, 50, 8, 6, 24, 36]);
  assert.deepEqual(texture.records.get("rotated").frame.trim, [30, 24, 2, 3, 26, 18]);
  assert.equal(texture.records.get("rotated").frame.rotation, 1);
});

test("Phaser preview uses Runtime animation definitions, controls playback, seek, speed, flip, and zoom", () => {
  const Phaser = createFakePhaser();
  const callbacks = { ready: 0, errors: [], frames: [], completed: 0 };
  const PreviewScene = createStudioAtlasPreviewScene(Phaser, {
    asset, image: fakeImage, atlasFrames: frames, initialAnimations: animations,
    onReady: () => callbacks.ready++,
    onFrame: (name, index) => callbacks.frames.push([name, index]),
    onComplete: () => callbacks.completed++,
    onError: (error) => callbacks.errors.push(error)
  });
  const scene = new PreviewScene();
  const harness = createFakeSceneHarness(scene);
  scene.create();

  assert.equal(callbacks.ready, 1);
  assert.deepEqual(callbacks.errors, []);
  assert.equal(scene.sprite, harness.sprite);
  assert.equal(harness.animationDefinitions.size, 2);
  assert.equal(harness.animationDefinitions.get("studio-atlas-preview-animation-M004-walk").frames[0].duration, 80);
  assert.equal(harness.animationDefinitions.get("studio-atlas-preview-animation-M004-walk").repeat, -1);
  assert.equal(harness.animationDefinitions.get("studio-atlas-preview-animation-M004-attack").repeat, 0);
  assert.deepEqual(STUDIO_ATLAS_PREVIEW_SIZE, { width: 960, height: 540 });

  scene.setPreview({ animationName: "walk", playing: false, speed: 2, frameIndex: 1, flipX: true, zoom: 1.5, animations, seekToken: 1 });
  assert.equal(harness.sprite.anims.currentAnim.key, "studio-atlas-preview-animation-M004-walk");
  assert.equal(harness.sprite.anims.progress, 1);
  assert.equal(harness.sprite.anims.timeScale, 2);
  assert.equal(harness.sprite.flipX, true);
  assert.equal(scene.cameras.main.zoom, 1.5);
  assert.equal(harness.sprite.anims.isPaused, true);

  scene.setPreview({ animationName: "walk", playing: true, speed: 0.5, frameIndex: 1, flipX: false, zoom: 1, animations, seekToken: 1 });
  assert.equal(harness.sprite.anims.timeScale, 0.5);
  assert.equal(harness.sprite.anims.isPlaying, true);
  assert.equal(harness.sprite.flipX, false);
  assert.equal(scene.cameras.main.zoom, 1);

  const changedAnimations = { ...animations, walk: { ...animations.walk, fps: 18 } };
  scene.setPreview({ animationName: "walk", playing: false, speed: 1, frameIndex: 0, animations: changedAnimations, seekToken: 2 });
  assert.equal(harness.animationDefinitions.get("studio-atlas-preview-animation-M004-walk").frameRate, 18);
  assert.equal(harness.sprite.anims.progress, 0);
  assert.equal(harness.sprite.anims.isPaused, true);

  harness.sprite.listeners.get("animationupdate")({ key: "walk" }, { index: 1 });
  harness.sprite.listeners.get("animationcomplete")();
  assert.deepEqual(callbacks.frames, [["walk", 1]]);
  assert.equal(callbacks.completed, 1);

  scene.shutdown();
  assert.equal(harness.sprite.destroyed, true);
  assert.equal(harness.textures.has("studio-atlas-preview-texture-M004"), false);
  assert.equal(harness.animationDefinitions.size, 0);
});

test("Phaser preview rejects invalid Atlas trim geometry instead of silently drawing a corrupt frame", () => {
  const texture = { add: () => ({ setTrim() {}, setRotation() {} }), has: () => false };
  assert.throws(() => registerStudioAtlasPreviewFrames(texture, [
    { name: "bad", x: 0, y: 0, width: 20, height: 20, logicalWidth: 10, logicalHeight: 10, offsetX: 0, offsetY: 0 }
  ]), /invalid trim geometry/);
});
