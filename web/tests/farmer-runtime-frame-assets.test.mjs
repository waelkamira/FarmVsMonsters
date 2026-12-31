import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PNG } = require("pngjs");
const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");
const assetRoot = resolve(webRoot, "public/assets/characters/farmer");
const manifest = JSON.parse(readFileSync(resolve(webRoot, "public/assets/asset-manifest.json"), "utf8"));
const audit = JSON.parse(readFileSync(resolve(webRoot, "public/assets/asset-audit.json"), "utf8"));

const expected = {
  "farmer-attack": { frames: 6, frameWidth: 292, frameHeight: 430 },
  "farmer-hit": { frames: 6, frameWidth: 292, frameHeight: 430 },
  "farmer-death": { frames: 6, frameWidth: 292, frameHeight: 430 },
  "farmer-jump": { frames: 5, frameWidth: 292, frameHeight: 720 },
  "farmer-collect": { frames: 6, frameWidth: 292, frameHeight: 430 },
};

function findAsset(collection, key) {
  return collection.find((asset) => asset.key === key);
}

function alphaBounds(png, frameIndex, frameWidth, frameHeight) {
  const offsetX = frameIndex * frameWidth;
  let minX = frameWidth;
  let minY = frameHeight;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < frameHeight; y += 1) {
    for (let x = 0; x < frameWidth; x += 1) {
      const alpha = png.data[((y * png.width) + offsetX + x) * 4 + 3];
      if (alpha === 0) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return maxX < 0 ? null : { minX, minY, maxX: maxX + 1, maxY: maxY + 1 };
}

test("runtime farmer sheets use the reviewed frame counts and Phaser cell geometry", () => {
  for (const [key, config] of Object.entries(expected)) {
    const asset = findAsset(manifest.assets, key);
    assert.ok(asset, \`${key} must exist in the generated asset manifest\`);
    assert.equal(asset.type, "spritesheet");
    assert.deepEqual(asset.frameConfig, {
      frameWidth: config.frameWidth,
      frameHeight: config.frameHeight,
      margin: 0,
      spacing: 0,
    });
    const filePath = resolve(assetRoot, \`${key}.png\`);
    assert.ok(existsSync(filePath), \`${filePath} must exist\`);
    const png = PNG.sync.read(readFileSync(filePath));
    assert.equal(png.width, config.frames * config.frameWidth);
    assert.equal(png.height, config.frameHeight);
  }
});

test("runtime farmer frames are nonempty and never touch their cell edges", () => {
  for (const [key, config] of Object.entries(expected)) {
    const png = PNG.sync.read(readFileSync(resolve(assetRoot, \`${key}.png\`)));
    for (let frame = 0; frame < config.frames; frame += 1) {
      const bounds = alphaBounds(png, frame, config.frameWidth, config.frameHeight);
      assert.ok(bounds, \`${key} frame ${frame + 1} must not be empty\`);
      assert.ok(bounds.minX >= 16, \`${key} frame ${frame + 1} left edge contamination\`);
      assert.ok(bounds.minY >= 16, \`${key} frame ${frame + 1} top edge contamination\`);
      assert.ok(bounds.maxX <= config.frameWidth - 16, \`${key} frame ${frame + 1} right edge contamination\`);
      assert.ok(bounds.maxY <= config.frameHeight - 16, \`${key} frame ${frame + 1} bottom edge contamination\`);
    }
  }
});

test("asset audit mirrors the generated Phaser frame configuration", () => {
  for (const [key, config] of Object.entries(expected)) {
    const asset = findAsset(audit.spritesheets, key);
    assert.ok(asset, \`${key} must appear in asset-audit.json\`);
    assert.deepEqual(asset.frameConfig, {
      frameWidth: config.frameWidth,
      frameHeight: config.frameHeight,
      margin: 0,
      spacing: 0,
    });
  }
});

test("original farmer artwork remains available for rollback", () => {
  const sourcePaths = [
    "شخصيات/farmer/WhatsApp Image 2026-11-14 at 7.27.42 PM-Photoroom.png",
    "شخصيات/farmer/WhatsApp Image 2026-11-14 at 7.27.42 PM (6)-Photoroom.png",
    "شخصيات/farmer/WhatsApp Image 2026-11-14 at 7.27.42 PM (1)-Photoroom.png",
    "شخصيات/farmer/WhatsApp Image 2026-11-14 at 7.27.42 PM (2)-Photoroom.png",
    "شخصيات/farmer/jump-Photoroom.png",
    "شخصيات/farmer/WhatsApp Image 2026-11-14 at 7.27.41 PM (3)-Photoroom.png",
  ];
  for (const source of sourcePaths) {
    assert.ok(existsSync(resolve(webRoot, "..", source)), \`${source} must be preserved\`);
  }
});
