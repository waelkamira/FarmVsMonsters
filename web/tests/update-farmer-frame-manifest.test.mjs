import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { updateFarmerFrameManifest, FARMER_FRAME_CONFIGS } from "../scripts/update-farmer-frame-manifest.mjs";

function makePngHeader(width, height) {
  const buffer = Buffer.alloc(24);
  Buffer.from("89504e470d0a1a0a", "hex").copy(buffer, 0);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

test("farmer metadata updater changes only farmer records and preserves curated asset groups", async () => {
  const root = await mkdtemp(resolve(tmpdir(), "farmer-manifest-"));
  const assetDir = resolve(root, "web/public/assets/characters/farmer");
  const manifestPath = resolve(root, "web/public/assets/asset-manifest.json");
  const auditPath = resolve(root, "web/public/assets/asset-audit.json");
  await mkdir(assetDir, { recursive: true });
  await mkdir(resolve(root, "web/public/assets"), { recursive: true });

  const farmerRecords = [];
  const auditRecords = [];
  let totalFarmerBytes = 0;
  for (const [key, config] of Object.entries(FARMER_FRAME_CONFIGS)) {
    const buffer = makePngHeader(config.frames * config.frameWidth, config.frameHeight);
    await writeFile(resolve(assetDir, key + ".png"), buffer);
    totalFarmerBytes += buffer.length;
    farmerRecords.push({
      key, url: "/assets/characters/farmer/" + key + ".png",
      type: "spritesheet", group: "characters/farmer", bytes: 1,
      sha256: "old", width: 1, height: 1,
      frameConfig: { frameWidth: 1, frameHeight: 1 },
    });
    auditRecords.push({
      key, url: "/assets/characters/farmer/" + key + ".png",
      bytes: 1, frameConfig: { frameWidth: 1, frameHeight: 1 },
    });
  }
  const audioRecord = {
    key: "music-test", url: "/assets/audio/music-test.ogg",
    type: "audio", group: "audio", bytes: 50, sha256: "unchanged",
  };
  const manifest = {
    schemaVersion: 1,
    generatedAt: "old",
    assetCount: 6,
    totalBytes: 55,
    groups: {
      "characters/farmer": farmerRecords.map((record) => ({ ...record })),
      audio: [{ ...audioRecord }],
    },
    assets: [...farmerRecords.map((record) => ({ ...record })), { ...audioRecord }],
  };
  const audit = {
    schemaVersion: 1,
    generatedAt: "old",
    assetCount: 6,
    totalBytes: 55,
    groups: {
      "characters/farmer": { assetCount: 5, totalBytes: 5 },
      audio: { assetCount: 1, totalBytes: 50 },
    },
    exactDuplicates: [],
    largeFiles: [],
    spritesheets: auditRecords,
  };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  await writeFile(auditPath, JSON.stringify(audit, null, 2));

  const generatedAt = "2027-01-01T00:00:00.000Z";
  const result = await updateFarmerFrameManifest({ root, generatedAt });
  const updatedManifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const updatedAudit = JSON.parse(await readFile(auditPath, "utf8"));

  assert.equal(result.assetCount, 6);
  assert.equal(updatedManifest.assets.length, 6);
  assert.equal(updatedManifest.groups.audio.length, 1);
  assert.deepEqual(updatedManifest.assets.find((asset) => asset.key === "music-test"), audioRecord);
  assert.equal(updatedManifest.generatedAt, generatedAt);
  assert.equal(updatedAudit.generatedAt, generatedAt);
  assert.equal(updatedManifest.totalBytes, 5 * 24 + 50);
  assert.equal(updatedAudit.totalBytes, updatedManifest.totalBytes);
  assert.equal(updatedAudit.assetCount, updatedManifest.assetCount);
  assert.equal(updatedAudit.groups.audio.totalBytes, 50);
  assert.equal(updatedAudit.groups["characters/farmer"].totalBytes, totalFarmerBytes);

  for (const [key, config] of Object.entries(FARMER_FRAME_CONFIGS)) {
    const asset = updatedManifest.assets.find((entry) => entry.key === key);
    assert.deepEqual(asset.frameConfig, {
      frameWidth: config.frameWidth,
      frameHeight: config.frameHeight,
    });
    assert.equal(asset.width, config.frames * config.frameWidth);
    assert.equal(asset.height, config.frameHeight);
    const auditAsset = updatedAudit.spritesheets.find((entry) => entry.key === key);
    assert.deepEqual(auditAsset.frameConfig, asset.frameConfig);
    assert.equal(auditAsset.bytes, asset.bytes);
  }
});
