function copyJson(value) {
  return value === undefined || value === null ? value : JSON.parse(JSON.stringify(value));
}

function resetMonsterProductionForDraft(asset) {
  if (asset?.type !== "monster" || !asset.monsterProductionProfile || typeof asset.monsterProductionProfile !== "object") return {};
  return {
    monsterProductionProfile: {
      ...copyJson(asset.monsterProductionProfile),
      version: 3,
      lifecycle: { version: 1, stage: "draft", stageChangedAt: null, testRecord: null, migratedFromLegacy: false },
      activeTestSession: null,
      configHash: null
    }
  };
}

function copyCombat(combat) {
  return combat ? copyJson(combat) : null;
}

export function snapshotStudioAsset(asset, versionNumber) {
  return {
    versionNumber,
    savedAt: asset.updatedAt || asset.createdAt || new Date().toISOString(),
    id: asset.id,
    type: asset.type,
    name: asset.name,
    filename: asset.filename,
    path: asset.path,
    rows: asset.rows,
    columns: asset.columns,
    spriteSheet: asset.spriteSheet,
    combat: copyCombat(asset.combat),
    animationProfile: copyJson(asset.animationProfile),
    stateAnimations: copyJson(asset.stateAnimations),
    animationStates: copyJson(asset.animationStates),
    rigProfile: copyJson(asset.rigProfile),
    cutoutRigProfile: copyJson(asset.cutoutRigProfile),
    fxProfile: copyJson(asset.fxProfile),
    monsterProfile: copyJson(asset.monsterProfile),
    monsterStatusEffects: copyJson(asset.monsterStatusEffects),
    effects: copyJson(asset.effects),
    effectAnchors: copyJson(asset.effectAnchors),
    projectileImpactAnchor: copyJson(asset.projectileImpactAnchor),
    dependencies: copyJson(asset.dependencies),
    fieldMeta: copyJson(asset.fieldMeta)
  };
}

export function createStudioAssetRevision(existing, nextRecord) {
  if (!existing) return { ...nextRecord, revision: 1, versions: [] };
  const currentRevision = Number.isInteger(existing.revision) && existing.revision > 0 ? existing.revision : 1;
  const versions = Array.isArray(existing.versions) ? existing.versions : [];
  return {
    ...nextRecord,
    revision: currentRevision + 1,
    versions: [...versions, snapshotStudioAsset(existing, currentRevision)]
  };
}

export function restoreStudioAssetRevision(asset, versionNumber, timestamp = new Date().toISOString()) {
  const target = (Array.isArray(asset.versions) ? asset.versions : []).find(version => version.versionNumber === Number(versionNumber));
  if (!target) throw new Error("الإصدار المطلوب غير موجود في سجل هذا الأصل.");
  const currentRevision = Number.isInteger(asset.revision) && asset.revision > 0 ? asset.revision : 1;
  const versions = Array.isArray(asset.versions) ? asset.versions : [];
  const currentSnapshot = snapshotStudioAsset(asset, currentRevision);
  return {
    ...asset,
    ...resetMonsterProductionForDraft(asset),
    name: target.name,
    filename: target.filename,
    path: target.path,
    rows: target.rows,
    columns: target.columns,
    spriteSheet: target.spriteSheet,
    combat: copyCombat(target.combat),
    animationProfile: copyJson(target.animationProfile),
    stateAnimations: copyJson(target.stateAnimations),
    animationStates: copyJson(target.animationStates),
    rigProfile: copyJson(target.rigProfile),
    cutoutRigProfile: copyJson(target.cutoutRigProfile),
    fxProfile: copyJson(target.fxProfile),
    monsterProfile: copyJson(target.monsterProfile),
    monsterStatusEffects: copyJson(target.monsterStatusEffects),
    effects: copyJson(target.effects),
    effectAnchors: copyJson(target.effectAnchors !== undefined ? target.effectAnchors : asset.effectAnchors),
    projectileImpactAnchor: copyJson(target.projectileImpactAnchor !== undefined ? target.projectileImpactAnchor : asset.projectileImpactAnchor),
    dependencies: copyJson(target.dependencies),
    fieldMeta: copyJson(target.fieldMeta !== undefined ? target.fieldMeta : asset.fieldMeta),
    revision: currentRevision + 1,
    versions: [...versions, currentSnapshot],
    status: "draft",
    releaseRequest: null,
    publishedAt: null,
    testingAt: null,
    archivedAt: null,
    restoredFromVersion: target.versionNumber,
    updatedAt: timestamp
  };
}

export function cloneStudioAsset(asset, newId, newName, timestamp = new Date().toISOString()) {
  const id = String(newId || "").trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 64) {
    throw new TypeError("معرّف النسخة يجب أن يكون أحرفاً إنجليزية صغيرة وأرقاماً وشرطات فقط.");
  }
  if (!asset?.path || !asset?.type) throw new TypeError("لا يمكن نسخ أصل غير مكتمل.");
  return {
    ...asset,
    ...resetMonsterProductionForDraft(asset),
    combat: copyCombat(asset.combat),
    animationProfile: copyJson(asset.animationProfile),
    stateAnimations: copyJson(asset.stateAnimations),
    animationStates: copyJson(asset.animationStates),
    rigProfile: copyJson(asset.rigProfile),
    cutoutRigProfile: copyJson(asset.cutoutRigProfile),
    fxProfile: copyJson(asset.fxProfile),
    monsterProfile: copyJson(asset.monsterProfile),
    monsterStatusEffects: copyJson(asset.monsterStatusEffects),
    effects: copyJson(asset.effects),
    effectAnchors: copyJson(asset.effectAnchors),
    projectileImpactAnchor: copyJson(asset.projectileImpactAnchor),
    dependencies: copyJson(asset.dependencies),
    id,
    name: String(newName || `${asset.name || asset.id} (نسخة)`).trim().slice(0, 80) || id,
    revision: 1,
    versions: [],
    status: "draft",
    releaseRequest: null,
    archivedAt: null,
    publishedAt: null,
    testingAt: null,
    restoredFromVersion: null,
    clonedFrom: asset.id,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}
