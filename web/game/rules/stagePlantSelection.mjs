export function deriveStagePlantSelection({
  plants = [],
  unlockedIds = [],
  selectedIds = [],
  maxSelections = 6
} = {}) {
  const uniquePlants = [];
  const plantById = new Map();
  for (const plant of Array.isArray(plants) ? plants : []) {
    const id = typeof plant?.id === "string" ? plant.id : "";
    if (!id || plantById.has(id)) continue;
    plantById.set(id, plant);
    uniquePlants.push(plant);
  }

  const unlocked = new Set(Array.isArray(unlockedIds) ? unlockedIds : []);
  const unlockedPlants = uniquePlants.filter((plant) => unlocked.has(plant.id));
  const safeLimit = Math.max(0, Math.min(6, Number(maxSelections) || 0, unlockedPlants.length));
  const normalizedIds = [];
  for (const id of Array.isArray(selectedIds) ? selectedIds : []) {
    if (unlocked.has(id) && plantById.has(id) && !normalizedIds.includes(id) && normalizedIds.length < safeLimit) {
      normalizedIds.push(id);
    }
  }

  const selectedSet = new Set(normalizedIds);
  return {
    selectedIds: normalizedIds,
    selectedPlants: normalizedIds.map((id) => plantById.get(id)),
    availablePlants: unlockedPlants.filter((plant) => !selectedSet.has(plant.id)),
    remainingPlants: uniquePlants.filter((plant) => !selectedSet.has(plant.id)),
    unlockedCount: unlockedPlants.length,
    selectionLimit: safeLimit
  };
}
