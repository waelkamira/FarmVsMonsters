import { canonicalPlantId } from "./plantIdentity.mjs";

/**
 * Plant roster entries are unique by canonical plant identity within one stage.
 * Legacy aliases such as "hazelnut-level-1" and "hazelnut" count as the same plant.
 */
export function hasStagePlant(entries, plantId) {
  const identity = canonicalPlantId(plantId);
  if (!identity) return false;
  return (Array.isArray(entries) ? entries : []).some(
    entry => canonicalPlantId(entry?.id) === identity,
  );
}

/**
 * Add a plant only when its canonical identity is not already in this stage.
 * Returns the original array when the plant is already present, making this
 * safe to call inside a functional React state update.
 */
export function addStagePlantOnce(entries, plantEntry) {
  const current = Array.isArray(entries) ? entries : [];
  if (!plantEntry?.id || hasStagePlant(current, plantEntry.id)) return current;
  return [...current, plantEntry];
}
