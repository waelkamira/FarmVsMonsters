import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PhaserAssetManager } from "../game/services/assetManager.mjs";

test("destroy during an active audio batch rolls back loaded files before detaching the scene", async () => {
  const loader = new EventEmitter();
  const queued = [];
  const audioKeys = new Set();
  loader.isLoading = () => false;
  loader.audio = (key, url) => queued.push({ key, url });
  loader.start = () => {};
  const audioCache = {
    exists: (key) => audioKeys.has(key),
    remove: (key) => audioKeys.delete(key)
  };
  const scene = {
    game: {},
    load: loader,
    textures: { exists: () => false, remove() {} },
    cache: { audio: audioCache }
  };
  const manager = new PhaserAssetManager(scene, {
    manifest: {
      groups: {
        battle: [
          { key: "victory", url: "/assets/audio/victory.ogg", type: "audio" },
          { key: "defeat", url: "/assets/audio/defeat.ogg", type: "audio" }
        ]
      }
    }
  });

  const loading = manager.loadGroup("battle");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(queued.length, 2);

  manager.destroy();
  // Phaser may finish the already-started batch after the scene requests teardown.
  // The batch handlers must stay attached until completion, while manager observers
  // are detached immediately by destroy().
  assert.equal(loader.listenerCount("complete"), 1);
  assert.equal(loader.listenerCount("loaderror"), 1);
  for (const file of queued) audioKeys.add(file.key);
  loader.emit("complete");

  await assert.rejects(loading, /destroyed/);
  await manager.sharedState.loadQueue;
  assert.equal(audioCache.exists("victory"), false);
  assert.equal(audioCache.exists("defeat"), false);
  assert.equal(manager.getStats().activeGroups.length, 0);
  assert.equal(manager.getStats().referencedAssets, 0);
  assert.equal(loader.listenerCount("complete"), 0);
  assert.equal(loader.listenerCount("loaderror"), 0);
  assert.equal(manager.scene, null);
});
