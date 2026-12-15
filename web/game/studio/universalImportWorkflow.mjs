import path from "node:path";
import { readFile, writeFile, mkdir, unlink, stat } from "node:fs/promises";
import { validateUniversalPackage } from "./universalPackageValidator.mjs";
import { buildUniversalResourceWrites } from "./universalResourcePersistence.mjs";
import { createStudioAssetRevision } from "./assetVersions.mjs";
import { createStudioCharacterIdentity } from "./studioAssetIdentity.mjs";
import { mergeRecord } from "./recordMerge.mjs";

async function readBytes(filePath) {
  try { return await readFile(filePath); } catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

export async function executeUniversalImportWorkflow({
  manifest,
  files,
  unknownFiles = [],
  existingAsset = null,
  replaceExisting = false,
  conflictResolutions = {},
  existingAssets = [],
  additionalIds = [],
  registry = null,
  projectRoot,
  registryPath,
  writeRegistry = null,
  writeResource = null,
  latePersistenceFailure = null,
  previewOnly = false
}) {
  const fileNames = ["manifest.json", ...[...files.keys()].filter((name) => name !== "manifest.json")];
  const validation = validateUniversalPackage(manifest, fileNames, unknownFiles);
  if (!validation.valid) {
    return { ok: false, code: "UNIVERSAL_VALIDATION_FAILED", validation };
  }
  const resolved = validation.resolved.manifest;
  const primary = resolved.assets[0];
  if (existingAsset && !replaceExisting) {
    return { ok:false, code:"ASSET_EXISTS", validation, error:"Asset ID already exists. Enable replace to create a versioned update." };
  }
  if (!["plant", "monster"].includes(primary.type)) {
    return { ok: false, code: "UNSUPPORTED_CHARACTER_TYPE", validation, error: "Universal character imports support plants and monsters only." };
  }
  if (existingAsset && existingAsset.type !== primary.type) {
    return { ok:false, code:"ASSET_TYPE_CONFLICT", validation, error:"Existing asset type conflicts with the package asset type." };
  }
  const studioAssetId = existingAsset?.id || createStudioCharacterIdentity(primary.type, {
    assets: existingAssets,
    deletedAssetIds: registry?.deletedAssetIds || [],
    additionalIds
  }).id;
  const writes = buildUniversalResourceWrites(studioAssetId, resolved.resources, files);
  const previewResource = resolved.resources.find((resource) => resource.id === primary.previewResourceId) ||
    resolved.resources.find((resource) => resource.type === "image");
  if (!previewResource) throw new TypeError("Universal package requires a preview image resource.");
  const previewWrite = writes.find((write) => write.resource.id === previewResource.id);
  if (!previewWrite) throw new TypeError("Universal preview resource is missing or unsupported.");

  const now = new Date().toISOString();
  const incomingRecord = {
    id: studioAssetId,
    externalId: primary.id,
    type: primary.type,
    name: primary.name,
    filename: studioAssetId + ".png",
    path: previewWrite.path,
    rows: 1,
    columns: 1,
    frameCount: 1,
    spriteSheet: false,
    universalPackage: {
      packageFormat: resolved.packageFormat,
      packageVersion: resolved.packageVersion,
      schemaVersion: resolved.schemaVersion,
      packageId: resolved.metadata.packageId,
      manifest: resolved,
      resourcePaths: Object.fromEntries(writes.map((write) => [write.resource.id, write.path])),
      unknownFiles
    }
  };
  const merged = mergeRecord(existingAsset, incomingRecord, conflictResolutions);
  if (!merged.ok) {
    return {
      ok: false,
      code: merged.code || "STUDIO_WRITE_CONFLICT",
      validation,
      conflicts: merged.conflicts,
      error: "Package changes conflict with Studio-authored fields. No record or resource was saved."
    };
  }
  const record = createStudioAssetRevision(existingAsset || null, {
    ...merged.record,
    status: "draft",
    releaseRequest: null,
    publishedAt: null,
    testingAt: null,
    archivedAt: null,
    restoredFromVersion: null,
    createdAt: existingAsset?.createdAt || now,
    updatedAt: now
  });
  const nextRegistry = {
    ...(registry || { version:1, assets:[] }),
    version: 1,
    assets: existingAsset
      ? (registry?.assets || existingAssets || []).map((asset) => asset.id === existingAsset.id ? record : asset)
      : [...(registry?.assets || existingAssets || []), record],
    deletedAssetIds: Array.isArray(registry?.deletedAssetIds) ? registry.deletedAssetIds : []
  };

  if (previewOnly) {
    return {
      ok: true,
      code: "UNIVERSAL_PREVIEW_READY",
      validation,
      record,
      registry: nextRegistry,
      writes,
      previewOnly: true
    };
  }

  const mutationPaths = [];
  const snapshots = new Map();
  for (const write of writes) {
    const target = path.join(projectRoot, "public/assets", write.relative);
    mutationPaths.push(target);
  }
  if (registryPath) mutationPaths.push(registryPath);
  for (const target of mutationPaths) snapshots.set(target, await readBytes(target));

  try {
    for (const write of writes) {
      const target = path.join(projectRoot, "public/assets", write.relative);
      await mkdir(path.dirname(target), { recursive: true });
      if (writeResource) await writeResource(target, write.bytes);
      else await writeFile(target, write.bytes);
    }
    if (typeof latePersistenceFailure === "function") await latePersistenceFailure({ record, registry: nextRegistry, writes });
    if (registryPath) {
      if (writeRegistry) await writeRegistry(registryPath, nextRegistry);
      else await writeFile(registryPath, JSON.stringify(nextRegistry, null, 2) + "\n");
    }
  } catch (error) {
    for (const target of [...mutationPaths].reverse()) {
      const snapshot = snapshots.get(target);
      if (snapshot === null) await unlink(target).catch((rollbackError) => { if (rollbackError.code !== "ENOENT") throw rollbackError; });
      else if (snapshot) await mkdir(path.dirname(target), { recursive:true }).catch(() => {}), await writeFile(target, snapshot);
    }
    return { ok:false, code:error.code || "UNIVERSAL_IMPORT_ROLLBACK", validation, error:error.message || "Universal import persistence failed.", rolledBack:true };
  }
  return { ok:true, code:"UNIVERSAL_IMPORTED", validation, record, registry:nextRegistry, writes };
}
