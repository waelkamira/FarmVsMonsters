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

test("destroying one scene manager preserves shared audio until the final scene releases it", async () => {
  const game = {};
  const audioCache = {
    keys: new Set(),
    exists(key) { return this.keys.has(key); },
    remove(key) { this.keys.delete(key); }
  };
  const manifest = {
    groups: {
      battleAudio: [
        { key: "shared-victory", url: "/assets/audio/victory.ogg", type: "audio" }
      ]
    }
  };
  const firstScene = createScene(game, audioCache);
  const secondScene = createScene(game, audioCache);
  const firstManager = new PhaserAssetManager(firstScene, { manifest });
  const secondManager = new PhaserAssetManager(secondScene, { manifest });

  const [first, second] = await Promise.all([
    firstManager.loadGroup("battleAudio"),
    secondManager.loadGroup("battleAudio")
  ]);

  assert.equal(first.loaded + second.loaded, 1);
  assert.equal(firstScene.load.startCount + secondScene.load.startCount, 1);
  assert.equal(audioCache.exists("shared-victory"), true);

  firstManager.destroy();
  assert.equal(audioCache.exists("shared-victory"), true);
  assert.deepEqual(secondManager.getStats().activeGroups, ["battleAudio"]);
  assert.equal(secondManager.getStats().referencedAssets, 1);

  secondManager.releaseGroup("battleAudio");
  assert.equal(audioCache.exists("shared-victory"), false);
  assert.equal(secondManager.getStats().referencedAssets, 0);
  secondManager.destroy();
});
