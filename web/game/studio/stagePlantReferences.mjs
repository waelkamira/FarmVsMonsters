const BUILTIN_PLANT_IDS = new Set([
  "radish", "mushroom", "pumpkin", "pineapple", "hazelnut", "mango",
  "snow-thrower", "electric-mushroom"
]);

const PLANT_ALIASES = Object.freeze({
  "radish-level-1": "radish",
  "energy-mushroom": "mushroom",
  "pumpkin-level-1": "pumpkin",
  "pineapple-level-1": "pineapple",
  "hazelnut-level-1": "hazelnut",
  "mango-level-1": "mango",
  "snow-thrower-level-1": "snow-thrower",
  "electric-mushroom-level-1": "electric-mushroom"
});

const canonicalPlantId = (value) => {
  const id = typeof value === "string" ? value.trim().toLowerCase() : "";
  return PLANT_ALIASES[id] || id;
};

export function validateStagePlantReferences(config, assets = []) {
  const available = new Set(BUILTIN_PLANT_IDS);
  for (const asset of Array.isArray(assets) ? assets : []) {
    if (asset?.type === "plant" && asset?.status !== "archived" && typeof asset.id === "string") {
      available.add(canonicalPlantId(asset.id));
    }
  }
  const missing = [];
  const stages = config?.stages && typeof config.stages === "object" ? config.stages : {};
  for (const [stageId, stage] of Object.entries(stages)) {
    for (const entry of Array.isArray(stage?.plants) ? stage.plants : []) {
      const id = String(entry?.id || "").trim().toLowerCase();
      if (id && !available.has(canonicalPlantId(id))) {
        missing.push({ stageId: String(stageId), id, enabled: entry.enabled !== false });
      }
    }
  }
  return missing;
}
