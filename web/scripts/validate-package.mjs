#!/usr/bin/env node
import { lstat, realpath, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { extractPlantPackageFiles, extractPlantPackageZip } from "../game/studio/plantPackageZip.server.mjs";
import { extractCutoutPackageFiles, extractCutoutPackageZip } from "../game/studio/cutoutPackageZip.server.mjs";
import { extractUniversalPackageFiles, extractUniversalPackageZip } from "../game/studio/universalPackageZip.server.mjs";
import { validatePlantPackage } from "../game/studio/plantPackageImporter.mjs";
import { validateCutoutCharacterPackage } from "../game/studio/cutoutPackageImporter.mjs";
import { validateUniversalPackage } from "../game/studio/universalPackageValidator.mjs";
import { validateUniversalStagePackage } from "../game/studio/universalStagePackage.mjs";
import { buildUniversalResourceWrites } from "../game/studio/universalResourcePersistence.mjs";

const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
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
      if (isMetadataPath(normalizedRaw) || isMetadataPath(clean)) continue;
      if (info.isDirectory()) {
        await visit(absoluteEntry);
        continue;
      }
      if (!info.isFile()) throw new TypeError("Unsupported filesystem entry in package folder: " + clean);
      if (info.size <= 0 || info.size > MAX_ENTRY_BYTES) throw new TypeError("Package file size is invalid or exceeds 8 MB: " + clean);
      totalBytes += info.size;
      if (totalBytes > MAX_TOTAL_BYTES) throw new TypeError("Package folder exceeds the 20 MB total size limit.");
      if (files.has(clean)) throw new TypeError("Duplicate normalized package folder path: " + clean);
      files.set(clean, await readFile(absoluteEntry));
    }
  }

  await visit(root);
  if (!files.size) throw new TypeError("Package folder contains no files.");
  return files;
}

function validatePreviewPng(bytes, name = "preview.png") {
  const png = Buffer.from(bytes || []);
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_SIGNATURE) || png.toString("ascii", 12, 16) !== "IHDR") {
    throw new TypeError(name + " must be a valid PNG with an IHDR header.");
  }
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (!width || !height || width > 4096 || height > 4096) throw new TypeError(name + " dimensions must be between 1 and 4096 pixels.");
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
  return { code, path: error?.path || null, category, message };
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
    message: "electric-tree-fx.js is treated as untrusted source and is never executed."
  });
  return result;
}

function validateMonster(extracted, inputPath, isZip, zipBytes) {
  const result = baseResult(inputPath, "monster");
  const packageFiles = isZip ? extractCutoutPackageZip(zipBytes) : extractCutoutPackageFiles(extracted.files);
  const asset = validateCutoutCharacterPackage(packageFiles);
  result.valid = true;
  result.packageId = asset.id;
  result.assetIds = [asset.id];
  if (asset.needsReview?.length) result.warnings.push({
    code: "ANIMATIONS_NEED_REVIEW",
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
      result.valid = true;
    } catch (error) {
      result.errors.push(structuredError(error, "INVALID_RESOURCE"));
    }
  }
  return result;
}

function validateStage(extracted, inputPath) {
  const result = baseResult(inputPath, "stage");
  if (extracted.unknownFiles.length) {
    result.errors.push(...extracted.unknownFiles.map((name) => ({
      code: "UNKNOWN_FILE", path: name, category: "correctable_errors", message: "Unknown stage package file: " + name
    })));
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
    const result = await run(inputPath);
    if (jsonMode) process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    else {
      process.stdout.write((result.valid ? "VALID" : "INVALID") + " " + result.packageType + ": " + result.input + "\n");
      if (result.packageId) process.stdout.write("Package ID: " + result.packageId + "\n");
      for (const warning of result.warnings) process.stdout.write("WARNING " + warning.code + ": " + warning.message + "\n");
      for (const error of result.errors) process.stdout.write("ERROR " + error.code + (error.path ? " [" + error.path + "]" : "") + ": " + error.message + "\n");
    }
    process.exitCode = result.valid ? 0 : 1;
  } catch (error) {
    const result = {
      valid: false,
      packageType: null,
      input: path.basename(inputPath),
      packageId: null,
      assetIds: [],
      warnings: [],
      errors: [structuredError(error)]
    };
    if (jsonMode) process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    else {
      process.stdout.write("INVALID package: " + result.input + "\n");
      for (const entry of result.errors) process.stdout.write("ERROR " + entry.code + (entry.path ? " [" + entry.path + "]" : "") + ": " + entry.message + "\n");
    }
    process.exitCode = 1;
  }
}
