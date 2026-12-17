const list = (value) => Array.isArray(value) ? value : [];
const addPath = (output, value, role, ownedByRecord = true) => {
  if (typeof value !== "string" || !value.trim()) return;
  output.push({ path: value, role, ownedByRecord });
};

/**
 * Canonical inventory of paths declared by a Studio record and its revisions.
 * Keep historical role names stable: dependency reports and callers display them.
 * Ownership is explicit for dependency edges; unknown ownership is not ownership.
 */
export function enumerateRecordFiles(record) {
  const output = [];
  const snapshots = [record, ...list(record?.versions)];
  for (const [snapshotIndex, snapshot] of snapshots.entries()) {
    const prefix = snapshotIndex === 0 ? "" : `version-${snapshotIndex}:`;
    const add = (value, role, owned = true) => addPath(output, value, prefix + role, owned);
    add(snapshot?.path, "primary");
    add(snapshot?.atlasMetadataPath, "atlas-metadata");
    add(snapshot?.atlas?.jsonPath, "atlas-json");
    add(snapshot?.atlas?.imagePath, "atlas-image");
    add(snapshot?.atlasAnimationMetadataPath, "atlas-animation-metadata");
    for (const [key, value] of Object.entries(snapshot?.universalPackage?.resourcePaths || {})) {
      add(value, "universal-resource:" + key);
    }
    add(snapshot?.audio?.path, "audio");
    add(snapshot?.sound?.path, "sound");
    for (const sound of list(snapshot?.sounds)) add(sound?.path, "sound");
    for (const sound of list(snapshot?.soundAssignments)) add(sound?.path, "sound-assignment");

    const attacks = snapshot?.monsterProductionProfile?.behavior?.attacks || snapshot?.monsterBehavior?.attacks || [];
    for (const attack of list(attacks)) {
      if (attack?.kind === "projectile") add(attack.projectile?.path, "monster-attack-projectile:" + attack.id, false);
    }
    const unifiedProfile = snapshot?.unifiedCombatProfile;
    add(unifiedProfile?.clips?.file, "unified-monster-state-clip");
    for (const attack of list(unifiedProfile?.attacks)) {
      add(attack?.clip?.file, "unified-monster-attack-clip:" + attack.id);
      if (attack?.means === "projectile") {
        add(attack.projectile?.path, "unified-monster-attack-projectile:" + attack.id, false);
      }
    }
    const events = snapshot?.monsterProductionProfile?.behavior?.events || snapshot?.monsterBehavior?.events || {};
    for (const [eventId, event] of Object.entries(events)) {
      for (const step of list(event?.steps)) {
        if (step?.kind !== "sound") continue;
        for (const sound of list(step?.sounds)) add(sound?.path, "monster-audio:" + eventId);
      }
    }
    for (const [state, animation] of Object.entries(snapshot?.stateAnimations || {})) {
      add(animation?.path, "animation:" + state);
    }
    for (const animation of list(snapshot?.animationStates)) {
      add(animation?.path, "animation:" + animation?.id);
    }

    const projectile = snapshot?.combat?.projectile;
    // A managed:true shared projectile was deliberately excluded from owned
    // paths before this inventory existed. managed:false remains an embedded
    // owned file even when its ownership label is "shared".
    add(projectile?.path, "projectile", !(projectile?.managed === true && projectile?.ownership === "shared"));

    for (const [relation, value] of Object.entries(snapshot?.dependencyRefs || {})) {
      const entries = list(value).length ? list(value) : value ? [value] : [];
      for (const dependency of entries) {
        add(dependency?.path, dependency?.relation || relation, dependency?.ownership === "owned");
      }
    }
    for (const dependency of list(snapshot?.dependencies)) {
      if (!dependency || typeof dependency !== "object") continue;
      add(dependency.path, dependency.relation || "dependency", dependency.ownership === "owned");
    }
  }

  const unique = new Map();
  for (const item of output) {
    const key = item.path + "\u0000" + item.role + "\u0000" + item.ownedByRecord;
    if (!unique.has(key)) unique.set(key, item);
  }
  return [...unique.values()];
}
