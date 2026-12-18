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
