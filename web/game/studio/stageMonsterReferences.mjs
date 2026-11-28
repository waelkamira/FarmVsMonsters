const BUILTIN_MONSTER_IDS = new Set(["01", "monster-01"]);
const canonicalMonsterId = (value) => {
  const id = typeof value === "string" ? value.trim().toLowerCase() : "";
  return id === "monster-01" ? "01" : id;
};

export function getStageMonsterReferences(config, monsterId) {
  const targetId = canonicalMonsterId(monsterId);
  if (!targetId) return [];
  const stages = config?.stages && typeof config.stages === "object" ? config.stages : {};
  const references = [];
  for (const [stageId, stage] of Object.entries(stages)) {
    const monsters = Array.isArray(stage?.monsters) ? stage.monsters : [];
    for (const entry of monsters) {
      if (canonicalMonsterId(entry?.id) !== targetId) continue;
      references.push({
        stageId: String(stageId),
        wave: Number(entry.wave) || 1,
        key: String(entry.key || ""),
        enabled: entry.enabled !== false
      });
    }
  }
  return references;
}

export function getStageAssetReferences(config, assetId) {
  const targetId = canonicalMonsterId(assetId);
  if (!targetId) return [];
  const references = [];
  const stages = config?.stages && typeof config.stages === "object" ? config.stages : {};
  for (const [stageId, stage] of Object.entries(stages)) {
    for (const field of ["monsters", "plants"]) {
      for (const entry of Array.isArray(stage?.[field]) ? stage[field] : []) {
        const entryId = field === "monsters" ? canonicalMonsterId(entry?.id) : String(entry?.id || "").trim().toLowerCase();
        if (entryId !== targetId) continue;
        references.push({ stageId: String(stageId), kind: field === "plants" ? "plant" : "monster", wave: Number(entry.wave) || 1, enabled: entry.enabled !== false });
      }
    }
  }
  return references;
}

export function validateStageMonsterReferences(config, assets = []) {
  const available = new Set([...BUILTIN_MONSTER_IDS].map(canonicalMonsterId));
  for (const asset of Array.isArray(assets) ? assets : []) {
    if (asset?.type === "monster" && asset?.status !== "archived" && typeof asset.id === "string") {
      available.add(canonicalMonsterId(asset.id));
    }
  }
  const missing = [];
  const stages = config?.stages && typeof config.stages === "object" ? config.stages : {};
  for (const [stageId, stage] of Object.entries(stages)) {
    for (const entry of Array.isArray(stage?.monsters) ? stage.monsters : []) {
      const id = String(entry?.id || "").trim().toLowerCase();
      if (id && !available.has(canonicalMonsterId(id))) missing.push({ stageId: String(stageId), wave: Number(entry.wave) || 1, id, enabled: entry.enabled !== false });
    }
  }
  return missing;
}
