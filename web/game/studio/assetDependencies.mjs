import { enumerateRecordFiles } from "./assetRecordFiles.mjs";
function asList(value) { return Array.isArray(value) ? value : []; }
function normalizePath(value) { return typeof value === "string" ? value.trim() : ""; }
const OWNERSHIP = new Set(["owned", "shared", "external"]);
const DEFAULT_DELETE_POLICY = Object.freeze({ owned: "delete-if-unreferenced", shared: "retain", external: "retain" });
function normalizedRelation(owner, reference, byId, defaults = {}) {
  const id = typeof reference === "string" ? reference : reference?.targetId || reference?.assetId || reference?.id;
  const targetId = id == null ? "" : String(id);
  const target = targetId ? byId.get(targetId) : null;
  const ownershipKnown = OWNERSHIP.has(reference?.ownership) || (OWNERSHIP.has(defaults.ownership) && defaults.ownership !== "shared");
  const ownership = OWNERSHIP.has(reference?.ownership) ? reference.ownership : (defaults.ownership || "shared");
  return {
    kind: reference?.kind || defaults.kind || "asset",
    relation: String(reference?.relation || defaults.relation || "reference"),
    targetId: targetId || null,
    targetName: reference?.targetName || target?.name || targetId || reference?.path || "تبعية بلا معرّف",
    targetType: reference?.targetType || target?.type || null,
    path: normalizePath(reference?.path || target?.path),
    resolved: Boolean(target || (reference?.path && (ownership === "external" || reference?.kind === "embedded-file" || defaults.kind === "embedded-file"))),
    ownership,
    ownershipKnown,
    source: String(reference?.source || defaults.source || "asset.dependencies"),
    onDelete: String(reference?.onDelete || DEFAULT_DELETE_POLICY[ownership]),
    restoreRequired: reference?.restoreRequired === true
  };
}
function declaredDependencies(asset, byId) {
  const dependencies = [];
  const effectIds = [
    ...asList(asset?.effects),
    ...asList(asset?.combat?.effects),
    ...asList(asset?.vfx?.effects)
  ];
  for (const value of effectIds) {
    const id = typeof value === "string" ? value : value?.id || value?.effectId;
    if (!id) continue;
    const relation = normalizedRelation(asset, { id: String(id), relation: "visual-effect", source: "effects", ownership: value?.ownership || "shared" }, byId);
    if (!relation.resolved) {
      relation.kind = "effect-library-reference";
      relation.targetType = "effect";
      relation.resolved = true;
      relation.ownership = "external";
      relation.onDelete = "retain";
    }
    dependencies.push(relation);
  }
  for (const value of [...asList(asset?.sounds), ...asList(asset?.soundAssignments)]) {
    const id = typeof value === "string" ? value : value?.id || value?.key || value?.assetId;
    if (!id) continue;
    const target = byId.get(String(id));
    const ownership = target?.type === "audio" && target.ownerAssetId === asset.id ? "owned" : (value?.ownership || "shared");
    dependencies.push(normalizedRelation(asset, { ...(typeof value === "object" ? value : {}), id: String(id), relation: "sound-event", source: "soundAssignments", ownership }, byId));
  }
  const sound = asset?.audio || asset?.sound;
  if (sound?.id || sound?.key || sound?.assetId) {
    const id = sound.id || sound.key || sound.assetId;
    const target = byId.get(String(id));
    const ownership = target?.type === "audio" && target.ownerAssetId === asset.id ? "owned" : (sound.ownership || "shared");
    dependencies.push(normalizedRelation(asset, { ...sound, id: String(id), relation: "sound-event", source: asset?.audio ? "audio" : "sound", ownership }, byId));
  }
  const fxProjectile = asset?.fxProfile?.profile?.projectileAttachment;
  if (fxProjectile?.assetId) {
    const target = byId.get(String(fxProjectile.assetId));
    const expectedType = asset?.type === "monster" ? "monsterProjectile" : "plantProjectile";
    dependencies.push(target && ["projectile", "plantProjectile", "monsterProjectile"].includes(target.type) && target.id !== asset.id && target.status !== "archived"
      ? { ...normalizedRelation(asset, { id: target.id, relation: "fx-projectile", source: "fxProfile.projectileAttachment", ownership: "shared" }, byId), targetName: target.name || target.id, targetType: target.type, path: normalizePath(target.path), resolved: true }
      : { ...normalizedRelation(asset, { id: String(fxProjectile.assetId), relation: "fx-projectile", source: "fxProfile.projectileAttachment", ownership: "shared" }, byId), targetName: String(fxProjectile.assetId), targetType: expectedType, resolved: false });
  }
  const projectile = asset?.combat?.projectile;
  const expectedCombatProjectileType = asset?.type === "monster" ? "monsterProjectile" : "plantProjectile";
  if (projectile && (projectile.id || projectile.path)) {
    const projectileId = projectile.id ? String(projectile.id) : "";
    const target = projectileId ? byId.get(projectileId) : null;
    if (projectile.managed === true) {
      const validTarget = ["projectile", "plantProjectile", "monsterProjectile"].includes(target?.type) && target.id !== asset.id ? target : null;
      dependencies.push(validTarget
        ? { ...normalizedRelation(asset, { id: validTarget.id, relation: "projectile", ownership: "shared", source: "combat.projectile" }, byId, { ownership: "shared" }), targetName: validTarget.name || validTarget.id, targetType: validTarget.type, path: normalizePath(projectile.path || validTarget.path), resolved: true }
        : { ...normalizedRelation(asset, { id: projectileId, relation: "projectile", ownership: "shared", source: "combat.projectile" }, byId, { ownership: "shared" }), targetName: projectileId || projectile.filename || "قذيفة مُدارة", targetType: expectedCombatProjectileType, path: normalizePath(projectile.path), resolved: false });
    } else if (projectile.managed === false) {
      dependencies.push({ ...normalizedRelation(asset, { relation: "projectile", path: projectile.path, ownership: projectile.ownership || "owned", source: "combat.projectile" }, byId, { kind: "embedded-file" }), targetId: null, targetName: projectile.filename || projectileId || "ملف القذيفة", targetType: expectedCombatProjectileType, managedWithOwner: true });
    } else {
      dependencies.push(["projectile", "plantProjectile", "monsterProjectile"].includes(target?.type) && target.id !== asset.id
        ? { ...normalizedRelation(asset, { id: target.id, relation: "projectile", ownership: projectile.ownership, source: "combat.projectile" }, byId), targetName: target.name || target.id, targetType: target.type, path: normalizePath(projectile.path || target.path), resolved: true }
        : { ...normalizedRelation(asset, { relation: "projectile", path: projectile.path, ownership: projectile.ownership || "owned", source: "combat.projectile" }, byId, { kind: "embedded-file" }), targetId: null, targetName: projectile.filename || projectileId || "ملف القذيفة", targetType: expectedCombatProjectileType, managedWithOwner: true });
    }
  }
  for (const bone of asList(asset?.rigProfile?.bones)) {
    const partId = bone?.part?.assetId ? String(bone.part.assetId) : "";
    if (!partId) continue;
    const target = byId.get(partId);
    dependencies.push(target && target.id !== asset.id && ["item", "plant", "monster", "effect"].includes(target.type) && target.status !== "archived"
      ? { ...normalizedRelation(asset, { id: target.id, relation: "rig-part", ownership: bone.part.ownership, source: "rigProfile.bones" }, byId, { ownership: "shared" }), targetName: target.name || target.id, targetType: target.type, path: normalizePath(target.path), resolved: true }
      : { ...normalizedRelation(asset, { id: partId, relation: "rig-part", ownership: bone.part.ownership, source: "rigProfile.bones" }, byId, { ownership: "shared" }), targetName: partId, targetType: null, path: "", resolved: false });
  }
  for (const reference of asList(asset?.dependencies)) {
    const id = typeof reference === "string" ? reference : reference?.targetId || reference?.assetId || reference?.id;
    if (!id && !reference?.path) continue;
    dependencies.push(normalizedRelation(asset, reference, byId, { ownership: "shared" }));
  }
  for (const [relation, reference] of Object.entries(asset?.dependencyRefs || {})) {
    for (const item of asList(reference).length ? asList(reference) : reference ? [reference] : []) {
      dependencies.push(normalizedRelation(asset, typeof item === "string" ? { id: item } : item, byId, { relation, source: "dependencyRefs." + relation, ownership: "shared" }));
    }
  }
  for (const [state, ids] of Object.entries(asset?.atlasAudioAssets || {})) {
    for (const id of asList(ids).length ? asList(ids) : ids ? [ids] : []) {
      const target = byId.get(String(id));
      dependencies.push(target && target.type === "audio" && target.ownerAssetId === asset.id &&
        target.ownerAudioState === state
        ? { ...normalizedRelation(asset, { id: String(id), relation: "atlas-movement-audio", source: "atlasAudioAssets." + state, ownership: "owned" }, byId, { ownership: "owned" }), targetName: target.name || target.id, targetType: "audio", path: normalizePath(target.path), resolved: true }
        : { ...normalizedRelation(asset, { id: String(id), relation: "atlas-movement-audio", source: "atlasAudioAssets." + state, ownership: "owned" }, byId, { ownership: "owned" }), targetType: "audio", resolved: false });
    }
  }
  const monsterEvents = asset?.monsterProductionProfile?.behavior?.events || asset?.monsterBehavior?.events || {};
  for (const [eventId, event] of Object.entries(monsterEvents)) {
    for (const step of asList(event?.steps)) {
      if (step?.kind !== "sound") continue;
      for (const sound of asList(step?.sounds)) {
        if (!sound?.assetId) continue;
        const soundAsset = byId.get(String(sound.assetId));
        const ownership = soundAsset?.type === "audio" && soundAsset.ownerAssetId === asset.id ? "owned" : (sound.ownership || "shared");
        dependencies.push(normalizedRelation(asset, { id: String(sound.assetId), path: sound.path, relation: "monster-event-audio", source: "monsterProductionProfile.behavior.events." + eventId, ownership }, byId));
      }
    }
  }
  const monsterAttacks = asset?.monsterProductionProfile?.behavior?.attacks || asset?.monsterBehavior?.attacks || [];
  for (const attack of asList(monsterAttacks)) {
    const projectile = attack?.projectile;
    if (attack?.kind === "projectile" && projectile?.assetId) {
      dependencies.push(normalizedRelation(asset, { id: String(projectile.assetId), path: projectile.path, relation: "monster-attack-projectile", source: "monsterProductionProfile.behavior.attacks." + attack.id, ownership: "shared" }, byId));
    }
  }
  for (const attack of asList(asset?.unifiedCombatProfile?.attacks)) {
    const projectile = attack?.projectile;
    if (attack?.means === "projectile" && projectile?.assetId) {
      const target = byId.get(String(projectile.assetId));
      dependencies.push(target && ["projectile", "plantProjectile", "monsterProjectile"].includes(target.type) && target.id !== asset.id
        ? { ...normalizedRelation(asset, { id: String(projectile.assetId), path: projectile.path, relation: "unified-monster-attack-projectile", source: "unifiedCombatProfile.attacks." + attack.id, ownership: "shared" }, byId), targetName: target.name || target.id, targetType: target.type, path: normalizePath(projectile.path || target.path), resolved: true }
        : { ...normalizedRelation(asset, { id: String(projectile.assetId), path: projectile.path, relation: "unified-monster-attack-projectile", source: "unifiedCombatProfile.attacks." + attack.id, ownership: "shared" }, byId), targetType: "projectile", resolved: false });
    }
  }
  for (const [state, animation] of Object.entries(asset?.stateAnimations || {})) {
    if (animation?.assetId || animation?.id) dependencies.push(normalizedRelation(asset, { ...animation, relation: "animation-frame", source: "stateAnimations." + state }, byId, { ownership: "shared" }));
  }
  if (asset?.atlas?.assetId || asset?.atlas?.id) dependencies.push(normalizedRelation(asset, { ...asset.atlas, relation: "atlas", source: "atlas" }, byId, { ownership: "shared" }));
  return dependencies;
}
function collectFileUses(assets) {
  const uses = new Map();
  const records = asList(assets);
  const byId = new Map(records.filter((asset) => asset?.id).map((asset) => [String(asset.id), asset]));
  for (const asset of records) {
    const snapshots = [asset, ...asList(asset?.versions)];
    const managedProjectileKeys = new Set(snapshots.flatMap((snapshot, index) => {
      const prefix = index === 0 ? "" : `version-${index}:`;
      const projectile = snapshot?.combat?.projectile;
      const managedTarget = projectile?.id ? byId.get(String(projectile.id)) : null;
      const managed = projectile?.managed === true ||
        (projectile?.managed !== false && ["projectile", "plantProjectile", "monsterProjectile"].includes(managedTarget?.type));
      const combatKeys = managed && typeof projectile?.path === "string" && projectile.path.trim()
        ? [prefix + "projectile\\u0000" + projectile.path.trim()]
        : [];
      const unifiedKeys = asList(snapshot?.unifiedCombatProfile?.attacks)
        .filter((attack) => attack?.means === "projectile" && attack.projectile?.assetId &&
          ["projectile", "plantProjectile", "monsterProjectile"].includes(byId.get(String(attack.projectile.assetId))?.type) &&
          typeof attack.projectile.path === "string" && attack.projectile.path.trim())
        .map((attack) => prefix + "unified-monster-attack-projectile:" + attack.id + "\\u0000" + attack.projectile.path.trim());
      return [...combatKeys, ...unifiedKeys];
    }));
    for (const file of enumerateRecordFiles(asset)) {
      const normalized = normalizePath(file.path);
      if (!normalized) continue;
      // Managed projectiles are asset-to-asset relations, not a second file
      // use owned by the character that references them.
      if (managedProjectileKeys.has(file.role + "\\u0000" + normalized)) continue;
      if (!uses.has(normalized)) uses.set(normalized, []);
      uses.get(normalized).push({
        assetId: asset.id,
        assetName: asset.name || asset.id,
        role: file.role
      });
    }
  }
  return uses;
}
export function buildAssetDependencyReport(assets, assetId) {
  const list = asList(assets);
  const asset = list.find((item) => item?.id === assetId);
  if (!asset) return null;
  const byId = new Map(list.filter((item) => item?.id).map((item) => [String(item.id), item]));
  const graph = new Map(list.filter((item) => item?.id).map((item) => [
    String(item.id),
    [item, ...asList(item?.versions)].flatMap((snapshot) => declaredDependencies(snapshot, byId))
  ]));
  const dependencies = graph.get(String(assetId)) || [];
  const dependentRelations = new Map();
  for (const candidate of list) {
    if (candidate.id === assetId) continue;
    for (const dependency of graph.get(String(candidate.id)) || []) {
      if (dependency.kind !== "asset" || dependency.targetId !== String(assetId)) continue;
      const key = String(candidate.id) + "\\u0000" + dependency.relation;
      if (!dependentRelations.has(key)) {
        dependentRelations.set(key, {
          assetId: candidate.id,
          assetName: candidate.name || candidate.id,
          assetType: candidate.type,
          relation: dependency.relation,
          ownership: dependency.ownership, source: dependency.source, onDelete: dependency.onDelete
        });
      }
    }
  }
  const dependents = [...dependentRelations.values()];
  const fileUses = collectFileUses(list), sharedFiles = [];
  for (const [path, references] of fileUses) {
    const otherReferences = references.filter((reference) => reference.assetId !== assetId);
    const ownReferences = references.filter((reference) => reference.assetId === assetId);
    if (ownReferences.length && otherReferences.length) sharedFiles.push({ path, ownRoles: ownReferences.map((item) => item.role), usedBy: otherReferences });
  }
  const pendingRelease = asset.status === "approved" || Boolean(asset.releaseRequest?.number && asset.releaseRequest.state !== "merged");
  const protectedStatus = asset.status === "published" || pendingRelease;
  const unresolved = dependencies.filter((dependency) => !dependency.resolved);
  return {
    assetId, dependencies, dependents, sharedFiles, unresolved,
    canArchive: !protectedStatus && asset.status !== "archived" && dependents.length === 0,
    canReplace: !pendingRelease && dependents.length === 0,
    archiveBlockers: dependents.map((item) => item.assetName),
    warnings: [
      ...(pendingRelease ? ["يوجد طلب نشر مفتوح؛ أغلقه أو انتظر نتيجته قبل تعديل هذا الأصل."] : []),
      ...unresolved.map((item) => "تعذر تحديد ملف التبعية: " + item.targetName),
      ...sharedFiles.map((item) => "الملف " + item.path + " مشترك مع " + item.usedBy.map((use) => use.assetName).join("، ") + "؛ الاستبدال ينشئ مساراً جديداً ولا يغيّر النسخ الأخرى.")
    ]
  };
}
export function getAssetDependents(assets, assetId) { return buildAssetDependencyReport(assets, assetId)?.dependents || []; }
