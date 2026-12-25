import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PhaserAssetManager } from "../game/services/assetManager.mjs";

test("preserves absolute asset URLs and resolves only relative manifest paths", async () => {
  const loader = new EventEmitter();
  const queued = [];
  const textureKeys = new Set();
  const audioKeys = new Set();
  loader.image = (key, url) => queued.push({ key, url, type: "texture" });
  loader.audio = (key, url) => queued.push({ key, url, type: "audio" });
  loader.svg = loader.image;
  loader.spritesheet = loader.image;
  loader.start = () => {
    for (const entry of queued) {
      if (entry.type === "audio") audioKeys.add(entry.key);
      else textureKeys.add(entry.key);
      loader.emit("filecomplete", entry.key);
    }
    loader.emit("complete");
  };
  loader.isLoading = () => false;

  const scene = {
    game: {},
    load: loader,
    textures: {
      exists: (key) => textureKeys.has(key),
      remove: (key) => textureKeys.delete(key)
    },
    cache: {
      audio: {
        exists: (key) => audioKeys.has(key),
        remove: (key) => audioKeys.delete(key)
      }
    }
  };
  const manager = new PhaserAssetManager(scene, {
    basePath: "/assets/",
    manifest: {
      groups: {
        urls: [
          { key: "cdn-image", url: "https://cdn.example.com/plants/leaf.png", type: "image" },
          { key: "protocol-image", url: "//cdn.example.com/plants/root.png", type: "image" },
          { key: "data-image", url: "data:image/png;base64,AAAA", type: "image" },
          { key: "local-image", url: "plants/seed.png", type: "image" }
        ]
      }
    }
  });

  await manager.loadGroup("urls");

  assert.deepEqual(queued.map(({ key, url }) => ({ key, url })), [
    { key: "cdn-image", url: "https://cdn.example.com/plants/leaf.png" },
    { key: "protocol-image", url: "//cdn.example.com/plants/root.png" },
    { key: "data-image", url: "data:image/png;base64,AAAA" },
    { key: "local-image", url: "/assets/plants/seed.png" }
  ]);

  manager.releaseGroup("urls");
  manager.destroy();
});
