import { createStudioPlantCombatProfile } from "./plantProfiles.mjs";
import { createStudioAnimationProfile } from "./animationProfiles.mjs";
import { createStudioMonsterProfile } from "./monsterProfiles.mjs";
import { createMonsterStatusEffectProfile } from "./monsterStatusEffects.mjs";
import { normalizeMonsterBehavior } from "./monsterEventRuntime.mjs";
import { createSkeletalRigProfile } from "./skeletalAnimation.mjs";
import { normalizeUnifiedMonsterCombatProfile } from "./unifiedMonsterCombatProfile.mjs";
import { isKnownEffectId } from "../vfx/effects/effectLibrary.mjs";
import { resolveCutoutAnimationState } from "./cutoutPackageImporter.mjs";
import { validateUniversalPackage } from "./universalPackageValidator.mjs";

const MONSTER_COMBAT_LIMITS = Object.freeze({
  hp: [1, 50000],
  damage: [0, 5000],
  cooldownMs: [250, 30000],
  range: [24, 1200]
});

function requireRecord(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(label + " must be an object.");
  }
}

function normalizeMonsterCombat(asset, input, assets) {
  requireRecord(input, "Monster combat profile");
  const combat = { ...(asset.combat || {}) };
  for (const field of ["mode", "hp", "damage", "cooldownMs", "range", "projectile"]) {
    if (Object.hasOwn(input, field)) combat[field] = input[field];
  }
  if (!["melee", "projectile"].includes(combat.mode)) {
    throw new RangeError("Monster combat mode must be melee or projectile.");
  }
  for (const [field, [min, max]] of Object.entries(MONSTER_COMBAT_LIMITS)) {
    const number = Number(combat[field]);
    if (!Number.isFinite(number) || number < min || number > max) {
      throw new RangeError(field + " must be between " + min + " and " + max + ".");
    }
    combat[field] = Math.round(number);
  }
  if (combat.mode === "projectile") {
    const projectile = combat.projectile;
    const registered = assets.find((item) => item.id === projectile?.id && ["projectile", "plantProjectile", "monsterProjectile"].includes(item.type) && item.status !== "archived");
    if (!registered || registered.path !== projectile.path) {
      throw new RangeError("Projectile attacks require a registered, active monster projectile asset.");
    }
  }
  return combat;
}

function normalizePlantCombat(input, assets) {
  requireRecord(input, "Plant combat profile");
  const projectile = input.projectile;
  if (input.behavior === "projectile") {
    const type = "plantProjectile";
    const registered = assets.find((item) => item.id === projectile?.id && ["projectile", "plantProjectile", "monsterProjectile"].includes(item.type) && item.status !== "archived");
    if (!registered || registered.path !== projectile.path) {
      throw new RangeError("Select an active, registered plant projectile.");
    }
  }
  return createStudioPlantCombatProfile(input);
}

function normalizeMonsterBehaviorProfile(input, assets, soundKeys) {
  const registeredIds = new Set(assets.filter((asset) => ["projectile", "plantProjectile", "monsterProjectile"].includes(asset.type) && asset.status !== "archived").map((asset) => asset.id));
  const result = normalizeMonsterBehavior(input, {
    effectIds: isKnownEffectId,
    soundKeys: (key) => soundKeys.has(key)
  });
  if (!result.valid) throw new RangeError(result.errors.join(" "));
  for (const attack of result.behavior.attacks) {
    if (attack.kind !== "projectile" || !attack.projectile.assetId) continue;
    const registered = assets.find((item) => item.id === attack.projectile.assetId);
    if (!registeredIds.has(attack.projectile.assetId) || registered.path !== attack.projectile.path) {
      throw new RangeError("Projectile attack references an unavailable registered asset: " + attack.id + ".");
    }
  }
  return result.behavior;
}

function normalizeRig(input, asset, assets) {
  if (input == null) return null;
  if (asset.cutoutRigProfile) {
    throw new RangeError("Cutout rigs use their own reviewed animation format and cannot be replaced with a skeletal rig here.");
  }
  const profile = createSkeletalRigProfile(input);
  for (const bone of profile.bones) {
    if (!bone.part) continue;
    const part = assets.find((item) => item.id === bone.part.assetId && item.status !== "archived");
    if (!part || !["item", "plant", "monster", "effect"].includes(part.type)) {
      throw new RangeError("Rig part references an unavailable registered asset: " + bone.part.assetId + ".");
    }
    const capacity = part.spriteSheet === false ? 1 : Math.max(1, Number(part.rows || 1) * Number(part.columns || 1));
    const frameCount = Math.max(1, Math.min(capacity, Number(part.frameCount) || capacity));
    if (bone.part.frame >= frameCount) throw new RangeError("Rig part frame is outside the registered asset sheet.");
  }
  return profile;
}

export function updateStudioAuthoringProfile(asset, profileType, value, assets, soundKeys = new Set()) {
  if (!asset || (!["plant", "monster"].includes(asset.type) && !asset.universalPackage)) {
    throw new TypeError("Authoring profiles are supported only for plants, monsters, and validated universal assets.");
  }
  if (asset.status === "archived") throw new RangeError("Archived assets must be restored before editing.");

  const fields = {};
  switch (profileType) {
    case "plantCombat":
      if (asset.type !== "plant") throw new TypeError("Plant combat settings cannot be applied to a monster.");
      fields.combat = normalizePlantCombat(value, assets);
      break;
    case "plantAnimation":
      if (asset.type !== "plant") throw new TypeError("Plant animation profiles cannot be applied to a monster.");
      fields.animationProfile = createStudioAnimationProfile(value, asset.frameCount || 1);
      break;
    case "monsterCombat":
      if (asset.type !== "monster") throw new TypeError("Monster combat settings cannot be applied to a plant.");
      fields.combat = normalizeMonsterCombat(asset, value, assets);
      break;
    case "unifiedMonsterCombat":
      if (asset.type !== "monster") throw new TypeError("Unified monster combat settings cannot be applied to a plant.");
      fields.unifiedCombatProfile = normalizeUnifiedMonsterCombatProfile(value, asset, assets);
      break;
    case "monsterProfile":
      if (asset.type !== "monster") throw new TypeError("Monster profiles cannot be applied to a plant.");
      fields.monsterProfile = createStudioMonsterProfile(value);
      break;
    case "monsterBehavior": {
      if (asset.type !== "monster") throw new TypeError("Monster behavior cannot be applied to a plant.");
      const behavior = normalizeMonsterBehaviorProfile(value, assets, soundKeys);
      fields.monsterBehavior = behavior;
      fields.monsterProductionProfile = {
        ...(asset.monsterProductionProfile || {}),
        behavior
      };
      break;
    }
    case "monsterStatusEffects":
      if (asset.type !== "monster") throw new TypeError("Monster status effects cannot be applied to a plant.");
      fields.monsterStatusEffects = createMonsterStatusEffectProfile(value);
      break;
    case "skeletalRig":
      fields.rigProfile = normalizeRig(value, asset, assets);
      break;
    case "universalComponents": {
      if (!asset.universalPackage?.manifest) throw new TypeError("This asset has no universal component manifest.");
      if (!Array.isArray(value)) throw new TypeError("Universal components must be an array.");
      const manifest = JSON.parse(JSON.stringify(asset.universalPackage.manifest));
      const byId = new Map((manifest.components || []).map((component) => [component.id, component]));
      const nextComponents = value.map((component) => {
        if (!component || typeof component !== "object" || typeof component.id !== "string") throw new TypeError("Invalid universal component.");
        if (!byId.has(component.id)) throw new TypeError("Cannot add a component through a profile update: " + component.id);
        return { ...byId.get(component.id), id: component.id, type: component.type || byId.get(component.id).type, config: component.config || {} };
      });
      manifest.components = nextComponents;
      const availableFiles = manifest.resources.map((resource) => resource.path);
      const report = validateUniversalPackage(manifest, availableFiles, []);
      if (!report.valid) throw new RangeError([
        ...report.correctable_errors,
        ...report.missing_resources,
        ...report.unsupported_formats,
        ...report.unsupported_capabilities,
        ...report.incompatible_versions,
        ...report.security_violations
      ].join(" "));
      fields.universalPackage = {
        ...asset.universalPackage,
        manifest
      };
      break;
    }
    default:
      throw new TypeError("Unsupported authoring profile.");
  }
  return fields;
}

export function getMonsterAnimationAvailability(asset) {
  const cutout = asset?.cutoutRigProfile;
  const reviewed = Array.isArray(cutout?.reviewedAnimations) ? cutout.reviewedAnimations : [];
  const pending = Array.isArray(cutout?.needsReview) ? cutout.needsReview : [];
  const states = Array.isArray(asset?.animationStates) ? asset.animationStates : [];
  const singleImageStates = asset?.singleImageProfile?.mode === "single-image" && asset.stateAnimations && typeof asset.stateAnimations === "object"
    ? asset.stateAnimations : null;
  return ["idle", "walk", "run", "attack", "hit", "death", "spawn"].map((id) => {
    if (singleImageStates) {
      const state = singleImageStates[id];
      return { id, status: state?.path ? "available" : "missing", fallback: state?.path ? null : "base-image" };
    }
    if (!cutout) {
      const state = states.find((item) => item.id === id);
      return { id, status: state?.path ? "available" : state ? "pending" : "missing", fallback: null };
    }
    const status = reviewed.includes(id) ? "available" : pending.includes(id) ? "pending" : "missing";
    return { id, status, fallback: status === "available" ? null : resolveCutoutAnimationState(id, reviewed) };
  });
}
