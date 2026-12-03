import { NextResponse } from "next/server";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { verifyStudioSession } from "../../../../game/studio/signedSession.mjs";
import { createImmutableAssetPath } from "../../../../game/studio/immutableAssetPath.mjs";
import { createStudioAssetRevision } from "../../../../game/studio/assetVersions.mjs";
import { createStudioMonsterProfile } from "../../../../game/studio/monsterProfiles.mjs";
import { createStudioPlantCombatProfile } from "../../../../game/studio/plantProfiles.mjs";
import { normalizeMonsterBehavior } from "../../../../game/studio/monsterEventRuntime.mjs";
import { createMonsterLifecycle, computeMonsterConfigHash, legacyStatusForStage } from "../../../../game/studio/monsterLifecycle.mjs";
import { readLocalRegistrySnapshot, writeLocalRegistryAtomically } from "../../../../game/studio/localRegistryStore.mjs";
import { withLocalStudioStateLock } from "../../../../game/studio/localJsonStore.mjs";
import { atomicWriteFile } from "../../../../game/studio/atomicFile.mjs";
import { withFileRollback } from "../../../../game/studio/fileTransaction.mjs";
import { extractCutoutPackageZip } from "../../../../game/studio/cutoutPackageZip.server.mjs";
import { validateCutoutCharacterPackage } from "../../../../game/studio/cutoutPackageImporter.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "fvm_studio_session";
const registryPath = () => path.join(process.cwd(), "game/data/studioAssetRegistry.json");

function authorized(request) {
  return verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "", request.cookies.get(COOKIE)?.value || "");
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
    const existing = registry.assets.find((asset) => asset.id === validated.id);
    if (existing) return NextResponse.json({ error: "المعرّف " + validated.id + " موجود مسبقاً في مكتبة الاستديو. لم يتم استبدال أي أصل." }, { status: 409 });
    const tombstones = Array.isArray(registry.deletedAssetIds) ? registry.deletedAssetIds : [];
    if (tombstones.some((entry) => (typeof entry === "string" ? entry : entry?.id) === validated.id)) {
      return NextResponse.json({ error: "هذا المعرّف محذوف ومسجل كعلامة حذف. لا يمكن إعادة إدخاله من مستورد الحزم." }, { status: 409 });
    }

    const relative = createImmutableAssetPath("monsters", validated.id, ".png", extracted.previewBytes);
    const assetPath = "/assets/" + relative;
    const now = new Date().toISOString();
    const monsterProfile = createStudioMonsterProfile({});
    const monsterBehavior = normalizeMonsterBehavior({}).behavior;
    const monsterStatusEffects = validated.statusEffects;
    const combat = createStudioPlantCombatProfile({ behavior: "melee", hp: 150, damage: 30, cooldownMs: 1800 });
    const lifecycle = createMonsterLifecycle({ stage: "draft" });
    const productionConfig = {
      path: assetPath, singleImageProfile: null, monsterProfile,
      combat,
      monsterBehavior, monsterStatusEffects, stateAnimations: {}, fxProfile: null,
      effects: [], effectAnchors: null, projectileImpactAnchor: null, flipX: false,
      cutoutRigProfile: { version: 1, rig: extracted.rig, sourceImage: extracted.definition.sourceImage, availableAnimations: validated.availableAnimations, needsReview: validated.needsReview, locomotion: extracted.definition.locomotion || {} }
    };
    const record = createStudioAssetRevision(null, {
      id: validated.id, externalId: validated.externalId, type: "monster", name: validated.name,
      filename: validated.id + ".png", path: assetPath, rows: 1, columns: 1, frameCount: 1,
      spriteSheet: false, status: legacyStatusForStage("draft"), releaseRequest: null,
      publishedAt: null, testingAt: null, archivedAt: null, restoredFromVersion: null,
      createdAt: now, updatedAt: now, combat,
      monsterProfile, monsterBehavior, monsterStatusEffects, cutoutRigProfile: productionConfig.cutoutRigProfile,
      monsterProductionProfile: {
        version: 3, behavior: monsterBehavior, lifecycle,
        configHash: computeMonsterConfigHash(productionConfig)
      }
    });
    const next = {
      ...registry, version: 1, assets: [...registry.assets, record],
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
      success: true, operation: "created", storage: "local",
      asset: { ...record, previewUrl: assetPath },
      message: "تم استيراد " + validated.externalId + " إلى مكتبة الوحوش كمسودة. الحركة المتاحة حالياً: walk فقط."
    }, { status: 201 });
  }).catch((error) => NextResponse.json({ error: error.message || "تعذر استيراد الحزمة." }, { status: error.code === "STUDIO_WRITE_CONFLICT" ? 409 : 500 }));
}
