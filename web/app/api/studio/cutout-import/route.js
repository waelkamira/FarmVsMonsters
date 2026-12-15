import { NextResponse } from "next/server.js";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { verifyStudioSession } from "../../../../game/studio/signedSession.mjs";
import { createImmutableAssetPath } from "../../../../game/studio/immutableAssetPath.mjs";
import { createStudioAssetRevision } from "../../../../game/studio/assetVersions.mjs";
import { createStudioCharacterIdentity } from "../../../../game/studio/studioAssetIdentity.mjs";
import { createStudioMonsterProfile } from "../../../../game/studio/monsterProfiles.mjs";
import { createStudioPlantCombatProfile } from "../../../../game/studio/plantProfiles.mjs";
import { normalizeMonsterBehavior } from "../../../../game/studio/monsterEventRuntime.mjs";
import { createMonsterLifecycle, createMonsterProductionConfig, computeMonsterConfigHash, legacyStatusForStage } from "../../../../game/studio/monsterLifecycle.mjs";
import { readLocalRegistrySnapshot, writeLocalRegistryAtomically } from "../../../../game/studio/localRegistryStore.mjs";
import { withLocalStudioStateLock } from "../../../../game/studio/localJsonStore.mjs";
import { atomicWriteFile } from "../../../../game/studio/atomicFile.mjs";
import { withFileRollback } from "../../../../game/studio/fileTransaction.mjs";
import { extractCutoutPackageZip } from "../../../../game/studio/cutoutPackageZip.server.mjs";
import { validateCutoutCharacterPackage } from "../../../../game/studio/cutoutPackageImporter.mjs";
import { mergeCutoutAnimationReviewState } from "../../../../game/studio/cutoutAnimationReview.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "fvm_studio_session";
const registryPath = () => path.join(process.cwd(), "game/data/studioAssetRegistry.json");

function authorized(request) {
  return verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "", request.cookies.get(COOKIE)?.value || "");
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
  if (!upload || typeof upload.arrayBuffer !== "function" || !upload.size) return NextResponse.json({ error: "اختر ملف M003.zip أو حزمة وحش صحيحة." }, { status: 400 });
  if (upload.size > 20 * 1024 * 1024) return NextResponse.json({ error: "حجم ZIP يتجاوز الحد المسموح (20 MB)." }, { status: 413 });

  let extracted, validated;
  try {
    extracted = extractCutoutPackageZip(Buffer.from(await upload.arrayBuffer()));
    validated = validateCutoutCharacterPackage(extracted);
  } catch (error) {
    return NextResponse.json({ error: error.message || "حزمة الوحش غير صالحة." }, { status: 422 });
  }

  return withLocalStudioStateLock(async () => {
    const snapshot = await readLocalRegistrySnapshot(registryPath());
    const registry = snapshot.registry;
    const packageExternalId = String(validated.externalId || validated.id);
    const matches = registry.assets.filter((asset) => asset.externalId === packageExternalId || (asset.id === packageExternalId && !asset.externalId));
    if (matches.length > 1) return NextResponse.json({ error: "أكثر من شخصية Studio مرتبطة بمعرّف الحزمة هذا.", code: "STUDIO_EXTERNAL_ID_AMBIGUOUS" }, { status: 409 });
    const existing = matches[0] || null;
    const replaceExisting = String(form.get("replace") || "false") === "true";
    const tombstones = Array.isArray(registry.deletedAssetIds) ? registry.deletedAssetIds : [];
    const studioAssetId = existing?.id || createStudioCharacterIdentity("monster", {
      assets: registry.assets, deletedAssetIds: tombstones, additionalIds: await readIdentityCatalogRecords()
    }).id;
    if (tombstones.some((entry) => (typeof entry === "string" ? entry : entry?.id) === studioAssetId)) {
      return NextResponse.json({ error: "هذه الهوية محذوفة ومسجلة كعلامة حذف ولا يمكن إحياؤها من مستورد الحزم." }, { status: 409 });
    }
    if (existing && !replaceExisting) {
      return NextResponse.json({ error: "الوحش المرتبط بالحزمة موجود مسبقاً. فعّل خيار استبدال النسخة الحالية لحفظ إصدار جديد.", code: "ASSET_EXISTS" }, { status: 409 });
    }
    if (existing && existing.type !== "monster") {
      return NextResponse.json({ error: "الأصل الموجود ليس وحشاً؛ لم يتم استبداله." }, { status: 409 });
    }

    const relative = createImmutableAssetPath("monsters", studioAssetId, ".png", extracted.previewBytes);
    const assetPath = "/assets/" + relative;
    const now = new Date().toISOString();
    const monsterProfile = existing?.monsterProfile || createStudioMonsterProfile({});
    const behaviorInput = existing?.monsterProductionProfile?.behavior || existing?.monsterBehavior || {};
    const normalizedBehavior = normalizeMonsterBehavior(behaviorInput);
    if (!normalizedBehavior.valid) {
      return NextResponse.json({ error: "إعدادات أحداث الوحش الموجود غير صالحة ولا يمكن تحديث الحزمة فوقها.", details: normalizedBehavior.errors }, { status: 409 });
    }
    const monsterBehavior = normalizedBehavior.behavior;
    const monsterStatusEffects = existing?.monsterStatusEffects || validated.statusEffects;
    const combat = existing?.combat || createStudioPlantCombatProfile({ behavior: "melee", hp: 150, damage: 30, cooldownMs: 1800 });
    const cutoutRigProfile = mergeCutoutAnimationReviewState(existing?.cutoutRigProfile, {
      version: 1, rig: extracted.rig, sourceImage: extracted.definition.sourceImage,
      availableAnimations: validated.availableAnimations, reviewedAnimations: validated.reviewedAnimations, needsReview: validated.needsReview,
      locomotion: extracted.definition.locomotion || {}
    }, { reviewedAt: now, packageVersion: extracted.manifest.packageVersion });
    const productionConfig = {
      path: assetPath, singleImageProfile: null, cutoutRigProfile, monsterProfile,
      combat, monsterBehavior, monsterStatusEffects,
      stateAnimations: {}, fxProfile: existing?.fxProfile || null,
      effects: existing?.effects || [], effectAnchors: existing?.effectAnchors || null,
      projectileImpactAnchor: existing?.projectileImpactAnchor || null, flipX: Boolean(existing?.flipX)
    };
    const lifecycle = createMonsterLifecycle({ stage: "draft" });
    const production = {
      ...(existing?.monsterProductionProfile || {}),
      version: 3, behavior: monsterBehavior, lifecycle, activeTestSession: null,
      configHash: computeMonsterConfigHash(createMonsterProductionConfig(productionConfig))
    };
    const nextRecord = {
      ...(existing || {}),
      id: studioAssetId, externalId: packageExternalId, type: "monster", name: validated.name,
      filename: studioAssetId + ".png", path: assetPath, rows: 1, columns: 1, frameCount: 1,
      spriteSheet: false, animationProfile: null, rigProfile: null, singleImageProfile: null,
      stateAnimations: {}, animationStates: [],
      status: legacyStatusForStage("draft"), releaseRequest: null,
      publishedAt: null, testingAt: null, archivedAt: null, restoredFromVersion: null,
      createdAt: existing?.createdAt || now, updatedAt: now, combat,
      monsterProfile, monsterBehavior, monsterStatusEffects, cutoutRigProfile,
      monsterProductionProfile: production
    };
    const record = createStudioAssetRevision(existing || null, nextRecord);
    const next = {
      ...registry, version: 1,
      assets: existing
        ? registry.assets.map((asset) => asset.id === studioAssetId ? record : asset)
        : [...registry.assets, record],
      deletedAssetIds: tombstones
    };
    const target = path.join(process.cwd(), "public/assets", relative);
    try {
      await withFileRollback([target], async () => {
        await mkdir(path.dirname(target), { recursive: true });
        await atomicWriteFile(target, extracted.previewBytes);
        await writeLocalRegistryAtomically(registryPath(), next, snapshot.sha);
      });
    } catch (error) {
      return NextResponse.json({ error: error.message || "تعذر حفظ حزمة الوحش." }, { status: error.code === "STUDIO_WRITE_CONFLICT" ? 409 : 500 });
    }
    return NextResponse.json({
      success: true, operation: existing ? "replaced" : "created", storage: "local",
      asset: { ...record, previewUrl: assetPath },
      message: (existing ? "تم تحديث " : "تم استيراد ") + validated.externalId + " في مكتبة الوحوش كمسودة. الحركات المعتمدة: " + cutoutRigProfile.reviewedAnimations.join("، ") + "."
    }, { status: existing ? 200 : 201 });
  }).catch((error) => NextResponse.json({ error: error.message || "تعذر استيراد الحزمة." }, { status: error.code === "STUDIO_WRITE_CONFLICT" ? 409 : 500 }));
}
