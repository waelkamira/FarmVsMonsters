import { NextResponse, NextRequest } from "next/server.js";
import path from "node:path";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { verifyStudioSession } from "../../../../game/studio/signedSession.mjs";
import { extractUniversalPackageZip } from "../../../../game/studio/universalPackageZip.server.mjs";
import { resolveUniversalCapabilities } from "../../../../game/studio/capabilityRuntime.mjs";
import { readLocalRegistrySnapshot, writeLocalRegistryAtomically } from "../../../../game/studio/localRegistryStore.mjs";
import { withLocalStudioStateLock } from "../../../../game/studio/localJsonStore.mjs";
import { createImmutableAssetPath } from "../../../../game/studio/immutableAssetPath.mjs";
import { createStudioAssetRevision } from "../../../../game/studio/assetVersions.mjs";
import { atomicWriteFile } from "../../../../game/studio/atomicFile.mjs";
import { withFileRollback } from "../../../../game/studio/fileTransaction.mjs";
import { validatePlantPackage } from "../../../../game/studio/plantPackageImporter.mjs";
import { validateCutoutCharacterPackage } from "../../../../game/studio/cutoutPackageImporter.mjs";
import { executeUniversalImportWorkflow } from "../../../../game/studio/universalImportWorkflow.mjs";
import { createStudioCharacterIdentity } from "../../../../game/studio/studioAssetIdentity.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "fvm_studio_session";
const registryPath = () => path.join(process.cwd(), "game/data/studioAssetRegistry.json");
const authorized = (request) => verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "", request.cookies.get(COOKIE)?.value || "");

function pngSignature(bytes) {
  return bytes instanceof Uint8Array &&
    bytes.length >= 8 &&
    bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 &&
    bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10;
}

function legacyRecord(extracted, registry) {
  const manifest = extracted.manifest;
  if (manifest.assetType === "plant") {
    const projectileName = manifest.files?.projectile;
    const projectileBytes = extracted.files.get(projectileName);
    const packageProjectile = projectileBytes ? {
      id: String(projectileName).replace(/\.[^.]+$/, "").trim().toLowerCase(),
      path: "/assets/projectiles/plants/" + String(projectileName).replace(/\.[^.]+$/, "").trim().toLowerCase() + ".png",
      filename: projectileName,
      managed: false,
      frameCount: 8,
      rows: 2,
      columns: 4
    } : null;
    const result = validatePlantPackage({
      manifest,
      definition: extracted.files.has("plant-def.json") ? JSON.parse(Buffer.from(extracted.files.get("plant-def.json")).toString("utf8")) : null,
      previewBytes: extracted.files.get("preview.png"),
      rig: extracted.files.has("pvz-rig.json") ? JSON.parse(Buffer.from(extracted.files.get("pvz-rig.json")).toString("utf8")) : null,
      effects: extracted.files.has("pvz-effects.json") ? JSON.parse(Buffer.from(extracted.files.get("pvz-effects.json")).toString("utf8")) : null
    }, registry.assets, packageProjectile);
    return { result, previewBytes: extracted.files.get("preview.png"), externalId: null, projectileBytes, packageProjectile };
  }
  if (manifest.assetType === "monster") {
    const result = validateCutoutCharacterPackage({
      manifest,
      definition: JSON.parse(Buffer.from(extracted.files.get("monster-def.json")).toString("utf8")),
      rig: JSON.parse(Buffer.from(extracted.files.get("pvz-rig.json")).toString("utf8")),
      effects: JSON.parse(Buffer.from(extracted.files.get("pvz-effects.json")).toString("utf8"))
    });
    return {
      result: {
        id: result.id, externalId: result.externalId, type: "monster", name: result.name,
        cutoutRigProfile: { version: 1, rig: result.rig, sourceImage: result.preview, availableAnimations: result.availableAnimations, reviewedAnimations: result.reviewedAnimations, needsReview: result.needsReview },
        combat: { mode: "melee", hp: 150, damage: 30, cooldownMs: 1800, range: 170 },
        monsterStatusEffects: result.statusEffects
      },
      previewBytes: extracted.files.get("preview.png"),
      externalId: result.externalId
    };
  }
  throw new TypeError("Legacy package assetType is not supported by the universal importer.");
}


async function readIdentityCatalogRecords() {
  const records = [];
  for (const [file, key] of [
    ["public/assets/studio-plant-catalog.json", "plants"],
    ["public/assets/studio-monster-catalog.json", "monsters"],
    ["public/assets/studio-background-catalog.json", "backgrounds"]
  ]) {
    try {
      const document = JSON.parse(await readFile(path.join(process.cwd(), file), "utf8"));
      if (Array.isArray(document[key])) records.push(...document[key]);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return records;
}

export async function POST(request) {
  if (!authorized(request)) return NextResponse.json({ error: "سجّل الدخول إلى الاستديو أولاً." }, { status: 401 });
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "استيراد الحزم متاح من بيئة التطوير المحلية فقط." }, { status: 403 });
  let form;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "تعذر قراءة ملف الحزمة." }, { status: 400 }); }
  const upload = form.get("packageZip");
  if (!upload || typeof upload.arrayBuffer !== "function" || !upload.size) return NextResponse.json({ error: "اختر ملف ZIP للحزمة." }, { status: 400 });
  if (upload.size > 20 * 1024 * 1024) return NextResponse.json({ error: "حجم ZIP يتجاوز الحد المسموح (20 MB)." }, { status: 413 });

  return withLocalStudioStateLock(async () => {
    try {
      const extracted = extractUniversalPackageZip(Buffer.from(await upload.arrayBuffer()));
      const snapshot = await readLocalRegistrySnapshot(registryPath());
      const registry = snapshot.registry;
      let record;
      let previewBytes;
      let universalManifest = null;
      let projectileWrite = null;
      let universalResourceWrites = [];
      let validationReport = null;

      if (extracted.manifest.packageFormat === "fvm-universal-package") {
        const packageExternalId = String(extracted.manifest.assets?.[0]?.id || "");
        const externalMatches = registry.assets.filter((asset) => asset.externalId === packageExternalId);
        const legacyMatches = registry.assets.filter((asset) => asset.id === packageExternalId && !asset.externalId);
        const matches = [...externalMatches, ...legacyMatches];
        if (matches.length > 1) return NextResponse.json({ error: "More than one Studio asset is linked to this package identity.", code: "STUDIO_EXTERNAL_ID_AMBIGUOUS" }, { status: 409 });
        const existingAsset = matches[0] || null;
        const additionalIds = await readIdentityCatalogRecords();
        let conflictResolutions = {};
        const rawResolutions = String(form.get("conflictResolutions") || "");
        const expectedConflictFingerprint = String(form.get("expectedConflictFingerprint") || "");
        if (rawResolutions) {
          if (rawResolutions.length > 64 * 1024) {
            return NextResponse.json({ error: "Conflict resolution payload is too large.", code: "INVALID_CONFLICT_RESOLUTION" }, { status: 400 });
          }
          try {
            conflictResolutions = JSON.parse(rawResolutions);
            if (!conflictResolutions || typeof conflictResolutions !== "object" || Array.isArray(conflictResolutions)) {
              throw new TypeError("Conflict resolutions must be a JSON object.");
            }
          } catch (error) {
            return NextResponse.json({ error: error.message || "Invalid conflict resolutions.", code: "INVALID_CONFLICT_RESOLUTION" }, { status: 400 });
          }
          if (!expectedConflictFingerprint || !/^[a-f0-9]{64}$/.test(expectedConflictFingerprint)) {
            return NextResponse.json({ error: "Conflict review fingerprint is missing or invalid.", code: "STUDIO_CONFLICT_STALE" }, { status: 409 });
          }
          if (!existingAsset) {
            return NextResponse.json({ error: "The asset changed after conflict review. Review the import again.", code: "STUDIO_CONFLICT_STALE" }, { status: 409 });
          }
          const currentFingerprint = createHash("sha256").update(JSON.stringify(existingAsset)).digest("hex");
          if (currentFingerprint !== expectedConflictFingerprint) {
            return NextResponse.json({ error: "The asset changed after conflict review. Review the latest values before importing.", code: "STUDIO_CONFLICT_STALE" }, { status: 409 });
          }
        } else if (expectedConflictFingerprint) {
          return NextResponse.json({ error: "Conflict choices are missing.", code: "INVALID_CONFLICT_RESOLUTION" }, { status: 400 });
        }
        const workflow = await executeUniversalImportWorkflow({
          manifest: extracted.manifest,
          files: extracted.files,
          unknownFiles: extracted.unknownFiles,
          existingAsset,
          replaceExisting: String(form.get("replace") || "false") === "true",
          conflictResolutions,
          existingAssets: registry.assets,
          additionalIds,
          registry,
          projectRoot: process.cwd(),
          registryPath: registryPath(),
          writeRegistry: (target, next) => writeLocalRegistryAtomically(target, next, snapshot.sha),
          writeResource: (target, bytes) => atomicWriteFile(target, bytes)
        });
        if (!workflow.ok) {
          return NextResponse.json({
            error: workflow.error || "Universal package validation failed.",
            code: workflow.code,
            validation: workflow.validation,
            conflicts: workflow.conflicts || [],
            ...(workflow.code === "STUDIO_WRITE_CONFLICT" && existingAsset ? {
              conflictFingerprint: createHash("sha256").update(JSON.stringify(existingAsset)).digest("hex")
            } : {})
          }, { status: workflow.code === "ASSET_EXISTS" || workflow.code === "ASSET_TYPE_CONFLICT" || workflow.code === "STUDIO_WRITE_CONFLICT" || workflow.code === "STUDIO_CONFLICT_STALE" ? 409 : workflow.code === "INVALID_CONFLICT_RESOLUTION" ? 400 : 422 });
        }
        return NextResponse.json({
          success: true,
          operation: existingAsset ? "replaced" : "created",
          storage: "local",
          asset: { ...workflow.record, previewUrl: workflow.record.path },
          unknownFiles: extracted.unknownFiles,
          capabilities: resolveUniversalCapabilities(workflow.record),
          validation: workflow.validation,
          resourcePaths: workflow.record.universalPackage.resourcePaths,
          message: "Universal package imported as a draft. No assets were published."
        }, { status: existingAsset ? 200 : 201 });
      } else {
        const legacy = legacyRecord(extracted, registry);
        record = legacy.result;
        previewBytes = legacy.previewBytes;
        const packageExternalId = String(legacy.externalId || record.externalId || record.id || "");
        const externalMatches = registry.assets.filter((asset) => asset.externalId === packageExternalId);
        const legacyMatches = registry.assets.filter((asset) => asset.id === packageExternalId && !asset.externalId);
        const matches = [...externalMatches, ...legacyMatches];
        if (matches.length > 1) return NextResponse.json({ error: "More than one Studio asset is linked to this package identity.", code: "STUDIO_EXTERNAL_ID_AMBIGUOUS" }, { status: 409 });
        const existingLegacyAsset = matches[0] || null;
        if (existingLegacyAsset && existingLegacyAsset.type !== record.type) return NextResponse.json({ error: "Existing asset type conflicts with the package asset type.", code: "ASSET_TYPE_CONFLICT" }, { status: 409 });
        const identity = existingLegacyAsset?.id || createStudioCharacterIdentity(record.type, {
          assets: registry.assets,
          deletedAssetIds: registry.deletedAssetIds || [],
          additionalIds: await readIdentityCatalogRecords()
        }).id;
        record = { ...record, id: identity, externalId: packageExternalId };
        if (legacy.projectileBytes && legacy.packageProjectile) {
          const projectileRelative = createImmutableAssetPath("projectiles/plants", legacy.packageProjectile.id, ".png", legacy.projectileBytes);
          projectileWrite = { bytes: legacy.projectileBytes, relative: projectileRelative };
          record = {
            ...record,
            combat: record.combat ? {
              ...record.combat,
              projectile: {
                ...record.combat.projectile,
                path: "/assets/" + projectileRelative
              }
            } : record.combat
          };
        }
        record.universalPackage = {
          packageFormat: "fvm-universal-package",
          packageVersion: 1,
          schemaVersion: "1.0",
          packageId: packageExternalId,
          manifest: {
            packageFormat: "fvm-universal-package",
            packageVersion: 1,
            schemaVersion: "1.0",
            metadata: { packageId: packageExternalId, name: record.name },
            assets: [{ id: packageExternalId, type: record.type, name: record.name, componentIds: [] }],
            components: [],
            capabilities: [],
            relationships: [],
            resources: [{ id: "preview", path: "preview.png", type: "image", required: true }],
            dependencies: [],
            compatibility: { engine: "phaser", engineVersion: "3.90.0", minimumSchemaVersion: "1.0" }
          },
          unknownFiles: extracted.unknownFiles
        };
      }
      if (!pngSignature(previewBytes)) throw new TypeError("Package preview must be a PNG.");
      const capabilityResolution = resolveUniversalCapabilities(record);
      if (!capabilityResolution.valid) throw new TypeError(capabilityResolution.errors.join(" "));

      const existing = registry.assets.find((asset) => asset.id === record.id);
      const replace = String(form.get("replace") || "false") === "true";
      if (existing && !replace) return NextResponse.json({ error: "Asset ID already exists. Enable replace to create a versioned update.", code: "ASSET_EXISTS" }, { status: 409 });
      if (existing && existing.type !== record.type) return NextResponse.json({ error: "Existing asset type conflicts with the package asset type.", code: "ASSET_TYPE_CONFLICT" }, { status: 409 });
      const folder = ({ plant: "plants", monster: "monsters", character: "characters", machine: "machines", vehicle: "vehicles", mount: "mounts", weapon: "items", projectile: "projectiles", item: "items", stage: "stages" })[record.type] || "characters";
      const previewWrite = universalResourceWrites.find((write) => write.resource.id === record.universalPackage?.manifest?.assets?.[0]?.previewResourceId) ||
        universalResourceWrites.find((write) => write.resource.type === "image");
      const relative = previewWrite ? previewWrite.relative : createImmutableAssetPath(folder, record.id, ".png", previewBytes);
      const assetPath = previewWrite ? previewWrite.path : "/assets/" + relative;
      const now = new Date().toISOString();
      const nextRecord = {
        ...(existing || {}),
        ...record,
        filename: record.id + ".png",
        path: assetPath,
        rows: record.rows || 1,
        columns: record.columns || 1,
        frameCount: record.frameCount || 1,
        spriteSheet: record.spriteSheet || false,
        status: "draft",
        releaseRequest: null,
        publishedAt: null,
        testingAt: null,
        archivedAt: null,
        restoredFromVersion: null,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };
      const saved = createStudioAssetRevision(existing || null, nextRecord);
      const next = {
        ...registry,
        version: 1,
        assets: existing ? registry.assets.map((asset) => asset.id === record.id ? saved : asset) : [...registry.assets, saved],
        deletedAssetIds: Array.isArray(registry.deletedAssetIds) ? registry.deletedAssetIds : []
      };
      const target = path.join(process.cwd(), "public/assets", relative);
      const projectileTarget = projectileWrite ? path.join(process.cwd(), "public/assets", projectileWrite.relative) : null;
      const universalTargets = universalResourceWrites.map((write) => path.join(process.cwd(), "public/assets", write.relative));
      const registryTarget = registryPath();
      await withFileRollback([registryTarget, target, ...universalTargets, ...(projectileTarget ? [projectileTarget] : [])], async () => {
        await mkdir(path.dirname(target), { recursive: true });
        if (!previewWrite) await atomicWriteFile(target, previewBytes);
        for (const write of universalResourceWrites) {
          const writeTarget = path.join(process.cwd(), "public/assets", write.relative);
          await mkdir(path.dirname(writeTarget), { recursive: true });
          await atomicWriteFile(writeTarget, write.bytes);
        }
        if (projectileTarget) {
          await mkdir(path.dirname(projectileTarget), { recursive: true });
          await atomicWriteFile(projectileTarget, projectileWrite.bytes);
        }
        await writeLocalRegistryAtomically(registryPath(), next, snapshot.sha);
      });
      return NextResponse.json({
        success: true,
        operation: existing ? "replaced" : "created",
        storage: "local",
        asset: { ...saved, previewUrl: assetPath },
        unknownFiles: extracted.unknownFiles,
        capabilities: capabilityResolution,
        validation: validationReport || { valid: true, validContract: true, correctable_errors: [], missing_resources: [], unsupported_formats: [], unsupported_capabilities: [], incompatible_versions: [], security_violations: [], errors: [] },
        resourcePaths: record.universalPackage?.resourcePaths || {},
        message: "Universal package imported as a draft. No assets were published."
      }, { status: existing ? 200 : 201 });
    } catch (error) {
      const message = error.message || "Universal package validation failed.";
      const security = /unsafe|traversal|nul|absolute|script|javascript|executable/i.test(message);
      const category = security ? "security_violations" : error.code === "UNKNOWN_CAPABILITY" ? "unsupported_capabilities" : "correctable_errors";
      const code = security ? "UNIVERSAL_SECURITY_VIOLATION" : error.code || "INVALID_UNIVERSAL_PACKAGE";
      return NextResponse.json({
        error: message,
        code,
        validation: {
          valid: false,
          validContract: false,
          correctable_errors: category === "correctable_errors" ? [message] : [],
          missing_resources: [],
          unsupported_formats: [],
          unsupported_capabilities: category === "unsupported_capabilities" ? [message] : [],
          incompatible_versions: [],
          security_violations: security ? [message] : [],
          errors: [{ code, path: error.path || null, category, message }]
        }
      }, { status: 422 });
    }
  });
}
