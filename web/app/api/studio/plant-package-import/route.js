import { NextResponse } from "next/server";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { verifyStudioSession } from "../../../../game/studio/signedSession.mjs";
import { createImmutableAssetPath } from "../../../../game/studio/immutableAssetPath.mjs";
import { createStudioAssetRevision } from "../../../../game/studio/assetVersions.mjs";
import { readLocalRegistrySnapshot, writeLocalRegistryAtomically } from "../../../../game/studio/localRegistryStore.mjs";
import { withLocalStudioStateLock } from "../../../../game/studio/localJsonStore.mjs";
import { atomicWriteFile } from "../../../../game/studio/atomicFile.mjs";
import { withFileRollback } from "../../../../game/studio/fileTransaction.mjs";
import { extractPlantPackageZip } from "../../../../game/studio/plantPackageZip.server.mjs";
import { MAX_PACKAGE_ARCHIVE_BYTES } from "../../../../game/studio/safeZipReader.server.mjs";
import { validatePlantPackage } from "../../../../game/studio/plantPackageImporter.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "fvm_studio_session";
const registryPath = () => path.join(process.cwd(), "game/data/studioAssetRegistry.json");
const authorized = request => verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "", request.cookies.get(COOKIE)?.value || "");

export async function POST(request) {
  if (!authorized(request)) return NextResponse.json({ error: "سجّل الدخول إلى الاستديو أولاً." }, { status: 401 });
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "استيراد الحزم متاح من بيئة التطوير المحلية فقط." }, { status: 403 });
  let form;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "تعذر قراءة ملف الحزمة." }, { status: 400 }); }
  const upload = form.get("packageZip");
  if (!upload || typeof upload.arrayBuffer !== "function" || !upload.size) return NextResponse.json({ error: "اختر ملف ZIP لحزمة نبات." }, { status: 400 });
  if (upload.size > MAX_PACKAGE_ARCHIVE_BYTES) return NextResponse.json({ error: "حجم ZIP يتجاوز الحد المسموح (20 MB)." }, { status: 413 });

  let extracted, validated;
  try {
    extracted = extractPlantPackageZip(Buffer.from(await upload.arrayBuffer()));
  } catch (error) {
    return NextResponse.json({ error: error.message || "حزمة النبات غير صالحة." }, { status: 422 });
  }

  return withLocalStudioStateLock(async () => {
    const snapshot = await readLocalRegistrySnapshot(registryPath());
    const registry = snapshot.registry;
    let validatedAssets;
    const packageId = String(extracted.definition?.id || extracted.manifest?.assetId || "").trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(packageId) || packageId.length > 64) {
      return NextResponse.json({ error: "معرّف النبات داخل الحزمة غير صالح." }, { status: 422 });
    }
    const projectileRelative = extracted.projectileBytes
      ? createImmutableAssetPath("projectiles/plants", packageId + "-orb-projectile", ".png", extracted.projectileBytes)
      : null;
    const packageProjectile = projectileRelative ? {
      id: packageId + "-orb-projectile",
      path: "/assets/" + projectileRelative,
      filename: packageId + "-orb-projectile.png",
      managed: false,
      ...extracted.projectileGrid
    } : null;
    try { validatedAssets = validatePlantPackage(extracted, registry.assets, packageProjectile); }
    catch (error) { return NextResponse.json({ error: error.message || "حزمة النبات غير صالحة." }, { status: 422 }); }
    const existing = registry.assets.find(asset => asset.id === validatedAssets.id);
    const replaceExisting = String(form.get("replace") || "false") === "true";
    const tombstones = Array.isArray(registry.deletedAssetIds) ? registry.deletedAssetIds : [];
    if (tombstones.some(entry => (typeof entry === "string" ? entry : entry?.id) === validatedAssets.id)) {
      return NextResponse.json({ error: "هذا المعرّف محذوف ومسجل كعلامة حذف، ولا يمكن إحياؤه من مستورد الحزم." }, { status: 409 });
    }
    if (existing && !replaceExisting) return NextResponse.json({ error: "المعرّف " + validatedAssets.id + " موجود مسبقاً. فعّل خيار استبدال النسخة الحالية لتحديث النبات مع حفظ الإصدار السابق.", code: "ASSET_EXISTS" }, { status: 409 });
    if (existing && existing.type !== "plant") return NextResponse.json({ error: "الأصل الموجود ليس نباتاً؛ لم يتم استبداله." }, { status: 409 });

    const relative = createImmutableAssetPath("plants", validatedAssets.id, ".png", extracted.previewBytes);
    const assetPath = "/assets/" + relative;
    const now = new Date().toISOString();
    const nextRecord = {
      ...(existing || {}), ...validatedAssets,
      filename: validatedAssets.id + ".png", path: assetPath,
      status: "draft", releaseRequest: null, publishedAt: null, testingAt: null, archivedAt: null,
      restoredFromVersion: null, createdAt: existing?.createdAt || now, updatedAt: now
    };
    const record = createStudioAssetRevision(existing || null, nextRecord);
    const next = {
      ...registry, version: 1,
      assets: existing ? registry.assets.map(asset => asset.id === validatedAssets.id ? record : asset) : [...registry.assets, record],
      deletedAssetIds: tombstones
    };
    const target = path.join(process.cwd(), "public/assets", relative);
    const projectileTarget = projectileRelative
      ? path.join(process.cwd(), "public/assets", projectileRelative)
      : null;
    try {
      await withFileRollback([target, ...(projectileTarget ? [projectileTarget] : [])], async () => {
        await mkdir(path.dirname(target), { recursive: true });
        await atomicWriteFile(target, extracted.previewBytes);
        if (projectileTarget) {
          await mkdir(path.dirname(projectileTarget), { recursive: true });
          await atomicWriteFile(projectileTarget, extracted.projectileBytes);
        }
        await writeLocalRegistryAtomically(registryPath(), next, snapshot.sha);
      });
    } catch (error) {
      return NextResponse.json({ error: error.message || "تعذر حفظ حزمة النبات." }, { status: error.code === "STUDIO_WRITE_CONFLICT" ? 409 : 500 });
    }
    return NextResponse.json({
      success: true, operation: existing ? "replaced" : "created", storage: "local",
      asset: { ...record, previewUrl: assetPath },
      message: (existing ? "تم تحديث " : "تم استيراد ") + validatedAssets.id + " في مكتبة النباتات كمسودة. لم يتم نشره."
    }, { status: existing ? 200 : 201 });
  }).catch(error => NextResponse.json({ error: error.message || "تعذر استيراد حزمة النبات.", ...(error.code ? { code: error.code } : {}) }, { status: error.code === "STUDIO_WRITE_CONFLICT" ? 409 : 500 }));
}
