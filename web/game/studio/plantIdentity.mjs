export function canonicalPlantId(id) {
  return String(id || "").trim().toLowerCase();
}

export function mergePlantLibraryEntries(_legacyBuiltIns, assets) {
  const entries = new Map();
  for (const asset of Array.isArray(assets) ? assets : []) {
    if (!asset || asset.type !== "plant" || typeof asset.id !== "string" || !asset.id.trim()) continue;
    entries.set(asset.id, { ...asset, type: "plant", builtin: false });
  }
  return [...entries.values()];
}
