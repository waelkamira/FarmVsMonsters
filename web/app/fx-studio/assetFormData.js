/**
 * Builds the multipart body the Studio asset route expects when an EXISTING character is re-saved
 * (`replace=true`). Shared by the character workbench and the skeletal rig editor so both send exactly
 * the same fields and cannot drift apart.
 */
export function appendExistingCombat(form, asset) {
  const combat = asset.combat || {};
  const projectile = combat.projectile || {};
  const values = {
    type: asset.type, id: asset.id, name: asset.name || asset.id,
    rows: String(asset.rows || 1), columns: String(asset.columns || 1),
    frameCount: String(asset.frameCount || ((asset.rows || 1) * (asset.columns || 1))),
    replace: "true", removeProjectile: "false",
    behavior: combat.mode || "",
    energyCost: String(combat.energyCost ?? 60), hp: String(combat.hp ?? 150),
    damage: String(combat.damage ?? 30), cooldownMs: String(combat.cooldownMs ?? 1800),
    range: String(combat.range ?? 180),
    rangeStage: String(combat.rangeStage ?? 8),\n    rangeStageUserEdited: String(combat.rangeStageUserEdited === true), energyAmount: String(combat.energyAmount ?? 15),
    energyIntervalMs: String(combat.energyIntervalMs ?? 12000),
    projectileSpeed: String(combat.projectileSpeed ?? 280),
    projectileCollisionRadius: String(combat.projectileCollisionRadius ?? 22),
    projectileSizePercent: String(combat.projectileSizePercent ?? 100),
    projectileHeight: String(combat.projectileHeight ?? 0),
    projectileEffectColor: combat.projectileEffectColor || "#ffc247",
    projectileRotation: String(combat.projectileRotation ?? 0),
    projectileRotationMode: combat.projectileRotationMode || "auto",
    projectileRotationOffset: String(combat.projectileRotationOffset ?? 0),
    projectileRotationSmoothing: String(combat.projectileRotationSmoothing ?? 35),
    projectileRotationKeyframes: JSON.stringify(combat.projectileRotationKeyframes || [{ progress: 0, angle: 0 }, { progress: 1, angle: 0 }]),
    projectileTrajectoryType: combat.projectileTrajectoryType || "arc",
    projectilePathPoints: JSON.stringify(combat.projectilePathPoints || null),
    projectileCurveX: String(combat.projectileCurveX ?? 0),
    projectileCurveY: String(combat.projectileCurveY ?? 110),
    projectileLaunchOffsetX: String(combat.projectileLaunchOffsetX ?? 14),
    projectileLaunchOffsetY: String(combat.projectileLaunchOffsetY ?? -30),
    projectileTargetOffsetX: String(combat.projectileTargetOffsetX ?? 0),
    projectileTargetOffsetY: String(combat.projectileTargetOffsetY ?? 0),
    sizePercent: String(combat.sizePercent ?? 100), flipX: String(Boolean(asset.flipX)),
    animationProfile: JSON.stringify(asset.animationProfile || null),
    rigProfile: JSON.stringify(asset.rigProfile || null),
    monsterProfile: JSON.stringify(asset.monsterProfile || {}),
    projectileAssetId: projectile.managed ? projectile.id : "",
    projectileFrameCount: String(projectile.frameCount || 1),
    projectileRows: String(projectile.rows || 1),
    projectileColumns: String(projectile.columns || 1)
  };
  Object.entries(values).forEach(([key, value]) => form.set(key, value));
}
