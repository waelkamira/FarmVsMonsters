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
  const expectedType = asset.type === "monster" ? "monsterProjectile" : "plantProjectile";
  const linked = relatedAssets.find((item) => item?.id === attachment.assetId && item.type === expectedType && item.status !== "archived");
  if (!linked?.path) return null;
  return { ...attachment, path: linked.path };
}

export function createStudioCatalogRecord(asset, relatedAssets = [], publishedAt = asset?.updatedAt || new Date().toISOString()) {
  if (!asset || !["plant", "monster", "background"].includes(asset.type)) {
    throw new TypeError("Only plants, monsters, and backgrounds can be added to a game catalog.");
  }
  if (!asset.id || !asset.path) throw new TypeError("A catalog asset requires an ID and source path.");
  const common = { id: asset.id, name: asset.name, path: asset.path, publishedAt };
  if (asset.type === "background") return { ...common, filename: asset.filename };
  const animation = {
    rows: asset.rows,
    columns: asset.columns,
    spriteSheet: asset.spriteSheet,
    animationProfile: asset.animationProfile || null,
    rigProfile: asset.rigProfile || null,
    fxProfile: asset.fxProfile ? { ...asset.fxProfile, profile: { ...(asset.fxProfile.profile || {}), ...(asset.fxProfile.profile?.projectileAttachment ? { projectileAttachment: projectileAttachmentFor(asset, relatedAssets) } : {}) } } : null,
    rigParts: rigPartsFor(asset, relatedAssets),
    flipX: Boolean(asset.flipX),
    effects: Array.isArray(asset.effects) ? asset.effects : [],
    effectAnchors: asset.effectAnchors || {},
    projectileImpactAnchor: asset.projectileImpactAnchor || null,
    stateAnimations: asset.stateAnimations || {},
    animationStates: Array.isArray(asset.animationStates) ? asset.animationStates : []
  };
  return asset.type === "monster"
    ? { ...common, ...animation, monsterProfile: asset.monsterProfile, combat: asset.combat }
    : { ...common, ...animation, combat: asset.combat };
}
