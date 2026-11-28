const PLANT_ID_ALIASES = Object.freeze({
  "radish-level-1": "radish",
  "energy-mushroom": "mushroom",
  "pumpkin-level-1": "pumpkin",
  "pineapple-level-1": "pineapple",
  "hazelnut-level-1": "hazelnut",
  "mango-level-1": "mango",
  "snow-thrower-level-1": "snow-thrower",
  "electric-mushroom-level-1": "electric-mushroom",
});

export function canonicalPlantId(id) {
  const value = String(id || "").trim().toLowerCase();
  return PLANT_ID_ALIASES[value] || value;
}

export function mergePlantLibraryEntries(builtIns, assets) {
  const entries = new Map(
    builtIns.map(item => {
      const builtin = Array.isArray(item)
        ? { id: item[0], name: item[1] }
        : item;
      return [builtin.id, { ...builtin, type: "plant", builtin: true }];
    }),
  );

  for (const asset of assets) {
    if (!asset || asset.type !== "plant" || !asset.id) continue;
    const id = canonicalPlantId(asset.id);
    const existing = entries.get(id);
    entries.set(id, {
      ...(existing || {}),
      ...asset,
      id,
      name: existing?.builtin ? existing.name : (asset.name || id),
      type: "plant",
      builtin: Boolean(existing?.builtin),
    });
  }

  return [...entries.values()];
}
