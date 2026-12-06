#!/usr/bin/env node
import { lstat, realpath, readdir, readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import path from "node:path";
import { extractPlantPackageFiles, extractPlantPackageZip } from "../game/studio/plantPackageZip.server.mjs";
import { extractCutoutPackageFiles, extractCutoutPackageZip } from "../game/studio/cutoutPackageZip.server.mjs";
import { extractUniversalPackageFiles, extractUniversalPackageZip } from "../game/studio/universalPackageZip.server.mjs";
import { MAX_PACKAGE_ARCHIVE_BYTES, MAX_PACKAGE_FILE_BYTES } from "../game/studio/safeZipReader.server.mjs";
import { validatePlantPackage } from "../game/studio/plantPackageImporter.mjs";
import { validateCutoutCharacterPackage } from "../game/studio/cutoutPackageImporter.mjs";
import { validateUniversalPackage } from "../game/studio/universalPackageValidator.mjs";
import { validateUniversalStagePackage } from "../game/studio/universalStagePackage.mjs";
import { buildUniversalResourceWrites } from "../game/studio/universalResourcePersistence.mjs";
import { normalizeValidationResult } from "../game/studio/packageDiagnostics.mjs";

const MAX_ENTRIES = 64;
const ROOTED_PREFIXES = new Set(["assets", "resources", "components"]);
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function isMetadataPath(name) {
  return name.split("/").some((part) => part === "__MACOSX" || part === ".DS_Store" || part === "Thumbs.db");
}

function normalizeEntryPath(name) {
  const normalized = name.replace(/\\/g, "/");
  if (!normalized || normalized.includes("\0") || normalized.startsWith("/") || normalized.startsWith("//") || /^[a-zA-Z]:/.test(normalized)) {
    throw new TypeError("Unsafe package folder path: " + name);
  }
  const segments = normalized.split("/");
  if (segments.some((part) => !part || part === "." || part === "..")) throw new TypeError("Unsafe package folder path: " + name);
  if (segments.length > 1 && !ROOTED_PREFIXES.has(segments[0])) return segments.slice(1).join("/");
  return normalized;
}

async function readPackageFolderEntries(inputPath) {
  const absolute = path.resolve(process.cwd(), inputPath);
  const rootInfo = await lstat(absolute);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new TypeError("Package input must be a directory or ZIP file.");
  const root = await realpath(absolute);
  const files = new Map();
  let totalBytes = 0;
  let entryCount = 0;

  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      entryCount++;
      if (entryCount > MAX_ENTRIES) throw new TypeError("Package folder contains more than 64 entries.");
      const absoluteEntry = path.join(directory, entry.name);
      const info = await lstat(absoluteEntry);
      if (info.isSymbolicLink()) throw new TypeError("Symbolic links are not allowed in package folders: " + entry.name);
      const relative = path.relative(root, absoluteEntry).split(path.sep).join("/");
      const normalizedRaw = relative.replace(/\\/g, "/");
      const clean = normalizeEntryPath(relative);
      const metadata = isMetadataPath(normalizedRaw) || isMetadataPath(clean);
      if (info.isDirectory()) {
        if (!metadata) await visit(absoluteEntry);
        continue;
      }
      if (!info.isFile()) throw new TypeError("Unsupported filesystem entry in package folder: " + clean);
      if (info.size <= 0 || info.size > MAX_PACKAGE_FILE_BYTES) throw new TypeError("Package file size is invalid or exceeds 8 MB: " + clean);
      totalBytes += info.size;
      if (totalBytes > MAX_PACKAGE_ARCHIVE_BYTES) throw new TypeError("Package folder exceeds the 20 MB total size limit.");
      if (metadata) continue;
      if (files.has(clean)) throw new TypeError("Duplicate normalized package folder path: " + clean);
      files.set(clean, await readFile(absoluteEntry));
    }
  }

  await visit(root);
  if (!files.size) throw new TypeError("Package folder contains no files.");
  Object.defineProperty(files, "entryCount", { value: entryCount, enumerable: false });
  return files;
}

const CRC_TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index++) {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  CRC_TABLE[index] = value >>> 0;
}
function pngCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function validatePreviewPng(bytes, name = "preview.png") {
  const png = Buffer.from(bytes || []);
  const fail = () => { throw new TypeError(name + " must be a complete, decodable PNG preview."); };
  if (png.length < 45 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) fail();
  let offset = 8, seenHeader = false, seenData = false, dataEnded = false, seenEnd = false;
  let width = 0, height = 0, bytesPerPixel = 0, colorType = -1, seenPalette = false, paletteEntries = 0;
  const compressedParts = [];
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8, crcOffset = dataStart + length, nextOffset = crcOffset + 4;
    if (length > MAX_PACKAGE_FILE_BYTES || nextOffset > png.length || !/^[A-Za-z]{4}$/.test(type)) fail();
    const chunkData = png.subarray(dataStart, crcOffset);
    if (pngCrc32(png.subarray(offset + 4, crcOffset)) !== png.readUInt32BE(crcOffset)) fail();
    if (!seenHeader && type !== "IHDR") fail();
    if (type === "IHDR") {
      if (seenHeader || length !== 13) fail();
      seenHeader = true;
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      const bitDepth = chunkData[8];
      colorType = chunkData[9];
      if (!width || !height || width > 4096 || height > 4096 || bitDepth !== 8 || ![0, 2, 3, 4, 6].includes(colorType) ||
          chunkData[10] !== 0 || chunkData[11] !== 0 || chunkData[12] !== 0) fail();
      bytesPerPixel = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 })[colorType];
    } else if (type === "PLTE") {
      if (seenPalette || seenData || length < 3 || length > 768 || length % 3 !== 0 || [0, 4].includes(colorType)) fail();
      seenPalette = true;
      paletteEntries = length / 3;
    } else if (type === "IDAT") {
      if (dataEnded || seenEnd || (colorType === 3 && !seenPalette)) fail();
      seenData = true;
      compressedParts.push(chunkData);
    } else if (type === "IEND") {
      if (length !== 0 || !seenData || seenEnd) fail();
      seenEnd = true;
      offset = nextOffset;
      break;
    } else {
      if (seenData) dataEnded = true;
      if (type[0] === type[0].toUpperCase()) fail();
    }
    offset = nextOffset;
  }
  if (!seenHeader || !seenData || !seenEnd || offset !== png.length) fail();
  const expectedLength = (width * bytesPerPixel + 1) * height;
  if (expectedLength > 32 * 1024 * 1024) fail();
  let decoded;
  try { decoded = inflateSync(Buffer.concat(compressedParts), { maxOutputLength: expectedLength }); }
  catch { fail(); }
  if (decoded.length !== expectedLength) fail();
  const rowBytes = width * bytesPerPixel;
  let previousRow = Buffer.alloc(rowBytes);
  for (let row = 0; row < height; row++) {
    const rowOffset = row * (rowBytes + 1);
    const filter = decoded[rowOffset];
    if (filter > 4) fail();
    const currentRow = Buffer.alloc(rowBytes);
    for (let column = 0; column < rowBytes; column++) {
      const raw = decoded[rowOffset + 1 + column];
      const left = column >= bytesPerPixel ? currentRow[column - bytesPerPixel] : 0;
      const up = previousRow[column];
      const upperLeft = column >= bytesPerPixel ? previousRow[column - bytesPerPixel] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) {
        const base = left + up - upperLeft;
        const distanceLeft = Math.abs(base - left);
        const distanceUp = Math.abs(base - up);
        const distanceUpperLeft = Math.abs(base - upperLeft);
        predictor = distanceLeft <= distanceUp && distanceLeft <= distanceUpperLeft
          ? left
          : distanceUp <= distanceUpperLeft ? up : upperLeft;
      }
      currentRow[column] = (raw + predictor) & 0xff;
    }
    if (colorType === 3) {
      if (!seenPalette || !paletteEntries) fail();
      for (const index of currentRow) if (index >= paletteEntries) fail();
    }
    previousRow = currentRow;
  }
  return { width, height };
}

function structuredError(error, fallbackCode = "INVALID_PACKAGE") {
  const message = error?.message || String(error);
  const code = error?.code || fallbackCode;
  const category = code === "UNKNOWN_CAPABILITY" || code === "UNSUPPORTED_CAPABILITY"
    ? "unsupported_capabilities"
    : /unsafe|traversal|symbolic link|executable/i.test(message)
      ? "security_violations"
      : "correctable_errors";
  return {
    code,
    file: typeof error?.file === "string" ? error.file : null,
    path: error?.path || null,
    category,
    message,
    ...(typeof error?.capability === "string" ? { capability: error.capability } : {})
  };
}

function baseResult(inputPath, packageType) {
  return {
    valid: false,
    packageType,
    input: path.basename(inputPath),
    packageId: null,
    assetIds: [],
    warnings: [],
    errors: []
  };
}

function parsePackageManifest(files) {
  const extracted = extractUniversalPackageFiles(files);
  return extracted;
}

function validatePlant(extracted, inputPath, isZip, zipBytes) {
  const result = baseResult(inputPath, "plant");
  const packageFiles = isZip ? extractPlantPackageZip(zipBytes) : extractPlantPackageFiles(extracted.files);
  const packageId = String(packageFiles.definition?.id || packageFiles.manifest?.assetId || "").trim().toLowerCase();
  const projectileId = packageId + "-orb-projectile";
  const packageProjectile = packageFiles.projectileBytes ? {
    id: projectileId,
    path: "/assets/projectiles/plants/" + projectileId + ".png",
    filename: projectileId + ".png",
    managed: false,
    ...packageFiles.projectileGrid
  } : null;
  const asset = validatePlantPackage(packageFiles, [], packageProjectile);
  result.valid = true;
  result.packageId = asset.id;
  result.assetIds = [asset.id];
  if (packageFiles.hasUntrustedFxSource) result.warnings.push({
    code: "UNTRUSTED_FX_SOURCE",
    file: "electric-tree-fx.js",
    message: "electric-tree-fx.js is treated as untrusted source and is never executed."
  });
  return result;
}

function validateMonster(extracted, inputPath, isZip, zipBytes) {
  const result = baseResult(inputPath, "monster");
  const packageFiles = isZip ? extractCutoutPackageZip(zipBytes) : extractCutoutPackageFiles(extracted.files);
  validatePreviewPng(packageFiles.previewBytes);
  const asset = validateCutoutCharacterPackage(packageFiles);
  result.valid = true;
  result.packageId = asset.id;
  result.assetIds = [asset.id];
  if (asset.needsReview?.length) result.warnings.push({
    code: "ANIMATIONS_NEED_REVIEW",
    file: "monster-def.json",
    message: "These animations are present but not reviewed: " + [...asset.needsReview].sort().join(", ")
  });
  return result;
}

function validateUniversal(extracted, inputPath) {
  const result = baseResult(inputPath, "universal");
  const report = validateUniversalPackage(extracted.manifest, extracted.fileNames, extracted.unknownFiles);
  result.packageId = report.resolved?.manifest?.metadata?.packageId || extracted.manifest.metadata?.packageId || extracted.manifest.metadata?.id || null;
  result.assetIds = report.resolved?.assets?.map((asset) => asset.id) || [];
  result.errors.push(...(report.errors || []));
  if (report.valid) {
    try {
      buildUniversalResourceWrites(report.resolved.manifest.metadata.packageId, report.resolved.manifest.resources, extracted.files);
      if (extracted.files.has("preview.png")) validatePreviewPng(extracted.files.get("preview.png"));
      const previewResourceIds = new Set(report.resolved.assets.map((asset) => asset.previewResourceId).filter(Boolean));
      for (const resource of report.resolved.manifest.resources) {
        const isPreview = previewResourceIds.has(resource.id) || resource.role === "preview";
        const isPng = String(resource.format || "").toLowerCase() === "png" || /\.png$/i.test(resource.path);
        if (isPreview && resource.type === "image" && isPng) {
          validatePreviewPng(extracted.files.get(resource.path), resource.path);
        }
      }
      result.valid = true;
    } catch (error) {
      result.errors.push(structuredError(error, "INVALID_RESOURCE"));
    }
  }
  return result;
}

function validateStage(extracted, inputPath) {
  const result = baseResult(inputPath, "stage");
  const allowedStageFiles = new Set(["manifest.json", "preview.png"]);
  for (const name of extracted.fileNames) {
    if (!allowedStageFiles.has(name)) result.errors.push({
      code: "UNKNOWN_FILE", path: name, category: "correctable_errors", message: "Unknown stage package file: " + name
    });
  }
  if (extracted.files.has("preview.png")) validatePreviewPng(extracted.files.get("preview.png"));
  const stage = validateUniversalStagePackage(extracted.manifest);
  result.packageId = stage.metadata.id;
  result.assetIds = [stage.metadata.id];
  result.valid = result.errors.length === 0;
  return result;
}

async function run(inputPath) {
  const absolute = path.resolve(process.cwd(), inputPath);
  const info = await lstat(absolute);
  const isZip = info.isFile();
  if (!isZip && !info.isDirectory()) throw new TypeError("Package input must be a ZIP file or directory.");
  if (isZip && (info.size <= 0 || info.size > MAX_PACKAGE_ARCHIVE_BYTES)) throw new TypeError("ZIP file size is invalid or exceeds 20 MB.");
  const zipBytes = isZip ? await readFile(absolute) : null;
  const files = isZip ? null : await readPackageFolderEntries(absolute);
  const extracted = isZip ? extractUniversalPackageZip(zipBytes) : parsePackageManifest(files);
  const manifest = extracted.manifest;

  if (manifest.packageFormat === "fvm-universal-stage-package") return validateStage(extracted, inputPath);
  if (manifest.packageFormat === "fvm-universal-package") return validateUniversal(extracted, inputPath);
  if (manifest.assetType === "plant") return validatePlant(extracted, inputPath, isZip, zipBytes);
  if (manifest.assetType === "monster") return validateMonster(extracted, inputPath, isZip, zipBytes);
  throw new TypeError("Unsupported package format or legacy assetType.");
}

function usage() {
  return "Usage: npm run package:validate -- <zip|folder> [--json]";
}

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const positional = args.filter((arg) => arg !== "--json");
if (positional.length !== 1 || args.some((arg) => arg.startsWith("--") && arg !== "--json")) {
  process.stderr.write(usage() + "\n");
  process.exitCode = 2;
} else {
  const inputPath = positional[0];
  try {
    const result = normalizeValidationResult(await run(inputPath));
    if (jsonMode) process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    else {
      process.stdout.write((result.valid ? "VALID" : "INVALID") + " " + result.packageType + ": " + result.input + "\n");
      if (result.packageId) process.stdout.write("Package ID: " + result.packageId + "\n");
      for (const warning of result.warnings) process.stdout.write("WARNING " + warning.code + ": " + warning.message + "\n");
      for (const error of result.errors) process.stdout.write("ERROR " + error.code + (error.path ? " [" + error.path + "]" : "") + ": " + error.message + "\n");
    }
    process.exitCode = result.valid ? 0 : 1;
  } catch (error) {
    const result = normalizeValidationResult({
      valid: false,
      packageType: null,
      input: path.basename(inputPath),
      packageId: null,
      assetIds: [],
      warnings: [],
      errors: [structuredError(error)]
    });
    if (jsonMode) process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    else {
      process.stdout.write("INVALID package: " + result.input + "\n");
      for (const entry of result.errors) process.stdout.write("ERROR " + entry.code + (entry.path ? " [" + entry.path + "]" : "") + ": " + entry.message + "\n");
    }
    process.exitCode = 1;
  }
}
