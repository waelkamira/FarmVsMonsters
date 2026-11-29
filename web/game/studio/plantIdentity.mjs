const PLANT_ID_ALIASES = Object.freeze({
  "energy-mushroom": "mushroom",
  "pumpkin-level-1": "pumpkin",
  "pineapple-level-1": "pineapple",
  "hazelnut-level-1": "hazelnut",
  "mango-level-1": "mango",
  "snow-thrower-level-1": "snow-thrower",
});

export function canonicalPlantId(id) {
  const value = String(id || "").trim().toLowerCase();
  return PLANT_ID_ALIASES[value] || value;
}

/**
 * The Studio registry is the only source of plant entities.
 * Legacy asset IDs are normalized to their gameplay entity ID, but no
 * built-in plant definitions are synthesized or merged into the library.
 */
export function buildStudioPlantLibraryEntries(assets) {
  const entries = new Map();
  for (const asset of Array.isArray(assets) ? assets : []) {
    if (!asset || asset.type !== "plant" || !asset.id || asset.status === "archived" || asset.tombstoned === true) continue;
    const id = canonicalPlantId(asset.id);
    entries.set(id, {
      ...asset,
      id,
      assetId: asset.id,
      type: "plant",
      source: "studio",
      builtin: false,
    });
  }
  return [...entries.values()];
}
