import { STUDIO_ASSET_TYPES, STUDIO_ID_PATTERN } from "./assetTypes.mjs";
import { validateStudioPlantCombatProfile } from "./plantProfiles.mjs";
import { validateStudioAnimationProfile } from "./animationProfiles.mjs";
import { validateSkeletalRigProfile } from "./skeletalAnimation.mjs";
import { createStudioMonsterProfile } from "./monsterProfiles.mjs";
import { buildAssetDependencyReport } from "./assetDependencies.mjs";
import { validateCharacterStateAnimations } from "./characterStateAnimations.mjs";
import { validateProjectileImpactAnchor } from "./projectileImpactAnchor.mjs";
import { normalizeMonsterBehavior } from "./monsterEventRuntime.mjs";
import { computeMonsterConfigHash, isTestRecordValidFor, legacyStatusForStage, isMonsterStage, createMonsterProductionConfig } from "./monsterLifecycle.mjs";
import { isKnownEffectId } from "../vfx/effects/effectLibrary.mjs";
import soundAssets from "../data/sound-assets.json" with { type: "json" };
import effectSoundAssets from "../data/effect-sound-assets.json" with { type: "json" };

export const STUDIO_ASSET_LIFECYCLE_STATES = Object.freeze(["draft", "testing", "approved", "published", "archived"]);

export function isPlayerReleaseEligibleAsset(asset) {
  const pendingRequest = Boolean(
    asset?.releaseRequest?.number &&
    asset.releaseRequest.state !== "merged"
  );
  return asset?.status === "published" &&
    !pendingRequest &&
    asset.assetAvailability !== "awaiting-upload";
}

export function safeAssetPath(value) {
  if (typeof value !== "string" || !value.startsWith("/assets/")) return false;
  if (/[?#\\\x00-\x1f\x7f]/.test(value) || /%(?:2f|5c)/i.test(value)) return false;
  let decoded;
  try { decoded = decodeURIComponent(value); }
  catch { return false; }
  if (!decoded.startsWith("/assets/") || /[?#\\\x00-\x1f\x7f]/.test(decoded)) return false;
  const segments = decoded.slice("/assets/".length).split("/");
  return segments.length > 0 && segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

export function collectStudioAssetFilePaths(assets) {
  const paths = (Array.isArray(assets) ? assets : []).flatMap((asset) => [
    asset?.path,
    asset?.atlas?.jsonPath,
    asset?.atlas?.imagePath,
    asset?.atlasMetadataPath,
    asset?.atlasAnimationMetadataPath,
    asset?.audio?.path,
    asset?.sound?.path,
    asset?.combat?.projectile?.path,
    ...Object.values(asset?.stateAnimations || {}).map((state) => state?.path),
    ...(Array.isArray(asset?.animationStates) ? asset.animationStates.map((state) => state?.path) : []),
    ...Object.values(asset?.monsterProductionProfile?.behavior?.events || asset?.monsterBehavior?.events || {})
      .flatMap((event) => (event?.steps || [])
        .filter((step) => step?.kind === "sound")
        .flatMap((step) => (step?.sounds || []).map((sound) => sound?.path))),
    ...(asset?.monsterProductionProfile?.behavior?.attacks || asset?.monsterBehavior?.attacks || [])
      .map((attack) => attack?.projectile?.path),
    ...(Array.isArray(asset?.dependencies) ? asset.dependencies.map((dependency) => dependency?.path) : []),
    ...Object.values(asset?.dependencyRefs || {}).flatMap((references) =>
      (Array.isArray(references) ? references : references ? [references] : [])
        .map((dependency) => dependency?.path))
  ].filter((value) => safeAssetPath(value)));
  return [...new Set(paths)];
}

export function applyStudioAssetFileAudit(report, assets, statusByPath = {}) {
  const checkedPaths = new Set();
  const counts = { present: 0, missing: 0, unknown: 0 };
  const sourceAssets = Array.isArray(assets) ? assets : [];
  const auditedAssets = report.assets.map((entry, index) => {
    const source = sourceAssets[index];
    const paths = collectStudioAssetFilePaths(source ? [source] : []);
    const fileChecks = paths.map((assetPath) => {
      checkedPaths.add(assetPath);
      const status = statusByPath[assetPath] === "present" || statusByPath[assetPath] === "missing" ? statusByPath[assetPath] : "unknown";
      return { path: assetPath, status };
    });
    const errors = [...entry.errors];
    const warnings = [...entry.warnings];
    for (const check of fileChecks) {
      if (check.status === "missing") errors.push("الملف غير موجود فعلياً في مخزن الأصول: " + check.path);
      if (check.status === "unknown") warnings.push("تعذر التحقق من وجود الملف فعلياً: " + check.path);
    }
    const readiness = entry.status === "archived" ? "excluded" : errors.length ? "blocked" : warnings.length ? "warning" : "ready";
    return { ...entry, readiness, errors: [...new Set(errors)], warnings: [...new Set(warnings)], fileChecks };
  });
  for (const assetPath of checkedPaths) {
    const status = statusByPath[assetPath] === "present" || statusByPath[assetPath] === "missing" ? statusByPath[assetPath] : "unknown";
    counts[status] += 1;
  }
  const count = (readiness) => auditedAssets.filter((entry) => entry.readiness === readiness).length;
  return {
    ...report,
    total: auditedAssets.length,
    ready: count("ready"),
    warning: count("warning"),
    blocked: count("blocked"),
    excluded: count("excluded"),
    assets: auditedAssets,
    fileAudit: { checked: checkedPaths.size, present: counts.present, missing: counts.missing, unknown: counts.unknown }
  };
}

function addMessage(list, message) {
  if (!list.includes(message)) list.push(message);
}
export function auditStudioAssetRegistry(input) {
  const assets = Array.isArray(input) ? input : [];
  const idCounts = new Map();
  for (const asset of assets) {
    if (asset?.id) idCounts.set(String(asset.id), (idCounts.get(String(asset.id)) || 0) + 1);
  }
  const reports = assets.map((asset) => {
    const errors = [];
    const warnings = [];
    const type = String(asset?.type || "");
    const config = STUDIO_ASSET_TYPES[type];
    const id = String(asset?.id || "");
    if (!config) errors.push("نوع الأصل غير مدعوم في Studio.");
    if (!STUDIO_ID_PATTERN.test(id)) errors.push("المعرّف البرمجي غير صالح.");
    if ((idCounts.get(id) || 0) > 1) errors.push("يوجد أكثر من أصل يحمل المعرّف نفسه.");
    if (!safeAssetPath(asset?.path)) errors.push("مسار ملف الأصل غير صالح أو غير آمن.");
    if (asset?.assetAvailability === "awaiting-upload") errors.push("ملف الرسومات لم يُرفع بعد؛ لا يمكن اعتبار الأصل جاهزاً للاختبار أو النشر.");
    for (const warning of Array.isArray(asset?.atlasWarnings) ? asset.atlasWarnings : []) {
      if (typeof warning === "string" && warning.trim()) warnings.push("بيانات Atlas: " + warning);
    }
    if (asset?.projectileImpactAnchor != null) {
      const impactAnchor = validateProjectileImpactAnchor(asset.projectileImpactAnchor);
      if (!impactAnchor.ok) errors.push("نقطة وصول المقذوف: " + impactAnchor.error);
    }
    const frameCount = Math.max(1, Number(asset?.rows || 1) * Number(asset?.columns || 1));
    if (config?.spriteSheet && (!Number.isInteger(Number(asset.rows)) || !Number.isInteger(Number(asset.columns)) ||
        Number(asset.rows) < 1 || Number(asset.columns) < 1 || frameCount > 100)) {
      errors.push("شبكة Sprite Sheet غير صالحة؛ يجب أن يكون مجموع الإطارات بين 1 و100.");
    }
    if (type === "plant" || type === "monster") {
      const combat = asset.combat || {};
      const validation = validateStudioPlantCombatProfile({
        ...combat,
        behavior: combat.mode,
        projectile: combat.projectile || null
      });
      if (!validation.valid) validation.errors.forEach((message) => errors.push((type === "monster" ? "إعدادات الوحش: " : "إعدادات النبتة: ") + message));
      if (combat.mode !== "projectile" && combat.projectile) errors.push("يوجد رابط قذيفة رغم أن سلوك الشخصية لا يطلق مقذوفات.");
      if (combat.projectile && !safeAssetPath(combat.projectile.path)) errors.push("مسار القذيفة المرتبطة غير صالح أو غير آمن.");
      if (combat.projectile?.managed === true) {
        const linked = assets.find((candidate) => candidate?.id === combat.projectile.id && ["projectile", "plantProjectile", "monsterProjectile"].includes(candidate.type));
        if (!linked) errors.push("القذيفة المُدارة المرتبطة غير موجودة في مكتبة الأصول.");
        else if (linked.status === "archived") errors.push("القذيفة المرتبطة مؤرشفة ولا يمكن استخدامها.");
        else if (!safeAssetPath(linked.path)) errors.push("مسار أصل القذيفة المُدارة غير صالح أو غير آمن.");
        else if (linked.path !== combat.projectile.path) errors.push("مسار القذيفة المحفوظ في الشخصية لا يطابق مسار أصل القذيفة الحالي.");
      }
      const fxAttachment=asset.fxProfile?.profile?.projectileAttachment;
      if(combat.mode==="projectile"&&fxAttachment?.assetId&&combat.projectile?.id&&fxAttachment.assetId!==combat.projectile.id){
        warnings.push("توجد قذيفتان قديمتان متعارضتان؛ تسود إعدادات القتال ويجب توحيدها قبل النشر.");
      }
    }
    if (asset?.rigProfile && (type === "plant" || type === "monster") && asset.combat?.mode === "projectile" &&
        (!Array.isArray(asset.rigProfile.attachments) || !asset.rigProfile.attachments.some((attachment) => attachment?.id === "muzzle"))) {
      errors.push("الشخصية الهيكلية التي تطلق قذيفة تحتاج نقطة تثبيت باسم muzzle.");
    }
    if (asset?.rigProfile && (!Array.isArray(asset.rigProfile.bones) || !asset.rigProfile.bones.some((bone) => bone?.part))) {
      errors.push("يجب أن يحتوي الهيكل على صورة جزء واحدة على الأقل.");
    }
    if (asset?.rigProfile) {
      if (type !== "plant" && type !== "monster") errors.push("ملف الهيكل متاح للنباتات والوحوش فقط.");
      const rigValidation = validateSkeletalRigProfile(asset.rigProfile);
      if (!rigValidation.valid) rigValidation.errors.forEach((message) => errors.push("ملف الهيكل: " + message));
      else {
        for (const bone of rigValidation.profile.bones) {
          if (!bone.part) continue;
          const part = assets.find((candidate) => candidate?.id === bone.part.assetId);
          if (!part || part.status === "archived" || !safeAssetPath(part.path)) {
            errors.push("جزء الهيكل " + bone.id + " غير متاح أو مؤرشف: " + bone.part.assetId + ".");
          } else if (!["item", "plant", "monster", "effect"].includes(part.type)) {
            errors.push("نوع أصل جزء الهيكل غير مدعوم: " + part.type + ".");
          } else {
            const partCapacity = Math.max(1, Number(part.rows || 1) * Number(part.columns || 1));
            const partFrameCount = part.spriteSheet ? Math.max(1, Math.min(partCapacity, Number(part.frameCount) || partCapacity)) : 1;
            if (!Number.isInteger(partFrameCount) || bone.part.frame >= partFrameCount) {
              errors.push("رقم إطار جزء الهيكل " + bone.id + " خارج عدد إطارات الأصل " + bone.part.assetId + ".");
            }
          }
        }
      }
    }
    if (asset?.stateAnimations) {
      const stateValidation = validateCharacterStateAnimations(asset.stateAnimations);
      if (!stateValidation.valid) stateValidation.errors.forEach((message) => errors.push("حالات الشخصية: " + message));
    }
    if (type === "monster") {
      if (Array.isArray(asset.cutoutRigProfile?.needsReview) && asset.cutoutRigProfile.needsReview.length) {
        warnings.push("حزمة Cutout Rig تحتوي حركات غير مراجعة: " + asset.cutoutRigProfile.needsReview.join("، ") + ". يمكن اختبار الوحش، لكن يجب مراجعة هذه الحركات قبل النشر.");
      }
      try { createStudioMonsterProfile(asset.monsterProfile); }
      catch (error) { errors.push("إعدادات الوحش: " + error.message); }
      const knownSounds = new Set([...(soundAssets.assets || []).map((item) => item.key), ...(effectSoundAssets.assets || []).map((item) => item.key), ...assets.filter((item) => item.type === "audio" && item.status !== "archived").map((item) => "studio-monster-sound-" + item.id)]);
      const builtinPaths = new Set([...(soundAssets.assets || []), ...(effectSoundAssets.assets || [])].map((item) => item.path));
      const behavior = asset.monsterProductionProfile?.behavior || asset.monsterBehavior || {};
      const normalizedBehavior = normalizeMonsterBehavior(behavior, { effectIds: isKnownEffectId, soundKeys: (key) => knownSounds.has(key) });
      if (!normalizedBehavior.valid) normalizedBehavior.errors.forEach((message) => errors.push("سلوك الوحش: " + message));
      for (const [eventId, event] of Object.entries(normalizedBehavior.behavior.events || {})) {
        for (const step of event.steps || []) {
          if (step.kind !== "sound") continue;
          for (const sound of step.sounds || []) {
            if (sound.assetId) {
              const audio = assets.find((candidate) => candidate.id === sound.assetId && candidate.type === "audio" && candidate.status !== "archived");
              if (!audio || audio.path !== sound.path) errors.push("الصوت المرتبط بالحدث " + eventId + " غير موجود أو تغير مساره: " + sound.assetId);
            } else if (sound.path && !builtinPaths.has(sound.path)) {
              errors.push("الصوت المخصص في الحدث " + eventId + " يجب أن يرتبط بأصل صوتي من المكتبة.");
            }
          }
        }
      }
      for (const attack of normalizedBehavior.behavior.attacks || []) {
        if (attack.kind !== "projectile") continue;
        if (attack.projectile?.assetId) {
          const projectileAsset = assets.find((candidate) => candidate.id === attack.projectile.assetId && ["projectile", "plantProjectile", "monsterProjectile"].includes(candidate.type) && candidate.status !== "archived");
          if (!projectileAsset || projectileAsset.path !== attack.projectile.path || !["studio-projectile-" + projectileAsset.id, "studio-monster-projectile-" + projectileAsset.id, "studio-plant-projectile-" + projectileAsset.id].includes(attack.projectile.key)) errors.push("قذيفة الهجوم " + attack.label + " غير موجودة أو غير متطابقة مع المكتبة.");
        } else if (!(asset.combat?.mode === "projectile" && asset.combat?.projectile?.path) && !asset.fxProfile?.profile?.projectileAttachment?.path) {
          errors.push("الهجوم " + attack.label + " يطلب قذيفة لكن لم تُربط قذيفة صالحة بالوحش.");
        }
      }
      const jumpEvent = normalizedBehavior.behavior.events?.jump;
      const landEvent = normalizedBehavior.behavior.events?.land;
      if (jumpEvent?.enabled !== false && jumpEvent?.steps?.length && asset.singleImageProfile?.jump !== true) {
        errors.push("حدث القفز مضبوط في Timeline لكن خيار القفز الاختياري معطّل في إعدادات الحركة.");
      }
      if (landEvent?.enabled !== false && landEvent?.steps?.length && asset.singleImageProfile?.jump !== true) {
        errors.push("حدث الهبوط لا يمكن اختباره لأن القفز معطّل.");
      }
      const production = asset.monsterProductionProfile;
      if (production) {
        const config = createMonsterProductionConfig({ ...asset, monsterBehavior: behavior });
        if (production.configHash && production.configHash !== computeMonsterConfigHash(config)) errors.push("بصمة إعدادات الإنتاج قديمة؛ احفظ الوحش من جديد قبل الاختبار أو النشر.");
        const stage = production.lifecycle?.stage;
        if (stage && !isMonsterStage(stage)) errors.push("مرحلة إنتاج الوحش غير معروفة في مخطط البيانات الحالي.");
        else if (stage && legacyStatusForStage(stage) !== asset.status) errors.push("مرحلة إنتاج الوحش لا تتطابق مع حالة الأصل في مكتبة Studio.");
        if (["passed-test", "ready-to-publish", "published"].includes(stage) && !isTestRecordValidFor(production.lifecycle?.testRecord, config)) errors.push("سجل الاختبار لا يطابق إعدادات الوحش الحالية.");
      }
    }
    if (config?.spriteSheet && (type === "plant" || type === "monster")) {
      if (!asset.animationProfile) warnings.push("لا يوجد ملف أنيميشن محفوظ؛ سيستخدم المحرك الإعداد الافتراضي الآمن.");
      else {
        const validation = validateStudioAnimationProfile(asset.animationProfile, frameCount);
        if (!validation.valid) validation.errors.forEach((message) => errors.push("ملف الأنيميشن: " + message));
      }
    }
    const dependencyReport = id ? buildAssetDependencyReport(assets, id) : null;
    for (const dependency of dependencyReport?.unresolved || []) {
      errors.push("تبعية غير محلولة: " + dependency.targetName + ".");
    }
    for (const shared of dependencyReport?.sharedFiles || []) {
      warnings.push("ملف مشترك مع " + shared.usedBy.map((item) => item.assetName).join("، ") + "؛ الاستبدال آمن لأنه ينشئ مساراً جديداً.");
    }
    if (asset.status === "archived") addMessage(warnings, "الأصل مؤرشف ومستبعد من الاختبار والنشر.");
    else if (asset.status === "draft") addMessage(warnings, "مسودة: لم تُجهّز بعد للاختبار داخل اللعبة.");
    else if (asset.status === "testing") addMessage(warnings, "مهيأ للاختبار فقط؛ ليس منشوراً للاعبين.");
    else if (asset.status === "approved") addMessage(warnings, "طلب النشر بانتظار المراجعة والدمج.");
    else if (asset.status !== "published") addMessage(warnings, "حالة الأصل غير معروفة؛ راجع دورة حياته.");
    const readiness = asset.status === "archived" ? "excluded" : errors.length ? "blocked" : warnings.length ? "warning" : "ready";
    return {
      id,
      name: String(asset?.name || id || "أصل بلا معرّف"),
      type,
      status: String(asset?.status || "unknown"),
      readiness,
      errors: [...new Set(errors)],
      warnings: [...new Set(warnings)],
      dependencyCount: dependencyReport?.dependencies?.length || 0,
      dependentCount: dependencyReport?.dependents?.length || 0,
      canArchive: dependencyReport?.canArchive ?? false,
      canReplace: dependencyReport?.canReplace ?? false
    };
  });
  const count = (readiness) => reports.filter((report) => report.readiness === readiness).length;
  return {
    total: reports.length,
    ready: count("ready"),
    warning: count("warning"),
    blocked: count("blocked"),
    excluded: count("excluded"),
    assets: reports
  };
}
