import { canonicalPlantId } from "./plantIdentity.mjs";

/** Plant roster entries are unique by their exact Studio asset identity. */
export function hasStagePlant(entries, plantId) {
  const identity = canonicalPlantId(plantId);
  if (!identity) return false;
  return (Array.isArray(entries) ? entries : []).some(
    entry => canonicalPlantId(entry?.id) === identity,
  );
}

/** Add a plant only when its Studio asset ID is not already in this stage. */
export function addStagePlantOnce(entries, plantEntry) {
  const current = Array.isArray(entries) ? entries : [];
  if (!plantEntry?.id || hasStagePlant(current, plantEntry.id)) return current;
  return [...current, plantEntry];
}
