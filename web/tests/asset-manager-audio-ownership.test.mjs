import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PhaserAssetManager } from "../game/services/assetManager.mjs";

function createScene(game, audioCache) {
  const loader = new EventEmitter();
  loader.queue = [];
  loader.startCount = 0;
  loader.isLoading = () => false;
  loader.audio = (key, url) => loader.queue.push({ key, url });
  loader.start = () => {
    loader.startCount += 1;
    for (const file of loader.queue.splice(0)) audioCache.keys.add(file.key);
    loader.emit("complete");
  };
  return {
    game,
    load: loader,
    textures: { exists: () => false, remove() {} },
    cache: { audio: audioCache }
  };
}

test("reclaims ownership when reloading an externally-owned retained audio key", async () => {
  const game = {};
  const audioCache = {
    keys: new Set(["external-victory"]),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const manifest = {
    groups: {
      sounds: [{ key: "external-victory", url: "/assets/audio/victory.ogg", type: "audio" }]
    }
  };

  const firstScene = createScene(game, audioCache);
  const firstManager = new PhaserAssetManager(firstScene, { manifest });
  const first = await firstManager.loadGroup("sounds");
  assert.deepEqual(first, { group: "sounds", loaded: 0, skipped: 1 });
  firstManager.destroy({ unload: false });
  assert.equal(audioCache.exists("external-victory"), true);

  // The external owner evicts the cache entry while no manager references it.
  audioCache.remove("external-victory");

  const nextScene = createScene(game, audioCache);
  const nextManager = new PhaserAssetManager(nextScene, { manifest });
  const reloaded = await nextManager.loadGroup("sounds");
  assert.deepEqual(reloaded, { group: "sounds", loaded: 1, skipped: 0 });
  assert.equal(audioCache.exists("external-victory"), true);
  assert.equal(nextScene.load.startCount, 1);

  nextManager.releaseGroup("sounds");
  assert.equal(audioCache.exists("external-victory"), false);
  firstManager.destroy();
  nextManager.destroy();
});
