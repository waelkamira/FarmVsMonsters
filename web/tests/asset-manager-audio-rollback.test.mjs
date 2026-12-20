import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PhaserAssetManager } from "../game/services/assetManager.mjs";

function createScene(failedKeys = []) {
  const loader = new EventEmitter();
  loader.queue = [];
  loader.failedKeys = new Set(failedKeys);
  loader.startCount = 0;
  loader.isLoading = () => false;
  loader.audio = (key, url) => loader.queue.push({ key, url });
  const audioKeys = new Set();
  const audioCache = {
    exists(key) { return audioKeys.has(key); },
    remove(key) { audioKeys.delete(key); }
  };
  loader.start = () => {
    loader.startCount += 1;
    for (const file of loader.queue.splice(0)) {
      if (loader.failedKeys.has(file.key)) {
        loader.emit("loaderror", { key: file.key });
      } else {
        audioKeys.add(file.key);
      }
    }
    loader.emit("complete");
  };
  return {
    load: loader,
    textures: { exists: () => false, remove() {} },
    cache: { audio: audioCache }
  };
}

test("rolls back successful audio siblings after a partial group failure and permits retry", async () => {
  const scene = createScene(["broken-stinger"]);
  const manager = new PhaserAssetManager(scene, {
    manifest: {
      groups: {
        battleAudio: [
          { key: "victory-stinger", url: "/assets/audio/victory.ogg", type: "audio" },
          { key: "broken-stinger", url: "/assets/audio/broken.ogg", type: "audio" }
        ]
      }
    }
  });

  await assert.rejects(manager.loadGroup("battleAudio"), (error) => {
    assert.match(error.message, /broken-stinger/);
    assert.deepEqual(error.failedKeys, ["broken-stinger"]);
    return true;
  });
  assert.equal(scene.cache.audio.exists("victory-stinger"), false);
  assert.equal(scene.cache.audio.exists("broken-stinger"), false);
  assert.deepEqual(manager.getStats().activeGroups, []);
  assert.equal(manager.getStats().referencedAssets, 0);
  // Only the manager-wide metrics observer should remain after the batch settles.
  assert.equal(scene.load.listenerCount("loaderror"), 1);
  assert.equal(scene.load.listenerCount("complete"), 1);

  scene.load.failedKeys.clear();
  const retry = await manager.loadGroup("battleAudio");
  assert.deepEqual(retry, { group: "battleAudio", loaded: 2, skipped: 0 });
  assert.equal(scene.cache.audio.exists("victory-stinger"), true);
  assert.equal(scene.cache.audio.exists("broken-stinger"), true);
  // A retry must not accumulate per-batch listeners on the shared Phaser loader.
  assert.equal(scene.load.listenerCount("loaderror"), 1);
  assert.equal(scene.load.listenerCount("complete"), 1);

  manager.releaseGroup("battleAudio");
  assert.equal(scene.cache.audio.exists("victory-stinger"), false);
  assert.equal(scene.cache.audio.exists("broken-stinger"), false);
  manager.destroy();
});
