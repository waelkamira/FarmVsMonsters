import { createStudioPlantCombatProfile } from "./plantProfiles.mjs";
import { createStudioAnimationProfile } from "./animationProfiles.mjs";

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validatePlantPackage({ manifest, definition, previewBytes }, existingAssets = []) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw new TypeError("manifest.json غير صالح.");
  if (manifest.packageVersion !== 1 || manifest.schemaVersion !== 1 || manifest.assetType !== "plant") throw new TypeError("إصدار أو نوع حزمة النبات غير مدعوم.");
  if (manifest.files?.preview !== "preview.png" || manifest.files?.definition !== "plant-def.json") throw new TypeError("خريطة ملفات الحزمة غير مطابقة.");
  if (!definition || typeof definition !== "object" || Array.isArray(definition) || definition.assetType !== "plant") throw new TypeError("plant-def.json يجب أن يعرّف أصلاً من نوع plant.");
  const id = String(definition.id || manifest.assetId || "").trim().toLowerCase();
  if (!ID.test(id) || id.length > 64 || manifest.assetId !== id) throw new TypeError("معرّف النبات غير صالح أو لا يطابق manifest.json.");
  if (!(previewBytes instanceof Uint8Array) || previewBytes.length < 26) throw new TypeError("صورة معاينة النبات غير صالحة.");
  const rows = Number(definition.rows ?? 3), columns = Number(definition.columns ?? 3), frameCount = Number(definition.frameCount ?? 9);
  if (![rows, columns, frameCount].every(Number.isInteger) || rows < 1 || columns < 1 || frameCount < 1 || frameCount > 24 || rows * columns < frameCount || (rows - 1) * columns >= frameCount) {
    throw new TypeError("شبكة إطارات النبات غير صالحة؛ يجب أن تتسع الصفوف والأعمدة لعدد الإطارات من 1 إلى 24.");
  }
  const combatInput = definition.combat && typeof definition.combat === "object" ? { ...definition.combat } : {};
  const behavior = String(combatInput.mode || combatInput.behavior || "melee");
  let projectile = null;
  if (behavior === "projectile") {
    const projectileId = String(combatInput.projectileAssetId || combatInput.projectile?.id || "");
    const found = existingAssets.find(asset => asset.id === projectileId && asset.type === "plantProjectile" && asset.status !== "archived");
    if (!found) throw new TypeError("حزمة النبات تطلب قذيفة غير موجودة؛ أضف القذيفة إلى مكتبة Studio أولاً أو اختر سلوكاً آخر.");
    projectile = { id: found.id, path: found.path, filename: found.filename, managed: true, frameCount: found.frameCount || 1, rows: found.rows || 1, columns: found.columns || 1 };
  }
  delete combatInput.mode;
  delete combatInput.behavior;
  delete combatInput.projectileAssetId;
  const combat = createStudioPlantCombatProfile({ ...combatInput, behavior, projectile });
  const animationProfile = createStudioAnimationProfile(definition.animationProfile || {}, frameCount);
  return {
    id, type: "plant", name: String(definition.name || id).trim().slice(0, 80) || id,
    rows, columns, frameCount, spriteSheet: frameCount > 1, combat, animationProfile,
    source: { packageVersion: manifest.packageVersion, format: "studio-plant-package-v1" }
  };
}
