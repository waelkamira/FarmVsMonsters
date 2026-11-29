export function canonicalPlantId(id) {
  return String(id || "").trim().toLowerCase();
}

/**
 * Stage rosters contain only assets owned by Studio. The first argument is
 * retained for call-site compatibility but built-in entries are intentionally
 * ignored so legacy plants cannot reappear after deletion.
 */
export function mergePlantLibraryEntries(_builtIns, assets) {
  const entries = new Map();
  for (const asset of Array.isArray(assets) ? assets : []) {
    if (!asset || asset.type !== "plant" || !asset.id) continue;
    const id = canonicalPlantId(asset.id);
    entries.set(id, { ...asset, id, type: "plant", builtin: false });
  }
  return [...entries.values()];
}
