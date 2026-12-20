import { createSingleImageMonsterProfile } from "./singleImageMonsterProfile.mjs";
function rigPartFrameCount(part) {
  if (!part?.spriteSheet) return 1;
  const capacity = Math.max(1, Number(part.rows || 1) * Number(part.columns || 1));
  const count = Number(part.frameCount) || capacity;
  return Math.max(1, Math.min(capacity, Number.isInteger(count) ? count : capacity));
}

function rigPartsFor(asset, relatedAssets) {
  const byId = new Map(relatedAssets.map((item) => [item.id, item]));
  return [...new Set((asset.rigProfile?.bones || []).map((bone) => bone?.part?.assetId).filter(Boolean))]
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((part) => ({
      id: part.id,
      name: part.name,
      path: part.path,
      rows: part.spriteSheet ? (part.rows || 1) : 1,
      columns: part.spriteSheet ? (part.columns || 1) : 1,
      frameCount: rigPartFrameCount(part),
      spriteSheet: Boolean(part.spriteSheet)
    }));
}

function projectileAttachmentFor(asset, relatedAssets) {
  const attachment = asset?.fxProfile?.profile?.projectileAttachment;
  if (!attachment || typeof attachment.assetId !== "string") return null;
  const linked = relatedAssets.find((item) => item?.id === attachment.assetId && ["projectile", "plantProjectile", "monsterProjectile"].includes(item.type) && item.status !== "archived");
  if (!linked?.path) return null;
  return { ...attachment, path: linked.path, effects: linked.projectileProfile?.effects || attachment.effects, projectileProfile: linked.projectileProfile || null };
}

function unifiedProjectileFor(asset) {
  if (asset?.type !== "plant" && asset?.type !== "monster") return null;
  const combat=asset.combat&&typeof asset.combat==="object"?asset.combat:null;
  const fxAttachment=asset.fxProfile?.profile?.projectileAttachment||null;
  const managed=combat?.projectile&&typeof combat.projectile==="object"?combat.projectile:null;
  const projectileId=managed?.id||fxAttachment?.assetId||null;
  const projectilePath=managed?.path||fxAttachment?.path||null;
  if (!projectileId || !projectilePath) return null;
  return {
    assetId:projectileId,
    path:projectilePath,
    speed:Number.isFinite(Number(combat?.projectileSpeed))?Math.max(0,Math.min(1200,Number(combat.projectileSpeed))):460,
    sizePercent:Math.max(25,Math.min(200,Number(combat?.projectileSizePercent)||100)),
    trajectoryType:String(combat?.projectileTrajectoryType||"straight"),
    collisionRadius:Math.max(4,Math.min(100,Number(combat?.projectileCollisionRadius)||22)),
    launchOffsetX:Number(combat?.projectileLaunchOffsetX)||0,
    launchOffsetY:Number(combat?.projectileLaunchOffsetY)||0,
    targetOffsetX:Number(combat?.projectileTargetOffsetX)||0,
    targetOffsetY:Number(combat?.projectileTargetOffsetY)||0,
    anchor:fxAttachment?.anchor||null,
    scale:Number.isFinite(Number(fxAttachment?.scale))?Math.max(0.25,Math.min(2.5,Number(fxAttachment.scale))):1,
    flipX:fxAttachment?.flipX===true,
    impactAnchor:asset.projectileImpactAnchor||null,
    effects:Array.isArray(fxAttachment?.effects)?fxAttachment.effects.slice(0,4):[],
    projectileProfile:fxAttachment?.projectileProfile||null
  };
}

export function createStudioCatalogRecord(asset, relatedAssets = [], publishedAt = asset?.updatedAt || new Date().toISOString()) {
  if (!asset || !["plant", "monster", "farmer", "background"].includes(asset.type)) {
    throw new TypeError("Only plants, monsters, farmers, and backgrounds can be added to a game catalog.");
  }
  if (!asset.id || !asset.path) throw new TypeError("A catalog asset requires an ID and source path.");
  const common = { id: asset.id, name: asset.name, path: asset.path, ...(Number.isSafeInteger(Number(asset.sortOrder)) && Number(asset.sortOrder) > 0 ? { sortOrder: Number(asset.sortOrder) } : {}), publishedAt };
  if (asset.type === "background") return { ...common, filename: asset.filename };
  const animation = {
    rows: asset.rows,
    columns: asset.columns,
    frameCount: asset.frameCount,
    spriteSheet: asset.spriteSheet,
    animationProfile: asset.animationProfile || null,
    ...(asset.atlasFormat || asset.atlasFrames || asset.atlasMetadataPath || asset.atlasClips || asset.atlasWarnings || asset.atlasCombat || asset.atlasUserEdits ? {
      ...(asset.atlasFormat ? { atlasFormat: asset.atlasFormat } : {}),
      ...(asset.atlasFrames ? { atlasFrames: asset.atlasFrames } : {}),
      ...(asset.atlasFrameConfig ? { atlasFrameConfig: asset.atlasFrameConfig } : {}),
      ...(asset.atlasAnimations ? { atlasAnimations: asset.atlasAnimations } : {}),
      ...(asset.atlasCombat ? { atlasCombat: asset.atlasCombat } : {}),
      ...(asset.atlasUserEdits ? { atlasUserEdits: asset.atlasUserEdits } : {}),
      ...(asset.atlasWarnings ? { atlasWarnings: asset.atlasWarnings } : {}),
      ...(asset.atlasMetadataPath ? { atlasMetadataPath: asset.atlasMetadataPath } : {}),
      ...(asset.atlasAnimationMetadataPath ? { atlasAnimationMetadataPath: asset.atlasAnimationMetadataPath } : {}),
      ...(asset.atlasClips ? { atlasClips: asset.atlasClips } : {})
    } : {}),
    rigProfile: asset.rigProfile || null,
    cutoutRigProfile: asset.cutoutRigProfile || null,
    fxProfile: asset.fxProfile ? { ...asset.fxProfile, profile: { ...(asset.fxProfile.profile || {}), ...(asset.fxProfile.profile?.projectileAttachment ? { projectileAttachment: projectileAttachmentFor(asset, relatedAssets) } : {}) } } : null,
    rigParts: rigPartsFor(asset, relatedAssets),
    flipX: Boolean(asset.flipX),
    effects: Array.isArray(asset.effects) ? asset.effects : [],
    effectAnchors: asset.effectAnchors || {},
    projectileImpactAnchor: asset.projectileImpactAnchor || null,
    stateAnimations: asset.stateAnimations || {},
    animationStates: Array.isArray(asset.animationStates) ? asset.animationStates : [],
    singleImageProfile: asset.singleImageProfile ? createSingleImageMonsterProfile(asset.singleImageProfile) : null,
    monsterStatusEffects: asset.monsterStatusEffects || null,
    atlasAudio: Object.entries(asset.atlasAudioAssets || {}).flatMap(([state, ids]) =>
      (Array.isArray(ids) ? ids : [ids]).map((id) => {
        const audio = relatedAssets.find((item) => item?.id === id && item.type === "audio" &&
          item.ownerAssetId === asset.id && item.ownerAudioState === state && item.status !== "archived");
        if (!audio?.path) return null;
        return {
          state,
          assetId: audio.id,
          key: (asset.type === "monster" ? "studio-monster-sound-" : "studio-plant-sound-") + audio.id,
          path: audio.path,
          ...(asset.atlasAudioCues?.find((cue) => cue?.assetId === audio.id) || audio.atlasAudioCue || {})
        };
      }).filter(Boolean)
    )
  };
  const behavior = asset.monsterProductionProfile?.behavior || asset.monsterBehavior;
  return asset.type === "monster"
    ? {
      ...common, ...animation, monsterProfile: asset.monsterProfile, combat: asset.combat,
       ...(asset.unifiedCombatProfile ? { unifiedCombatProfile: asset.unifiedCombatProfile } : {}),
      projectile: unifiedProjectileFor(asset),
      ...(behavior ? { monsterProductionProfile: { version: asset.monsterProductionProfile?.version || 3, behavior } } : {})
    }
    : { ...common, ...animation, combat: asset.combat, projectile: unifiedProjectileFor(asset) };
}
