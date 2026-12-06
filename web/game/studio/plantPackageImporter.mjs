import { isCompatiblePhaserVersion } from "./phaserSemverCompatibility.mjs";
import { createStudioPlantCombatProfile } from "./plantProfiles.mjs";
import { createStudioAnimationProfile } from "./animationProfiles.mjs";
import { normalizePvzRigPackage } from "./pvzRigPackageAdapter.mjs";
import { assertPlantPackageFields } from "./legacyPackageFields.mjs";

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validatePlantPackage({ manifest, definition, previewBytes, rig = null, effects = null }, existingAssets = [], packageProjectile = null) {
  assertPlantPackageFields({ manifest, definition, rig, effects });
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw new TypeError("manifest.json غير صالح.");
  if (manifest.packageVersion !== 1 || manifest.schemaVersion !== 1 || manifest.assetType !== "plant") throw new TypeError("إصدار أو نوع حزمة النبات غير مدعوم.");
  const declaresEngine = Object.prototype.hasOwnProperty.call(manifest, "engine") || Object.prototype.hasOwnProperty.call(manifest, "engineVersion");
  if (declaresEngine) {
    const phaserCompatibility = isCompatiblePhaserVersion(manifest.engineVersion);
    if (manifest.engine !== "phaser" || !phaserCompatibility.compatible) throw new TypeError("إصدار محرك حزمة النبات غير متوافق: " + (phaserCompatibility.reason || "unsupported engine") + ".");
  }
  if (manifest.files?.preview !== "preview.png" || manifest.files?.definition !== "plant-def.json") throw new TypeError("خريطة ملفات الحزمة غير مطابقة.");
  if (!definition || typeof definition !== "object" || Array.isArray(definition) || definition.assetType !== "plant") throw new TypeError("plant-def.json يجب أن يعرّف أصلاً من نوع plant.");
  const id = String(definition.id || manifest.assetId || "").trim().toLowerCase();
  if (!ID.test(id) || id.length > 64 || String(manifest.assetId || "").trim().toLowerCase() !== id) throw new TypeError("معرّف النبات غير صالح أو لا يطابق manifest.json.");
  if (!(previewBytes instanceof Uint8Array) || previewBytes.length < 26) throw new TypeError("صورة معاينة النبات غير صالحة.");
  const defaultGrid = rig ? 1 : 3;
  const rows = Number(definition.rows ?? defaultGrid), columns = Number(definition.columns ?? defaultGrid), frameCount = Number(definition.frameCount ?? (defaultGrid * defaultGrid));
  if (![rows, columns, frameCount].every(Number.isInteger) || rows < 1 || columns < 1 || frameCount < 1 || frameCount > 24 || rows * columns < frameCount || (rows - 1) * columns >= frameCount) {
    throw new TypeError("شبكة إطارات النبات غير صالحة؛ يجب أن تتسع الصفوف والأعمدة لعدد الإطارات من 1 إلى 24.");
  }
  const existing = existingAssets.find(asset => asset.id === id && asset.type === "plant");
  const combatInput = definition.combat && typeof definition.combat === "object" ? { ...definition.combat } : {};
  const behavior = String(combatInput.mode || combatInput.behavior || (packageProjectile ? "projectile" : existing?.combat?.mode || "melee"));
  let projectile = null;
  if (behavior === "projectile") {
    const requestedProjectileId = String(combatInput.projectileAssetId || combatInput.projectile?.id || "");
    const projectileId = requestedProjectileId || String(packageProjectile?.id || existing?.combat?.projectile?.id || "");
    const found = packageProjectile?.id === projectileId ? packageProjectile :
      existingAssets.find(asset => asset.id === projectileId && asset.type === "plantProjectile" && asset.status !== "archived") ||
      (existing?.combat?.projectile?.id === projectileId ? existing.combat.projectile : null);
    if (!found || typeof found.path !== "string" || !found.path.startsWith("/assets/projectiles/plants/") || found.path.includes("..")) {
      throw new TypeError("حزمة النبات تطلب قذيفة غير موجودة أو ذات مسار غير آمن.");
    }
    projectile = {
      id: String(found.id), path: found.path, filename: String(found.filename || ""),
      managed: found.managed === true,
      frameCount: Number(found.frameCount || 1), rows: Number(found.rows || 1), columns: Number(found.columns || 1)
    };
  }
  delete combatInput.mode;
  delete combatInput.behavior;
  delete combatInput.projectileAssetId;
  delete combatInput.projectile;
  if (packageProjectile) {
    if (combatInput.statusEffectId == null || combatInput.statusEffectId === "") combatInput.statusEffectId = "electric";
    if (combatInput.projectileEffectColor == null || combatInput.projectileEffectColor === "") combatInput.projectileEffectColor = "#9fe3ff";
  }
  const previousCombat = existing?.combat || {};
  const combat = createStudioPlantCombatProfile({ ...previousCombat, ...combatInput, behavior, projectile });
  const animationProfile = createStudioAnimationProfile(definition.animationProfile || existing?.animationProfile || {}, frameCount);
  const pvz = normalizePvzRigPackage({ definition, rig, effects });
  return {
    id, type: "plant", name: String(definition.name || existing?.name || id).trim().slice(0, 80) || id,
    rows, columns, frameCount, spriteSheet: frameCount > 1, combat, animationProfile,
    ...pvz,
    source: { packageVersion: manifest.packageVersion, format: "studio-plant-package-v1" }
  };
}
