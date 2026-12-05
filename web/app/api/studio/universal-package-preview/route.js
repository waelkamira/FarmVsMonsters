import { NextResponse } from "next/server.js";
import { verifyStudioSession } from "../../../../game/studio/signedSession.mjs";
import { extractUniversalPackageZip } from "../../../../game/studio/universalPackageZip.server.mjs";
import { executeUniversalImportWorkflow } from "../../../../game/studio/universalImportWorkflow.mjs";
import { resolveUniversalCapabilities } from "../../../../game/studio/capabilityRuntime.mjs";
import { readLocalRegistrySnapshot } from "../../../../game/studio/localRegistryStore.mjs";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "fvm_studio_session";
const MAX_STANDALONE_RESPONSE_BYTES = 4 * 1024 * 1024;
const registryPath = () => path.join(process.cwd(), "game/data/studioAssetRegistry.json");
const authorized = (request) => verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "", request.cookies.get(COOKIE)?.value || "");
const MIME_TYPES = Object.freeze({
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  json: "application/json"
});

function json(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(request) {
  if (!authorized(request)) return json({ error: "سجّل الدخول إلى الاستديو أولاً." }, 401);
  let form;
  try { form = await request.formData(); }
  catch { return json({ error: "تعذر قراءة ملف الحزمة." }, 400); }

  const includeRuntime = new URL(request.url).searchParams.get("includeRuntime") === "1";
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
    const workflow = await executeUniversalImportWorkflow({
      manifest: extracted.manifest,
      files: extracted.files,
      unknownFiles: extracted.unknownFiles,
      existingAsset: null,
      replaceExisting: true,
      existingAssets: snapshot.registry.assets,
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
    const runtimeBytes = workflow.writes.reduce((total, write) => total + write.bytes.length, 0);
    if (includeRuntime && runtimeBytes > 3 * 1024 * 1024) {
      return json({ error: "Runtime preview resources exceed the 3 MB standalone response limit.", code: "PREVIEW_RUNTIME_TOO_LARGE" }, 413);
    }
    const resources = workflow.writes.map((write) => ({
      id: write.resource.id,
      type: write.resource.type,
      path: write.resource.path,
      format: write.resource.format || write.resource.path.split(".").pop().toLowerCase(),
      required: Boolean(write.resource.required),
      size: write.bytes.length,
      sha256: write.sha256,
      storage: includeRuntime || write.resource.id === previewResource.id ? "memory-bytes" : "memory-metadata",
      previewDataAvailable: includeRuntime || write.resource.id === previewResource.id
    }));
    const runtimeResources = includeRuntime ? workflow.writes.map((write) => {
      const format = String(write.resource.format || write.resource.path.split(".").pop()).toLowerCase();
      const runtimeMime = MIME_TYPES[format];
      if (!runtimeMime) throw new TypeError("Unsupported standalone resource format: " + format);
      return {
        id: write.resource.id,
        type: write.resource.type,
        path: write.resource.path,
        format,
        mime: runtimeMime,
        size: write.bytes.length,
        sha256: write.sha256,
        dataUrl: "data:" + runtimeMime + ";base64," + Buffer.from(write.bytes).toString("base64")
      };
    }) : undefined;

    const responseBody = {
      success: true,
      previewOnly: true,
      temporaryRegistry,
      preview: {
        resourceId: previewResource.id,
        format,
        ...(!includeRuntime ? { dataUrl: previewDataUrl } : {})
      },
      resources,
      ...(includeRuntime ? { runtimeResources, runtimeBytes } : {}),
      unknownFiles: extracted.unknownFiles,
      validation: workflow.validation,
      capabilities,
      message: "Preview ready in temporary memory only. Nothing was imported, published, or written to registry/public assets."
    };
    if (includeRuntime && Buffer.byteLength(JSON.stringify(responseBody)) > MAX_STANDALONE_RESPONSE_BYTES) {
      return json({ error: "Standalone preview response exceeds the 4 MB serverless response budget.", code: "PREVIEW_RUNTIME_RESPONSE_TOO_LARGE" }, 413);
    }
    return json(responseBody);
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
