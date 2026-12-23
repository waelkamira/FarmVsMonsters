import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PhaserAssetManager } from "../game/services/assetManager.mjs";

function createScene(game = {}, sharedTextures = null, options = {}) {
  const loader = new EventEmitter();
  loader.queue = [];
  loader.failKeys = new Set(options.failKeys || []);
  loader.startCount = 0;
  loader.isLoading = () => false;
  loader.image = (key, url) => loader.queue.push({ key, url, type: "image" });
  loader.audio = (key, url) => loader.queue.push({ key, url, type: "audio" });
  loader.svg = (key, url) => loader.queue.push({ key, url, type: "svg" });
  loader.spritesheet = (key, url, frameConfig) => loader.queue.push({ key, url, type: "spritesheet", frameConfig });
  const textures = sharedTextures || {
    keys: new Set(),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const audioKeys = new Set();
  const scene = {
    game,
    load: loader,
    textures,
    cache: {
      audio: {
        exists(key) { return audioKeys.has(key); },
        remove(key) { audioKeys.delete(key); }
      }
    }
  };
  loader.start = () => {
    loader.startCount += 1;
    const complete = () => {
      for (const file of loader.queue.splice(0)) {
        if (loader.failKeys.has(file.key)) {
          loader.emit("loaderror", { key: file.key });
          continue;
        }
        if (file.type === "audio") audioKeys.add(file.key);
        else scene.textures.keys.add(file.key);
        loader.emit("filecomplete", file.key);
      }
      loader.emit("progress", 1);
      loader.emit("complete");
    };
    if (options.deferStart) loader.completePending = complete;
    else complete();
  };
  return scene;
}

test("validates an entire manifest group before queueing any asset", async () => {
  const cases = [
    { entries: [{ key: "valid", url: "/assets/valid.png" }, { key: "", url: "/assets/empty.png" }], pattern: /key must be a non-empty string/ },
    { entries: [{ key: "missing-url", url: " " }], pattern: /url must be a non-empty string/ },
    { entries: [{ key: "unknown", url: "/assets/unknown.bin", type: "video" }], pattern: /unsupported type/ },
    { entries: [{ key: "bad-sheet", url: "/assets/sheet.png", type: "spritesheet", frameConfig: { frameWidth: 0, frameHeight: 32 } }], pattern: /frameWidth and frameHeight/ },
    { entries: [{ key: "duplicate", url: "/assets/a.png" }, { key: "duplicate", url: "/assets/b.png" }], pattern: /Duplicate asset key/ }
  ];

  for (const [index, scenario] of cases.entries()) {
    const scene = createScene();
    const manager = new PhaserAssetManager(scene, {
      manifest: { groups: { invalid: scenario.entries } }
    });
    await assert.rejects(manager.loadGroup("invalid"), scenario.pattern, `case ${index + 1}`);
    assert.equal(scene.load.startCount, 0, `case ${index + 1} must fail before loading`);
    assert.deepEqual(manager.getStats().activeGroups, []);
    assert.equal(manager.getStats().referencedAssets, 0);
    manager.destroy();
  }
});

test("loads SVG entries through Phaser's SVG loader instead of the image loader", async () => {
  const scene = createScene();
  let svgCalls = 0;
  let imageCalls = 0;
  const originalSvg = scene.load.svg;
  const originalImage = scene.load.image;
  scene.load.svg = (key, url) => { svgCalls += 1; originalSvg(key, url); };
  scene.load.image = (key, url) => { imageCalls += 1; originalImage(key, url); };
  const manager = new PhaserAssetManager(scene, {
    manifest: { groups: { icons: [{ key: "leaf-icon", url: "/assets/leaf.svg", type: "svg" }] } }
  });

  await manager.loadGroup("icons");
  assert.equal(svgCalls, 1);
  assert.equal(imageCalls, 0);
  assert.equal(scene.textures.exists("leaf-icon"), true);
  manager.destroy();
});

test("rejects SVG groups before loading when the Phaser SVG loader is unavailable", async () => {
  const scene = createScene();
  delete scene.load.svg;
  const manager = new PhaserAssetManager(scene, {
    manifest: { groups: { icons: [{ key: "leaf-icon", url: "/assets/leaf.svg", type: "svg" }] } }
  });

  await assert.rejects(manager.loadGroup("icons"), /does not support "svg" assets/);
  assert.equal(scene.load.startCount, 0);
  assert.deepEqual(manager.getStats().activeGroups, []);
  manager.destroy();
});

test("loads a manifest group once and skips already cached textures", async () => {
  const scene = createScene();
  const manager = new PhaserAssetManager(scene, {
    manifest: { groups: { plants: [{ key: "radish", url: "/assets/plants/radish.png", type: "image" }] } }
  });

  const first = await manager.loadGroup("plants");
  const second = await manager.loadGroup("plants");

  assert.deepEqual(first, { group: "plants", loaded: 1, skipped: 0 });
  assert.deepEqual(second, { group: "plants", loaded: 0, skipped: 1 });
  assert.equal(scene.textures.exists("radish"), true);
  assert.equal(manager.getStats().referencedAssets, 1);
  manager.destroy();
});

test("releaseGroup removes only manager-owned textures after final release", async () => {
  const scene = createScene();
  const manager = new PhaserAssetManager(scene, {
    manifest: { groups: { ui: [{ key: "pause", url: "/assets/ui/pause.png", type: "image" }] } }
  });

  await manager.loadGroup("ui");
  manager.releaseGroup("ui");

  assert.equal(scene.textures.exists("pause"), false);
  assert.equal(manager.getStats().referencedAssets, 0);
  manager.destroy();
});

test("does not remove textures that were already present before manager loading", async () => {
  const scene = createScene();
  scene.textures.keys.add("shared");
  const manager = new PhaserAssetManager(scene, {
    manifest: { groups: { shared: [{ key: "shared", url: "/assets/shared.png", type: "image" }] } }
  });

  await manager.loadGroup("shared");
  manager.releaseGroup("shared");

  assert.equal(scene.textures.exists("shared"), true);
  manager.destroy();
});

test("requires frame metadata for spritesheets", async () => {
  const scene = createScene();
  const manager = new PhaserAssetManager(scene, {
    manifest: { groups: { animations: [{ key: "run", url: "/assets/run.png", type: "spritesheet" }] } }
  });

  await assert.rejects(manager.loadGroup("animations"), /frameWidth and frameHeight must be positive numbers/);
  manager.destroy();
});

test("keeps a texture alive while another scene manager still references it", async () => {
  const game = {};
  const textures = {
    keys: new Set(),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const manifest = { groups: { shared: [{ key: "farm-ui", url: "/assets/ui/farm.png", type: "image" }] } };
  const firstScene = createScene(game, textures);
  const secondScene = createScene(game, textures);
  const firstManager = new PhaserAssetManager(firstScene, { manifest });
  const secondManager = new PhaserAssetManager(secondScene, { manifest });

  await firstManager.loadGroup("shared");
  await secondManager.loadGroup("shared");
  firstManager.releaseGroup("shared");
  assert.equal(textures.exists("farm-ui"), true);
  secondManager.releaseGroup("shared");
  assert.equal(textures.exists("farm-ui"), false);

  firstManager.destroy();
  secondManager.destroy();
});

 
test("destroy removes loader observers and is safe to call more than once", () => {
  const scene = createScene();
  const manager = new PhaserAssetManager(scene);
  for (const event of ["progress", "filecomplete", "loaderror", "complete"]) {
    assert.equal(scene.load.listenerCount(event), 1);
  }

  manager.destroy();
  for (const event of ["progress", "filecomplete", "loaderror", "complete"]) {
    assert.equal(scene.load.listenerCount(event), 0);
  }
  manager.destroy();
  assert.equal(scene.load.listenerCount("progress"), 0);
});


test("rolls back successful siblings after a partial group failure and allows retry", async () => {
  const scene = createScene({}, null, { failKeys: ["broken"] });
  const manager = new PhaserAssetManager(scene, {
    manifest: {
      groups: {
        optional: [
          { key: "good", url: "/assets/good.png", type: "image" },
          { key: "broken", url: "/assets/broken.png", type: "image" }
        ]
      }
    }
  });

  await assert.rejects(manager.loadGroup("optional"), (error) => {
    assert.match(error.message, /broken/);
    assert.deepEqual(error.failedKeys, ["broken"]);
    return true;
  });
  assert.equal(scene.textures.exists("good"), false);
  assert.equal(scene.textures.exists("broken"), false);
  assert.deepEqual(manager.getStats().activeGroups, []);
  assert.equal(manager.getStats().referencedAssets, 0);

  scene.load.failKeys.clear();
  const retry = await manager.loadGroup("optional");
  assert.deepEqual(retry, { group: "optional", loaded: 2, skipped: 0 });
  assert.equal(scene.textures.exists("good"), true);
  assert.equal(scene.textures.exists("broken"), true);
  manager.destroy();
});

test("serializes concurrent managers that share a Phaser Game cache", async () => {
  const game = {};
  const textures = {
    keys: new Set(),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const manifest = {
    groups: { shared: [{ key: "shared-ui", url: "/assets/shared-ui.png", type: "image" }] }
  };
  const firstScene = createScene(game, textures);
  const secondScene = createScene(game, textures);
  const firstManager = new PhaserAssetManager(firstScene, { manifest });
  const secondManager = new PhaserAssetManager(secondScene, { manifest });

  const results = await Promise.all([
    firstManager.loadGroup("shared"),
    secondManager.loadGroup("shared")
  ]);
  assert.equal(results[0].loaded + results[1].loaded, 1);
  assert.equal(firstScene.load.startCount + secondScene.load.startCount, 1);

  firstManager.releaseGroup("shared");
  assert.equal(textures.exists("shared-ui"), true);
  secondManager.releaseGroup("shared");
  assert.equal(textures.exists("shared-ui"), false);
  firstManager.destroy();
  secondManager.destroy();
});

test("destroy during a load waits for completion and rolls back newly loaded assets", async () => {
  const scene = createScene({}, null, { deferStart: true });
  const manager = new PhaserAssetManager(scene, {
    manifest: {
      groups: {
        pending: [{ key: "late-texture", url: "/assets/late.png", type: "image" }]
      }
    }
  });

  const pendingLoad = manager.loadGroup("pending");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(typeof scene.load.completePending, "function");

  manager.destroy();
  scene.load.completePending();
  await assert.rejects(pendingLoad, /Asset manager has been destroyed/);
  assert.equal(scene.textures.exists("late-texture"), false);
  assert.equal(manager.getStats().referencedAssets, 0);
  assert.equal(manager.scene, null);
});


test("releasing an absent audio key never removes a same-named texture", async () => {
  const scene = createScene();
  // Phaser keeps audio and texture entries in separate caches, even when keys match.
  scene.textures.keys.add("shared-key");
  const manager = new PhaserAssetManager(scene, {
    manifest: {
      groups: {
        sounds: [{ key: "shared-key", url: "/assets/audio/shared.ogg", type: "audio" }]
      }
    }
  });

  await manager.loadGroup("sounds");
  scene.cache.audio.remove("shared-key");
  assert.equal(scene.textures.exists("shared-key"), true);

  manager.releaseGroup("sounds");

  assert.equal(scene.textures.exists("shared-key"), true);
  assert.equal(scene.cache.audio.exists("shared-key"), false);
  manager.destroy();
});

test("reference-counts audio cache entries and removes them after the final release", async () => {
  const game = {};
  const firstScene = createScene(game);
  const secondScene = createScene(game, firstScene.textures);
  // Phaser audio cache is game-scoped just like the texture cache.
  secondScene.cache.audio = firstScene.cache.audio;
  const manifest = {
    groups: { sounds: [{ key: "victory", url: "/assets/audio/victory.ogg", type: "audio" }] }
  };
  const firstManager = new PhaserAssetManager(firstScene, { manifest });
  const secondManager = new PhaserAssetManager(secondScene, { manifest });

  await Promise.all([
    firstManager.loadGroup("sounds"),
    secondManager.loadGroup("sounds")
  ]);
  assert.equal(firstScene.cache.audio.exists("victory"), true);

  firstManager.releaseGroup("sounds");
  assert.equal(firstScene.cache.audio.exists("victory"), true);
  secondManager.releaseGroup("sounds");
  assert.equal(firstScene.cache.audio.exists("victory"), false);

  firstManager.destroy();
  secondManager.destroy();
});


test("rechecks the cache after waiting for a legacy Phaser loader batch", async () => {
  const scene = createScene();
  scene.load.isLoading = () => true;
  const manager = new PhaserAssetManager(scene, {
    manifest: {
      groups: {
        legacy: [{ key: "legacy-preloaded", url: "/assets/legacy.png", type: "image" }]
      }
    }
  });

  const pendingLoad = manager.loadGroup("legacy");
  await new Promise((resolve) => setImmediate(resolve));

  // Simulate BattleScene.preload completing this key while the manager waits.
  scene.textures.keys.add("legacy-preloaded");
  scene.load.isLoading = () => false;
  scene.load.emit("complete");

  const result = await pendingLoad;
  assert.deepEqual(result, { group: "legacy", loaded: 0, skipped: 1 });
  assert.equal(scene.load.startCount, 0);
  manager.releaseGroup("legacy");
  assert.equal(scene.textures.exists("legacy-preloaded"), true);
  manager.destroy();
});

test("does not roll back an externally loaded asset when destroyed while waiting", async () => {
  const scene = createScene();
  scene.load.isLoading = () => true;
  const manager = new PhaserAssetManager(scene, {
    manifest: {
      groups: {
        legacy: [{ key: "legacy-preloaded", url: "/assets/legacy.png", type: "image" }]
      }
    }
  });

  const pendingLoad = manager.loadGroup("legacy");
  await new Promise((resolve) => setImmediate(resolve));
  scene.textures.keys.add("legacy-preloaded");

  manager.destroy();
  await assert.rejects(pendingLoad, /Asset manager has been destroyed/);
  assert.equal(scene.textures.exists("legacy-preloaded"), true);
  assert.equal(manager.getStats().referencedAssets, 0);
});


test("rejects conflicting texture definitions across groups sharing one Phaser Game", async () => {
  const game = {};
  const textures = {
    keys: new Set(),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const firstScene = createScene(game, textures);
  const secondScene = createScene(game, textures);
  const firstManager = new PhaserAssetManager(firstScene, {
    manifest: {
      groups: { plants: [{ key: "shared-leaf", url: "/assets/plants/leaf.png", type: "image" }] }
    }
  });
  const secondManager = new PhaserAssetManager(secondScene, {
    manifest: {
      groups: { decorations: [{ key: "shared-leaf", url: "/assets/ui/leaf.svg", type: "svg" }] }
    }
  });

  await firstManager.loadGroup("plants");
  await assert.rejects(
    secondManager.loadGroup("decorations"),
    /Conflicting asset definition.*different type, URL, or frame configuration/
  );

  assert.equal(firstScene.load.startCount, 1);
  assert.equal(secondScene.load.startCount, 0);
  assert.equal(textures.exists("shared-leaf"), true);
  assert.deepEqual(secondManager.getStats().activeGroups, []);
  assert.equal(secondManager.getStats().referencedAssets, 0);

  firstManager.destroy();
  secondManager.destroy();
});


test("rejects shared keys when relative URLs resolve differently across scene base paths", async () => {
  const game = {};
  const textures = {
    keys: new Set(),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const firstScene = createScene(game, textures);
  const secondScene = createScene(game, textures);
  const manifest = {
    groups: { shared: [{ key: "shared-relative", url: "plants/leaf.png", type: "image" }] }
  };
  const firstManager = new PhaserAssetManager(firstScene, { manifest, basePath: "/assets/" });
  const secondManager = new PhaserAssetManager(secondScene, { manifest, basePath: "/legacy-assets/" });

  await firstManager.loadGroup("shared");
  await assert.rejects(
    secondManager.loadGroup("shared"),
    /Conflicting asset definition.*different type, URL, or frame configuration/
  );

  assert.deepEqual(firstScene.load.queue, []);
  assert.equal(firstScene.load.startCount, 1);
  assert.equal(secondScene.load.startCount, 0);
  assert.equal(textures.exists("shared-relative"), true);
  assert.deepEqual(secondManager.getStats().activeGroups, []);

  firstManager.releaseGroup("shared");
  assert.equal(textures.exists("shared-relative"), false);
  firstManager.destroy();
  secondManager.destroy();
});


test("destroy with unload false preserves ownership for a later scene release", async () => {
  const game = {};
  const textures = {
    keys: new Set(),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const firstScene = createScene(game, textures);
  const firstManager = new PhaserAssetManager(firstScene, {
    manifest: { groups: { shared: [{ key: "retained-ui", url: "/assets/ui/retained.png", type: "image" }] } }
  });

  await firstManager.loadGroup("shared");
  firstManager.destroy({ unload: false });
  assert.equal(textures.exists("retained-ui"), true);

  const nextScene = createScene(game, textures);
  const nextManager = new PhaserAssetManager(nextScene, {
    manifest: { groups: { shared: [{ key: "retained-ui", url: "/assets/ui/retained.png", type: "image" }] } }
  });
  const result = await nextManager.loadGroup("shared");

  assert.deepEqual(result, { group: "shared", loaded: 0, skipped: 1 });
  nextManager.releaseGroup("shared");
  assert.equal(textures.exists("retained-ui"), false);
  nextManager.destroy();
});


test("claims ownership when reloading a retained externally-owned cache key", async () => {
  const game = {};
  const textures = {
    keys: new Set(["external-ui"]),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const manifest = {
    groups: { shared: [{ key: "external-ui", url: "/assets/ui/external.png", type: "image" }] }
  };
  const firstScene = createScene(game, textures);
  const firstManager = new PhaserAssetManager(firstScene, { manifest });

  const externalResult = await firstManager.loadGroup("shared");
  assert.deepEqual(externalResult, { group: "shared", loaded: 0, skipped: 1 });
  firstManager.destroy({ unload: false });
  assert.equal(textures.exists("external-ui"), true);

  // The external owner removes its cache entry while no manager references it.
  textures.remove("external-ui");

  const nextScene = createScene(game, textures);
  const nextManager = new PhaserAssetManager(nextScene, { manifest });
  const reloadResult = await nextManager.loadGroup("shared");
  assert.deepEqual(reloadResult, { group: "shared", loaded: 1, skipped: 0 });
  assert.equal(textures.exists("external-ui"), true);

  nextManager.releaseGroup("shared");
  assert.equal(textures.exists("external-ui"), false);
  firstManager.destroy();
  nextManager.destroy();
});

test("destroy with unload false preserves shared audio ownership for a later scene release", async () => {
  const game = {};
  const firstScene = createScene(game);
  const secondScene = createScene(game, firstScene.textures);
  // Phaser's audio cache is game-scoped and must be shared across scenes.
  secondScene.cache.audio = firstScene.cache.audio;
  const manifest = {
    groups: { sounds: [{ key: "retained-victory", url: "/assets/audio/victory.ogg", type: "audio" }] }
  };
  const firstManager = new PhaserAssetManager(firstScene, { manifest });

  await firstManager.loadGroup("sounds");
  firstManager.destroy({ unload: false });
  assert.equal(firstScene.cache.audio.exists("retained-victory"), true);

  const nextManager = new PhaserAssetManager(secondScene, { manifest });
  const result = await nextManager.loadGroup("sounds");
  assert.deepEqual(result, { group: "sounds", loaded: 0, skipped: 1 });

  nextManager.releaseGroup("sounds");
  assert.equal(firstScene.cache.audio.exists("retained-victory"), false);
  firstManager.destroy();
  nextManager.destroy();
});


test("texture and audio assets may share a key and release only their own cache namespace", async () => {
  const scene = createScene();
  const manager = new PhaserAssetManager(scene, {
    manifest: {
      groups: {
        artwork: [{ key: "shared-identity", url: "/assets/plants/shared.png", type: "image" }],
        sounds: [{ key: "shared-identity", url: "/assets/audio/shared.ogg", type: "audio" }]
      }
    }
  });

  await manager.loadGroup("artwork");
  await manager.loadGroup("sounds");

  assert.equal(scene.textures.exists("shared-identity"), true);
  assert.equal(scene.cache.audio.exists("shared-identity"), true);
  assert.equal(scene.load.startCount, 2);

  manager.releaseGroup("artwork");
  assert.equal(scene.textures.exists("shared-identity"), false);
  assert.equal(scene.cache.audio.exists("shared-identity"), true);

  manager.releaseGroup("sounds");
  assert.equal(scene.textures.exists("shared-identity"), false);
  assert.equal(scene.cache.audio.exists("shared-identity"), false);
  assert.equal(manager.getStats().referencedAssets, 0);
  manager.destroy();
});
