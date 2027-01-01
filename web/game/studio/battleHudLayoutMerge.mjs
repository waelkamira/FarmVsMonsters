const MISSING = Symbol("missing");
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const clone = value => value === MISSING ? MISSING : value;
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (isObject(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}
const equal = (left, right) => left === MISSING || right === MISSING
  ? left === right
  : JSON.stringify(stable(left)) === JSON.stringify(stable(right));
const keyedArray = value => Array.isArray(value)
  && value.every(item => isObject(item) && typeof item.id === "string")
  && new Set(value.map(item => item.id)).size === value.length;
const ids = value => value.map(item => item.id);
function mergeNode(base, local, remote, path, conflicts, resolvedConflicts, conflictResolution) {
  if (equal(local, base)) return clone(remote);
  if (equal(remote, base)) return clone(local);
  if (equal(local, remote)) return clone(local);

  if ((base === MISSING || base === null || isObject(base)) && isObject(local) && isObject(remote)) {
    const baseObject = isObject(base) ? base : {};
    const result = {};
    const keys = new Set([...Object.keys(baseObject), ...Object.keys(local), ...Object.keys(remote)]);
    for (const key of keys) {
      const value = mergeNode(
        Object.prototype.hasOwnProperty.call(baseObject, key) ? baseObject[key] : MISSING,
        Object.prototype.hasOwnProperty.call(local, key) ? local[key] : MISSING,
        Object.prototype.hasOwnProperty.call(remote, key) ? remote[key] : MISSING,
        path ? path + "." + key : key,
        conflicts,
        resolvedConflicts,
        conflictResolution
      );
      // Define data properties explicitly so user-authored keys such as
      // "__proto__" survive the merge instead of mutating the result prototype.
      if (value !== MISSING) Object.defineProperty(result, key, {
        value, enumerable: true, configurable: true, writable: true
      });
    }
    return result;
  }

  if ((base === MISSING || base === null || keyedArray(base)) && keyedArray(local) && keyedArray(remote)) {
    const baseArray = Array.isArray(base) ? base : [];
    const baseIds = ids(baseArray), localIds = ids(local), remoteIds = ids(remote);
    const common = baseIds.filter(id => localIds.includes(id) && remoteIds.includes(id));
    const baseCommon = baseIds.filter(id => common.includes(id));
    const localCommon = localIds.filter(id => common.includes(id));
    const remoteCommon = remoteIds.filter(id => common.includes(id));
    const localReordered = !equal(localCommon, baseCommon);
    const remoteReordered = !equal(remoteCommon, baseCommon);
    if (localReordered && remoteReordered && !equal(localCommon, remoteCommon)) {
      if (conflictResolution === "prefer-local") resolvedConflicts.push(path + ".[order]");
      else conflicts.push(path + ".[order]");
    }
    const preferred = localReordered && (conflictResolution === "prefer-local" || !remoteReordered) ? localIds : remoteIds;
    const order = [...preferred, ...localIds, ...remoteIds, ...baseIds];
    const baseMap = new Map(baseArray.map(item => [item.id, item]));
    const localMap = new Map(local.map(item => [item.id, item]));
    const remoteMap = new Map(remote.map(item => [item.id, item]));
    const result = [];
    for (const id of order) {
      if (result.some(item => item.id === id)) continue;
      const value = mergeNode(
        baseMap.has(id) ? baseMap.get(id) : MISSING,
        localMap.has(id) ? localMap.get(id) : MISSING,
        remoteMap.has(id) ? remoteMap.get(id) : MISSING,
        path + "[id=" + id + "]",
        conflicts,
        resolvedConflicts,
        conflictResolution
      );
      if (value !== MISSING) result.push(value);
    }
    return result;
  }

  if (conflictResolution === "prefer-local") {
    resolvedConflicts.push(path || "$");
    return clone(local);
  }
  conflicts.push(path || "$");
  return clone(local);
}

/**
 * Three-way merge a locally edited stage layout with the latest saved layout.
 * Independent field/element changes are combined; same-field edits are reported.
 */
export function mergeBattleHudLayout(base, local, remote, options = {}) {
  const conflictResolution = options.conflictResolution || "manual";
  const conflicts = [];
  const resolvedConflicts = [];
  const value = mergeNode(base ?? null, local ?? null, remote ?? null, "", conflicts, resolvedConflicts, conflictResolution);
  return { value, conflicts: [...new Set(conflicts)], resolvedConflicts: [...new Set(resolvedConflicts)] };
}
