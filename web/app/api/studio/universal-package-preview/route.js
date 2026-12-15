import { NextResponse } from "next/server.js";
import { verifyStudioSession } from "../../../../game/studio/signedSession.mjs";
import { extractUniversalPackageZip } from "../../../../game/studio/universalPackageZip.server.mjs";
import { executeUniversalImportWorkflow } from "../../../../game/studio/universalImportWorkflow.mjs";
import { resolveUniversalCapabilities } from "../../../../game/studio/capabilityRuntime.mjs";
import { readLocalRegistrySnapshot } from "../../../../game/studio/localRegistryStore.mjs";
import path from "node:path";
import { readFile } from "node:fs/promises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "fvm_studio_session";
const registryPath = () => path.join(process.cwd(), "game/data/studioAssetRegistry.json");
const authorized = (request) => verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "", request.cookies.get(COOKIE)?.value || "");
const MIME_TYPES = Object.freeze({
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif"
});

function json(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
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
  if (!authorized(request)) return json({ error: "سجّل الدخول إلى الاستديو أولاً." }, 401);
  let form;
  try { form = await request.formData(); }
  catch { return json({ error: "تعذر قراءة ملف الحزمة." }, 400); }

  const upload = form.get("packageZip");
  if (!upload || typeof upload.arrayBuffer !== "function" || !upload.size) {
    return json({ error: "اختر ملف ZIP للحزمة." }, 400);
  }
  if (upload.size > 20 * 1024 * 1024) return json({ error: "حجم ZIP يتجاوز الحد المسموح (20 MB)." }, 413);

  try {
    const extracted = extractUniversalPackageZip(Buffer.from(await upload.arrayBuffer()));
    if (extracted.manifest?.packageFormat !== "fvm-universal-package") {
      return json({ error: "معاينة الذاكرة تدعم حزم المحتوى العامة فقط حالياً.", code: "PREVIEW_FORMAT_UNSUPPORTED" }, 422);
    }

    const snapshot = await readLocalRegistrySnapshot(registryPath());
    const packageExternalId = String(extracted.manifest.assets?.[0]?.id || "");
    const externalMatches = snapshot.registry.assets.filter((asset) => asset.externalId === packageExternalId);
    const legacyMatches = snapshot.registry.assets.filter((asset) => asset.id === packageExternalId && !asset.externalId);
    const matches = [...externalMatches, ...legacyMatches];
    if (matches.length > 1) return json({ error: "More than one Studio asset is linked to this package identity.", code: "STUDIO_EXTERNAL_ID_AMBIGUOUS" }, 409);
    const existingAsset = matches[0] || null;
    const additionalIds = await readIdentityCatalogRecords();
    const workflow = await executeUniversalImportWorkflow({
      manifest: extracted.manifest,
      files: extracted.files,
      unknownFiles: extracted.unknownFiles,
      existingAsset,
      replaceExisting: true,
      existingAssets: snapshot.registry.assets,
      additionalIds,
      registry: snapshot.registry,
      projectRoot: process.cwd(),
      previewOnly: true
    });
    if (!workflow.ok) {
      return json({
        error: workflow.error || "Universal package preview validation failed.",
        code: workflow.code,
        validation: workflow.validation,
        conflicts: workflow.conflicts || []
      }, 422);
    }

    const manifest = workflow.record.universalPackage.manifest;
    const primary = manifest.assets[0];
    const previewResource = manifest.resources.find((resource) => resource.id === primary.previewResourceId) ||
      workflow.writes.find((write) => write.resource.type === "image")?.resource;
    const previewWrite = previewResource && workflow.writes.find((write) => write.resource.id === previewResource.id);
    if (!previewWrite) return json({ error: "The package has no valid preview image resource.", code: "PREVIEW_RESOURCE_MISSING" }, 422);

    const format = String(previewWrite.resource.format || previewWrite.resource.path.split(".").pop()).toLowerCase();
    const mime = MIME_TYPES[format];
    if (!mime) return json({ error: "Unsupported preview image format.", code: "PREVIEW_FORMAT_UNSUPPORTED" }, 422);
    const previewDataUrl = "data:" + mime + ";base64," + Buffer.from(previewWrite.bytes).toString("base64");
    const memoryPaths = Object.fromEntries(workflow.writes.map((write) => [write.resource.id, "memory://" + write.resource.id]));
    const memoryAsset = {
      ...workflow.record,
      path: "memory://" + previewResource.id,
      previewUrl: "memory://" + previewResource.id,
      universalPackage: {
        ...workflow.record.universalPackage,
        resourcePaths: memoryPaths
      }
    };
    const temporaryRegistry = Object.freeze({
      version: 1,
      storage: "memory",
      persistent: false,
      assets: [memoryAsset]
    });
    const capabilities = resolveUniversalCapabilities(memoryAsset);
    const resources = workflow.writes.map((write) => ({
      id: write.resource.id,
      type: write.resource.type,
      path: write.resource.path,
      format: write.resource.format || write.resource.path.split(".").pop().toLowerCase(),
      required: Boolean(write.resource.required),
      size: write.bytes.length,
      sha256: write.sha256,
      storage: write.resource.id === previewResource.id ? "memory-bytes" : "memory-metadata",
      previewDataAvailable: write.resource.id === previewResource.id
    }));

    return json({
      success: true,
      previewOnly: true,
      temporaryRegistry,
      preview: {
        resourceId: previewResource.id,
        format,
        dataUrl: previewDataUrl
      },
      resources,
      unknownFiles: extracted.unknownFiles,
      validation: workflow.validation,
      capabilities,
      message: "Preview ready in temporary memory only. Nothing was imported, published, or written to registry/public assets."
    });
  } catch (error) {
    const message = error?.message || "Universal package preview failed.";
    const security = /unsafe|traversal|nul|absolute|script|javascript|executable/i.test(message);
    return json({
      error: message,
      code: security ? "PACKAGE_SECURITY_VIOLATION" : "UNIVERSAL_PREVIEW_FAILED",
      validation: {
        valid: false,
        security_violations: security ? [message] : [],
        errors: [{ code: security ? "PACKAGE_SECURITY_VIOLATION" : "UNIVERSAL_PREVIEW_FAILED", path: "package", category: security ? "security_violations" : "correctable_errors", message }]
      }
    }, 422);
  }
}
