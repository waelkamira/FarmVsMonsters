import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(SCRIPT_DIR, "../..");

export const FARMER_FRAME_CONFIGS = {
  "farmer-attack": { frames: 6, frameWidth: 292, frameHeight: 430 },
  "farmer-hit": { frames: 6, frameWidth: 292, frameHeight: 430 },
  "farmer-death": { frames: 6, frameWidth: 292, frameHeight: 430 },
  "farmer-jump": { frames: 5, frameWidth: 292, frameHeight: 720 },
  "farmer-collect": { frames: 6, frameWidth: 292, frameHeight: 430 },
};

function readPngDimensions(buffer, key) {
  const signature = buffer.subarray(0, 8).toString("hex");
  if (signature !== "89504e470d0a1a0a") {
    throw new Error(key + " is not a valid PNG file");
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function updateRecord(record, key, buffer, dimensions, config) {
  if (!record) throw new Error("Missing curated asset record: " + key);
  record.bytes = buffer.length;
  record.sha256 = createHash("sha256").update(buffer).digest("hex");
  record.width = dimensions.width;
  record.height = dimensions.height;
  record.frameConfig = {
    frameWidth: config.frameWidth,
    frameHeight: config.frameHeight,
  };
}

export async function updateFarmerFrameManifest(options = {}) {
  const root = options.root || DEFAULT_ROOT;
  const generatedAt = options.generatedAt || new Date().toISOString();
  const assetRoot = resolve(root, "web/public/assets/characters/farmer");
  const manifestPath = resolve(root, "web/public/assets/asset-manifest.json");
  const auditPath = resolve(root, "web/public/assets/asset-audit.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const audit = JSON.parse(await readFile(auditPath, "utf8"));

  if (!Array.isArray(manifest.assets) || !manifest.groups?.["characters/farmer"]) {
    throw new Error("Curated asset manifest structure is not recognized");
  }
  if (!Array.isArray(audit.spritesheets) || !audit.groups?.["characters/farmer"]) {
    throw new Error("Curated asset audit structure is not recognized");
  }

  for (const [key, config] of Object.entries(FARMER_FRAME_CONFIGS)) {
    const buffer = await readFile(resolve(assetRoot, key + ".png"));
    const dimensions = readPngDimensions(buffer, key);
    const expectedWidth = config.frames * config.frameWidth;
    if (dimensions.width !== expectedWidth || dimensions.height !== config.frameHeight) {
      throw new Error(
        key + " dimensions mismatch: expected " + expectedWidth + "x" + config.frameHeight
        + ", found " + dimensions.width + "x" + dimensions.height
      );
    }
    const assetRecord = manifest.assets.find((asset) => asset.key === key);
    const groupRecord = manifest.groups["characters/farmer"].find((asset) => asset.key === key);
    const auditRecord = audit.spritesheets.find((asset) => asset.key === key);
    updateRecord(assetRecord, key, buffer, dimensions, config);
    updateRecord(groupRecord, key, buffer, dimensions, config);
    if (!auditRecord) throw new Error("Missing audit spritesheet record: " + key);
    auditRecord.bytes = buffer.length;
    auditRecord.frameConfig = {
      frameWidth: config.frameWidth,
      frameHeight: config.frameHeight,
    };
  }

  manifest.assetCount = manifest.assets.length;
  manifest.totalBytes = manifest.assets.reduce((total, asset) => total + asset.bytes, 0);
  audit.groups["characters/farmer"].assetCount = manifest.groups["characters/farmer"].length;
  audit.groups["characters/farmer"].totalBytes = manifest.groups["characters/farmer"]
    .reduce((total, asset) => total + asset.bytes, 0);
  audit.assetCount = Object.values(audit.groups)
    .reduce((total, group) => total + group.assetCount, 0);
  audit.totalBytes = Object.values(audit.groups)
    .reduce((total, group) => total + group.totalBytes, 0);

  if (manifest.assetCount !== audit.assetCount || manifest.totalBytes !== audit.totalBytes) {
    throw new Error("Curated asset manifest and audit totals did not reconcile");
  }

  manifest.generatedAt = generatedAt;
  audit.generatedAt = generatedAt;
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  await writeFile(auditPath, JSON.stringify(audit, null, 2) + "\n");

  return {
    assetCount: manifest.assetCount,
    totalBytes: manifest.totalBytes,
    farmerAssetCount: manifest.groups["characters/farmer"].length,
    farmerTotalBytes: audit.groups["characters/farmer"].totalBytes,
    generatedAt,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await updateFarmerFrameManifest();
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}
