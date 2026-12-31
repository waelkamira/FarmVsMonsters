import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");
const assetRoot = resolve(webRoot, "public/assets/characters/farmer");
const manifest = JSON.parse(readFileSync(resolve(webRoot, "public/assets/asset-manifest.json"), "utf8"));
const audit = JSON.parse(readFileSync(resolve(webRoot, "public/assets/asset-audit.json"), "utf8"));
const manifestAssets = Object.values(manifest.groups).flat();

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

function pngDimensions(filePath) {
  const bytes = readFileSync(filePath);
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

test("runtime farmer sheets use the reviewed frame counts and Phaser cell geometry", () => {
  for (const [key, config] of Object.entries(expected)) {
    const asset = findAsset(manifestAssets, key);
    assert.ok(asset, \`${key} must exist in the generated asset manifest\`);
    assert.equal(asset.type, "spritesheet");
    assert.equal(asset.frameConfig.frameWidth, config.frameWidth);
    assert.equal(asset.frameConfig.frameHeight, config.frameHeight);
    const filePath = resolve(assetRoot, \`${key}.png\`);
    assert.ok(existsSync(filePath), \`${filePath} must exist\`);
    assert.deepEqual(pngDimensions(filePath), {
      width: config.frames * config.frameWidth,
      height: config.frameHeight,
    });
  }
});

test("asset audit mirrors the generated Phaser frame configuration", () => {
  for (const [key, config] of Object.entries(expected)) {
    const asset = findAsset(audit.spritesheets, key);
    assert.ok(asset, \`${key} must appear in asset-audit.json\`);
    assert.equal(asset.frameConfig.frameWidth, config.frameWidth);
    assert.equal(asset.frameConfig.frameHeight, config.frameHeight);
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
