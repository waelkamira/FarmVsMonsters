export const SEED_LOADOUT_STORAGE_KEY = "farmVsMonsters.selectedPlants";
export const MAX_SEED_PACKETS = 6;

// Seed packet identities are loaded from the Studio plant catalog at runtime.
export const SEED_PACKET_IDS = Object.freeze([]);
export const REQUIRED_STARTER_SEEDS = Object.freeze([]);

export function normalizeSeedLoadout(selectedIds, unlockedIds, allowedIds = unlockedIds) {
  const allowed = new Set(Array.isArray(allowedIds) ? allowedIds : []);
  const unlocked = new Set(Array.isArray(unlockedIds) ? unlockedIds.filter(id => allowed.has(id)) : []);
  const selected = [];
  for (const id of Array.isArray(selectedIds) ? selectedIds : []) {
    if (unlocked.has(id) && !selected.includes(id) && selected.length < MAX_SEED_PACKETS) selected.push(id);
  }
  return selected;
}

export function createDefaultSeedLoadout(unlockedIds) {
  return normalizeSeedLoadout(Array.isArray(unlockedIds) ? unlockedIds.slice(0, MAX_SEED_PACKETS) : [], unlockedIds);
}
