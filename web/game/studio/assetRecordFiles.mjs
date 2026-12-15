const list = (value) => Array.isArray(value) ? value : [];
const addPath = (output, value, role, ownedByRecord = true) => {
  if (typeof value !== "string" || !value.trim() || !value.startsWith("/assets/")) return;
  output.push({ path: value, role, ownedByRecord });
};

/**
 * Enumerate every file path declared by a Studio record and its historical
 * snapshots. Ownership is explicit: undeclared dependency ownership is never
 * promoted to owned merely because the path appears in the record.
 */
export function enumerateRecordFiles(record) {
  const output = [];
  const snapshots = [record, ...list(record?.versions)];
  for (const [snapshotIndex, snapshot] of snapshots.entries()) {
    const prefix = snapshotIndex === 0 ? "" : `version-${snapshotIndex}:`;
    const add = (value, role, owned = true) => addPath(output, value, prefix + role, owned);
    add(snapshot?.path, "primary");
    add(snapshot?.atlasMetadataPath, "atlas-metadata");
    add(snapshot?.atlasAnimationMetadataPath, "atlas-animation-metadata");
    add(snapshot?.atlas?.jsonPath, "atlas-json");
    add(snapshot?.atlas?.imagePath, "atlas-image");
    for (const [key, value] of Object.entries(snapshot?.universalPackage?.resourcePaths || {})) add(value, "universal-resource:" + key);
    add(snapshot?.audio?.path, "audio");
    add(snapshot?.sound?.path, "sound");
    for (const sound of list(snapshot?.sounds)) add(sound?.path, "sound");
    for (const sound of list(snapshot?.soundAssignments)) add(sound?.path, "sound-assignment");
    const events = snapshot?.monsterProductionProfile?.behavior?.events || snapshot?.monsterBehavior?.events || {};
    for (const [eventId, event] of Object.entries(events)) {
      for (const step of list(event?.steps)) {
        if (step?.kind !== "sound") continue;
        for (const sound of list(step?.sounds)) add(sound?.path, "monster-event-audio:" + eventId);
      }
    }
    const attacks = snapshot?.monsterProductionProfile?.behavior?.attacks || snapshot?.monsterBehavior?.attacks || [];
    for (const attack of list(attacks)) if (attack?.kind === "projectile") add(attack.projectile?.path, "monster-attack-projectile:" + attack.id);
    const projectile = snapshot?.combat?.projectile;
    if (projectile?.managed !== true || projectile?.ownership !== "shared") add(projectile?.path, "combat-projectile", projectile?.ownership !== "shared");
    for (const [state, animation] of Object.entries(snapshot?.stateAnimations || {})) add(animation?.path, "state-animation:" + state);
    for (const animation of list(snapshot?.animationStates)) add(animation?.path, "animation-state:" + (animation?.id || "unknown"));
    for (const [relation, value] of Object.entries(snapshot?.dependencyRefs || {})) {
      for (const dependency of list(value).length ? list(value) : value ? [value] : []) {
        add(dependency?.path, "dependency-ref:" + relation, dependency?.ownership === "owned");
      }
    }
    for (const dependency of list(snapshot?.dependencies)) {
      if (!dependency || typeof dependency !== "object") continue;
      add(dependency.path, "dependency:" + (dependency.relation || "unknown"), dependency.ownership === "owned");
    }
  }
  const unique = new Map();
  for (const item of output) {
    const key = item.path + "\\u0000" + item.role + "\\u0000" + item.ownedByRecord;
    if (!unique.has(key)) unique.set(key, item);
  }
  return [...unique.values()];
}
