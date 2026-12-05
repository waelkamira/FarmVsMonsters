import { validateStudioAnimationProfile } from "./animationProfiles.mjs";
import { STUDIO_ID_PATTERN, STUDIO_MAX_UPLOAD_BYTES } from "./assetTypes.mjs";
import { validateStudioPlantCombatProfile } from "./plantProfiles.mjs";

export const PLANT_CREATION_PHASES = Object.freeze([
  "editing",
  "ready",
  "saving",
  "saved",
  "failed"
]);

export function createPlantCreationState(mode = "create", assetId = null) {
  if (mode !== "create" && mode !== "edit") throw new TypeError("Invalid plant workflow mode.");
  return Object.freeze({ mode, assetId, phase: "editing", errors: Object.freeze([]), error: null });
}

export function plantCreationReducer(state, action) {
  switch (action.type) {
    case "open-create":
      return createPlantCreationState();
    case "open-edit":
      if (typeof action.assetId !== "string" || !action.assetId) return state;
      return createPlantCreationState("edit", action.assetId);
    case "field-changed":
      if (state.phase === "saving") return state;
      return { ...state, phase: "editing", errors: [], error: null };
    case "validation-failed":
      if (state.phase === "saving") return state;
      return { ...state, phase: "editing", errors: [...action.errors], error: null };
    case "validation-passed":
      if (state.phase === "saving") return state;
      return { ...state, phase: "ready", errors: [], error: null };
    case "save-started":
      if (state.phase !== "ready") return state;
      return { ...state, phase: "saving", error: null };
    case "save-succeeded":
      if (state.phase !== "saving" || typeof action.assetId !== "string" || !action.assetId) return state;
      return { ...state, mode: "create", phase: "saved", assetId: action.assetId, error: null };
    case "save-failed":
      if (state.phase !== "saving") return state;
      return { ...state, phase: "failed", error: String(action.error || "Plant save failed.") };
    case "retry":
      if (state.phase !== "failed") return state;
      return { ...state, phase: "editing", error: null, errors: [] };
    case "cancel":
      if (state.phase === "saving") return state;
      return createPlantCreationState();
    default:
      return state;
  }
}

export function validatePlantCreationDraft({
  id,
  name,
  file,
  spritePreviewStatus = "idle",
  projectilePreviewStatus = "idle",
  existingAsset = null,
  assets = [],
  rows,
  columns,
  frameCount,
  animationProfile,
  behavior,
  projectileFile = null,
  selectedProjectile = null,
  existingProjectile = null,
  combat = {}
}) {
  const errors = [];
  const normalizedId = String(id || "").trim().toLowerCase();
  const normalizedName = String(name || "").trim();

  if (!STUDIO_ID_PATTERN.test(normalizedId) || normalizedId.length > 64) {
    errors.push("Use a lowercase plant ID containing only letters, numbers, and hyphens.");
  }
  if (!normalizedName || normalizedName.length > 80) errors.push("Enter a plant name (up to 80 characters).");
  if (!existingAsset && assets.some((asset) => asset.id === normalizedId)) {
    errors.push("This plant ID already exists. Choose a unique ID.");
  }
  if (!existingAsset && !file) errors.push("Choose a plant sprite sheet.");
  if (file && (file.size > STUDIO_MAX_UPLOAD_BYTES || !["image/png", "image/webp"].includes(file.type))) {
    errors.push("Choose a PNG or WebP sprite sheet up to 8 MB.");
  }
  if (file && spritePreviewStatus !== "ready") {
    errors.push(spritePreviewStatus === "error"
      ? "The plant sprite sheet could not be previewed. Choose it again or select a valid image."
      : "Wait for the plant sprite-sheet preview to finish loading.");
  }
  if (existingAsset && !file && spritePreviewStatus !== "ready") {
    errors.push(spritePreviewStatus === "error"
      ? "The existing plant image is unavailable. Upload a replacement image."
      : "Wait for the existing plant image to finish loading.");
  }
  if (existingAsset?.assetAvailability === "awaiting-upload" && !file) {
    errors.push("Upload the missing plant sprite sheet before saving.");
  }
  if (existingAsset && !existingAsset.path && !file) {
    errors.push("The existing plant image is unavailable. Upload a replacement image.");
  }
  if (!Number.isInteger(Number(frameCount)) || Number(frameCount) < 1 || Number(frameCount) > 24 ||
      !Number.isInteger(Number(rows)) || Number(rows) < 1 ||
      !Number.isInteger(Number(columns)) || Number(columns) < 1 ||
      Number(rows) * Number(columns) < Number(frameCount) ||
      (Number(rows) - 1) * Number(columns) >= Number(frameCount)) {
    errors.push("The sprite-sheet rows, columns, and frame count are inconsistent.");
  }

  const animation = validateStudioAnimationProfile(animationProfile, Number(frameCount));
  if (!animation.valid) errors.push(...animation.errors.map((error) => "Animation: " + error));

  const projectile = projectileFile
    ? {
        id: normalizedId + "-projectile",
        path: "/assets/plant-projectile.png",
        filename: projectileFile.name || normalizedId + "-projectile",
        frameCount: Number(combat.projectileFrameCount || 1),
        rows: Number(combat.projectileRows || 1),
        columns: Number(combat.projectileColumns || 1)
      }
    : selectedProjectile || existingProjectile || null;
  const combatValidation = validateStudioPlantCombatProfile({
    ...combat,
    behavior,
    projectile: behavior === "projectile" ? projectile : null
  });
  if (!combatValidation.valid) errors.push(...combatValidation.errors.map((error) => "Combat: " + error));
  if (behavior === "projectile" && !projectile) {
    errors.push("Choose a saved projectile or upload one for this plant.");
  }
  if (behavior === "projectile" && projectile && projectilePreviewStatus !== "ready") {
    errors.push(projectilePreviewStatus === "error"
      ? "The projectile preview could not be loaded. Choose another projectile or upload it again."
      : "Wait for the projectile preview to finish loading.");
  }
  if (selectedProjectile && !assets.some((asset) =>
    asset.id === selectedProjectile.id &&
    asset.type === "plantProjectile" &&
    asset.status !== "archived"
  )) {
    errors.push("The selected projectile is unavailable or archived.");
  }

  return { valid: errors.length === 0, errors, animation: animation.profile, combat: combatValidation.profile };
}

export function acquirePlantSubmission(lock) {
  if (lock.current) return false;
  lock.current = true;
  return true;
}

export function releasePlantSubmission(lock) {
  lock.current = false;
}
