import { mergeBattleHudLayout } from "./battleHudLayoutMerge.mjs";

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const hasOwn = (value, key) => isObject(value) && Object.prototype.hasOwnProperty.call(value, key);

/**
 * Merge a local HUD draft against the latest source layout.
 * Older drafts may lack per-stage baseLayouts; in that case the caller must
 * supply the exact historical layout snapshot captured by draft.headSha.
 */
export function mergeBattleHudDraftLayouts({
  localLayouts,
  baseLayouts,
  historicalLayouts = null,
  remoteLayouts
}) {
  const layouts = {};
  const mergedStages = [];
  const conflicts = [];

  for (const [key, local] of Object.entries(localLayouts || {})) {
    const hasCapturedBase = hasOwn(baseLayouts, key);
    if (!hasCapturedBase && !isObject(historicalLayouts)) {
      conflicts.push({ stage: Number(key), fields: ["base snapshot unavailable"] });
      continue;
    }

    const base = hasCapturedBase ? baseLayouts[key] : historicalLayouts[key] ?? null;
    const remote = remoteLayouts?.[key] ?? null;
    const merged = mergeBattleHudLayout(base, local, remote);
    if (merged.conflicts.length) {
      conflicts.push({ stage: Number(key), fields: merged.conflicts });
      continue;
    }

    layouts[key] = merged.value;
    if (JSON.stringify(merged.value) !== JSON.stringify(local)) mergedStages.push(Number(key));
  }

  return { layouts, mergedStages, conflicts };
}
