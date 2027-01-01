import { mergeBattleHudLayout } from "./battleHudLayoutMerge.mjs";

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const hasOwn = (value, key) => isObject(value) && Object.prototype.hasOwnProperty.call(value, key);
const stable = value => Array.isArray(value) ? value.map(stable) : isObject(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
const equal = (left, right) => JSON.stringify(stable(left)) === JSON.stringify(stable(right));

/**
 * Merge a local HUD draft against the latest source layout.
 * Older drafts may lack per-stage baseLayouts; in that case the caller must
 * supply the exact historical layout snapshot captured by draft.headSha.
 */
export function mergeBattleHudDraftLayouts({
  localLayouts,
  baseLayouts,
  historicalLayouts = null,
  remoteLayouts,
  conflictResolution = "manual"
}) {
  const layouts = {};
  const mergedStages = [];
  const conflicts = [];
  const resolvedConflicts = [];

  for (const [key, local] of Object.entries(localLayouts || {})) {
    const hasCapturedBase = hasOwn(baseLayouts, key);
    if (!hasCapturedBase && !isObject(historicalLayouts)) {
      conflicts.push({ stage: Number(key), fields: ["base snapshot unavailable"] });
      continue;
    }

    const base = hasCapturedBase ? baseLayouts[key] : historicalLayouts[key] ?? null;
    const remote = remoteLayouts?.[key] ?? null;
    const merged = mergeBattleHudLayout(base, local, remote, { conflictResolution });
    if (merged.resolvedConflicts.length) resolvedConflicts.push({ stage: Number(key), fields: merged.resolvedConflicts });
    if (merged.conflicts.length) {
      conflicts.push({ stage: Number(key), fields: merged.conflicts });
      continue;
    }

    layouts[key] = merged.value;
    if (!equal(merged.value, local)) mergedStages.push(Number(key));
  }

  return { layouts, mergedStages, conflicts, resolvedConflicts };
}
