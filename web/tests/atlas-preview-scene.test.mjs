import test from "node:test";
import assert from "node:assert/strict";
import {
  createStudioAtlasPreviewScene,
  prepareStudioAtlasPreviewSource,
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
    addCanvas(key, canvas) {
      assert.equal(canvas.isFakeCanvas, true);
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
  scene.cameras = { main: { zoom: 1, center: null, setBackgroundColor() {}, centerOn(x, y) { this.center = { x, y }; }, setZoom(value) { this.zoom = value; } } };
  const sprite = {
    flipX: false, scale: 1, destroyed: false, listeners: new Map(),
    anims: {
      currentAnim: null, isPlaying: false, isPaused: false, timeScale: 1, progress: null, repeatCounter: 0, repeat: 0,
      stop() { this.isPlaying = false; this.isPaused = false; },
      setProgress(value) { this.progress = value; },
      setRepeat(value) { this.repeat = value; this.repeatCounter = value === -1 ? Number.MAX_VALUE : value; },
      pause() { this.isPaused = true; this.isPlaying = false; },
      resume() { this.isPaused = false; this.isPlaying = true; }
    },
    setOrigin(x, y) { this.origin = { x, y }; return this; },
    getBounds() { const x = this.position?.x ?? 0; const y = this.position?.y ?? 0; return { width: 200, height: 100, centerX: x, bottom: y + 50 }; },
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
    ellipse: () => ({ setPosition() { return this; }, setSize() { return this; } }),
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

test("rotated TexturePacker frames are unpacked into a Phaser-compatible canvas without changing logical offsets", () => {
  const calls = [];
  const canvas = {
    isFakeCanvas: true,
    width: 0,
    height: 0,
    getContext() {
      return {
        clearRect(...args) { calls.push(["clearRect", ...args]); },
        drawImage(...args) { calls.push(["drawImage", ...args]); },
        save() { calls.push(["save"]); },
        restore() { calls.push(["restore"]); },
        translate(...args) { calls.push(["translate", ...args]); },
        rotate(...args) { calls.push(["rotate", ...args]); }
      };
    }
  };
  const prepared = prepareStudioAtlasPreviewSource(fakeImage, frames, () => canvas);
  assert.equal(prepared.source, canvas);
  assert.deepEqual([canvas.width, canvas.height], [157, 128]);
  assert.equal(prepared.frames[2].rotated, false);
  assert.deepEqual(
    [prepared.frames[2].x, prepared.frames[2].y, prepared.frames[2].width, prepared.frames[2].height,
      prepared.frames[2].logicalWidth, prepared.frames[2].logicalHeight, prepared.frames[2].offsetX, prepared.frames[2].offsetY],
    [129, 0, 26, 18, 30, 24, 2, 3]
  );
  assert.ok(calls.some((call) => call[0] === "rotate" && call[1] === -Math.PI / 2));
  assert.ok(calls.some((call) => call[0] === "drawImage" && call[1] === fakeImage &&
    call[2] === 54 && call[3] === 0 && call[4] === 18 && call[5] === 26 &&
    call[8] === 18 && call[9] === 26));
});

test("Phaser frame registration preserves the Atlas logical trim box", () => {
  const records = new Map();
  const texture = {
    has(name) { return records.has(name); },
    add(name, sourceIndex, x, y, width, height) {
      const frame = { setTrim(...args) { this.trim = args; } };
      records.set(name, { x, y, width, height, frame });
      return frame;
    }
  };
  assert.equal(registerStudioAtlasPreviewFrames(texture, frames.slice(0, 2)), true);
  assert.deepEqual(records.get("0").frame.trim, [40, 50, 8, 6, 24, 36]);
  assert.deepEqual(records.get("1").frame.trim, [40, 50, 4, 5, 30, 40]);
});

test("non-rotated Atlas frames reuse the original image without creating a canvas", () => {
  const prepared = prepareStudioAtlasPreviewSource(fakeImage, frames.slice(0, 2), () => {
    throw new Error("Canvas should not be created for ordinary frames.");
  });
  assert.equal(prepared.source, fakeImage);
  assert.equal(prepared.frames.length, 2);
});

test("Phaser preview uses Runtime animation definitions, controls playback, seek, speed, flip, and zoom", () => {
  const Phaser = createFakePhaser();
  const callbacks = { ready: 0, errors: [], frames: [], completed: 0 };
  const PreviewScene = createStudioAtlasPreviewScene(Phaser, {
    asset, image: fakeImage, atlasFrames: frames, initialAnimations: animations,
    onReady: () => callbacks.ready++,
    onFrame: (name, index) => callbacks.frames.push([name, index]),
    onComplete: () => callbacks.completed++,
    onError: (error) => callbacks.errors.push(error),
    createCanvas: () => ({
      isFakeCanvas: true, width: 0, height: 0,
      getContext: () => ({
        clearRect() {}, drawImage() {}, save() {}, restore() {}, translate() {}, rotate() {}
      })
    })
  });
  const scene = new PreviewScene();
  const harness = createFakeSceneHarness(scene);
  scene.create();

  assert.equal(callbacks.ready, 1);
  assert.deepEqual(callbacks.errors, []);
  assert.equal(scene.sprite, harness.sprite);
  assert.deepEqual(harness.sprite.position, { x: STUDIO_ATLAS_PREVIEW_SIZE.width / 2, y: STUDIO_ATLAS_PREVIEW_SIZE.height / 2 });
  assert.deepEqual(harness.sprite.origin, { x: 0.5, y: 0.5 });
  assert.deepEqual(harness.frameRecords.get("0").trim, [40, 50, 8, 6, 24, 36]);
  assert.equal(harness.animationDefinitions.size, 2);
  assert.equal(scene.atlasFrames[2].rotated, false);
  assert.deepEqual([scene.atlasFrames[2].width, scene.atlasFrames[2].height], [26, 18]);
  assert.equal(harness.animationDefinitions.get("studio-atlas-preview-animation-M004-walk").frames[0].duration, 80);
  assert.equal(harness.animationDefinitions.get("studio-atlas-preview-animation-M004-walk").repeat, -1);
  assert.equal(harness.animationDefinitions.get("studio-atlas-preview-animation-M004-attack").repeat, 0);
  assert.deepEqual(STUDIO_ATLAS_PREVIEW_SIZE, { width: 960, height: 540 });

  const fittedScale = harness.sprite.scale;
  scene.setPreview({ animationName: "walk", playing: false, repeat: false, speed: 2, frameIndex: 1, flipX: true, zoom: 1.5, characterScale: 1.5, animations, seekToken: 1 });
  assert.equal(harness.sprite.scale, fittedScale * 1.5, "gameplay size scales the character independently from camera zoom");
  assert.equal(harness.sprite.anims.currentAnim.key, "studio-atlas-preview-animation-M004-walk");
  assert.equal(harness.sprite.anims.progress, 1);
  assert.equal(harness.sprite.anims.timeScale, 2);
  assert.equal(harness.sprite.flipX, true);
  assert.equal(scene.cameras.main.zoom, 1.5);
  assert.deepEqual(scene.cameras.main.center, { x: 480, y: 270 });
  assert.equal(harness.sprite.anims.isPaused, true);

  scene.setPreview({ animationName: "walk", playing: true, repeat: true, speed: 0.5, frameIndex: 1, flipX: false, zoom: 1, animations, seekToken: 1 });
  assert.equal(harness.sprite.scale, fittedScale, "default gameplay size restores the fitted preview scale");
  assert.equal(harness.sprite.anims.timeScale, 0.5);
  assert.equal(harness.sprite.anims.isPlaying, true);
  assert.equal(harness.sprite.anims.repeat, -1);
  assert.equal(harness.sprite.anims.repeatCounter, Number.MAX_VALUE);
  assert.equal(harness.sprite.flipX, false);
  assert.equal(scene.cameras.main.zoom, 1);

  const changedAnimations = { ...animations, walk: { ...animations.walk, fps: 18 } };
  scene.setPreview({ animationName: "walk", playing: false, repeat: false, speed: 1, frameIndex: 0, animations: changedAnimations, seekToken: 2 });
  assert.equal(harness.animationDefinitions.get("studio-atlas-preview-animation-M004-walk").frameRate, 18);
  assert.equal(harness.sprite.anims.progress, 0);
  assert.equal(harness.sprite.anims.repeat, 0);
  assert.equal(harness.sprite.anims.repeatCounter, 0);
  assert.equal(harness.sprite.anims.isPaused, true);

  harness.sprite.listeners.get("animationupdate")({ key: "walk" }, { index: 1 });
  harness.sprite.listeners.get("animationupdate")({ key: "walk" }, { index: 1 });
  harness.sprite.listeners.get("animationcomplete")();
  assert.deepEqual(callbacks.frames, [["walk", 1]], "duplicate Phaser notifications for the same frame must not be forwarded to React");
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
