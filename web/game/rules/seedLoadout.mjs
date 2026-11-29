export const MAX_SEED_PACKETS = 6;

/**
 * Normalizes a selection against the IDs supplied by the active Studio stage
 * roster. This module contains no plant names, starter IDs or unlock policy.
 */
export function normalizeSeedLoadout(selectedIds, availableIds, max = MAX_SEED_PACKETS) {
  const available = new Set(Array.isArray(availableIds)
    ? availableIds.filter(id => typeof id === "string" && id.trim())
    : []);
  const limit = Number.isInteger(max) ? Math.max(0, Math.min(MAX_SEED_PACKETS, max)) : MAX_SEED_PACKETS;
  const selected = [];
  for (const id of Array.isArray(selectedIds) ? selectedIds : []) {
    if (available.has(id) && !selected.includes(id) && selected.length < limit) selected.push(id);
  }
  return selected;
}

export function createDefaultSeedLoadout(availableIds = []) {
  return normalizeSeedLoadout(availableIds, availableIds);
}
