export const SEED_LOADOUT_STORAGE_KEY = "farmVsMonsters.selectedPlants";
export const MAX_SEED_PACKETS = 6;

// Availability is supplied by the published Studio catalog or the current stage roster.
export function normalizeSeedLoadout(selectedIds, availableIds) {
  const available = new Set(Array.isArray(availableIds) ? availableIds : []);
  return [...new Set((Array.isArray(selectedIds) ? selectedIds : []).filter(id => available.has(id)))]
    .slice(0, MAX_SEED_PACKETS);
}
