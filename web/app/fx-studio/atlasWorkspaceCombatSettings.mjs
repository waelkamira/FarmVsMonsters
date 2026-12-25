import { resolvePlantProjectileRangeStage } from "../../game/studio/attackRangeCells.mjs";

const PROJECTILE_COMBAT_FIELDS = Object.freeze([
  "projectileSpeed",
  "projectileHeight",
  "projectileSizePercent",
  "projectileCollisionRadius",
  "projectileRotation",
  "projectileRotationMode",
  "projectileRotationOffset",
  "projectileRotationSmoothing",
  "projectileRotationKeyframes",
  "projectileTrajectoryType",
  "projectileEffectColor",
  "projectilePathPoints",
  "projectileBaked",
  "projectileCurveX",
  "projectileCurveY",
  "projectileLaunchOffsetX",
  "projectileLaunchOffsetY",
  "projectileTargetOffsetX",
  "projectileTargetOffsetY"
]);

/**
 * Base Atlas workspace saves must not overwrite the separately-authored
 * projectile trajectory/loadout fields when only scale or base combat values
 * are changed. Both import's saved-workspace view and the dedicated editor
 * use this exact merge contract.
 */
export function mergeAtlasWorkspaceCombatSettings(workspaceSettings = {}, savedCombat = {}) {
  const settings = { ...workspaceSettings };

  for (const key of PROJECTILE_COMBAT_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(savedCombat, key)) {
      settings[key] = savedCombat[key];
    } else {
      delete settings[key];
    }
  }

  const projectileId = savedCombat.projectile?.id || savedCombat.projectileAssetId;
  if (projectileId) settings.projectileAssetId = projectileId;
  else delete settings.projectileAssetId;

  return settings;
}

/** Read the same persisted base combat values in both Atlas workspace entry points. */
export function getAtlasWorkspaceCombatSettings(asset = {}) {
  const combat = asset?.combat || {};
  return {
    behavior: combat.mode || "melee",
    hp: combat.hp ?? 150,
    energyCost: combat.energyCost ?? 60,
    damage: combat.damage ?? 30,
    cooldownMs: combat.cooldownMs ?? 1800,
    attackCount: Math.max(1, Math.min(8, Math.floor(Number(combat.attackCount) || 1))),
    attackCooldownsMs: Array.isArray(combat.attackCooldownsMs)
      ? combat.attackCooldownsMs.slice(0, 8).map((value) => Math.max(100, Number(value) || Number(combat.cooldownMs) || 1800))
      : [combat.cooldownMs ?? 1800],
    range: combat.range ?? 500,
    rangeStage: resolvePlantProjectileRangeStage(combat),
    rangeStageUserEdited: combat.rangeStageUserEdited === true,
    energyAmount: combat.energyAmount ?? 15,
    energyIntervalMs: combat.energyIntervalMs ?? 12000,
    statusEffectId: combat.statusEffectId || ""
  };
}

/** Normalize gameplay scale identically before rendering either Atlas editor. */
export function normalizeAtlasWorkspaceScalePercent(value) {
  const scale = Number(value);
  return Math.max(100, Math.min(1000, Number.isFinite(scale) && scale !== 0 ? scale : 100));
}
