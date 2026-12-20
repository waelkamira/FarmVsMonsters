const canonicalMonsterId = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";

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
    if (canonicalMonsterId(stage?.farmerId) === targetId) references.push({ stageId: String(stageId), kind: "farmer", enabled: true });
    for (const field of ["monsters", "plants"]) {
      for (const entry of Array.isArray(stage?.[field]) ? stage[field] : []) {
        const entryId = canonicalMonsterId(entry?.id);
        if (entryId !== targetId) continue;
        references.push({ stageId: String(stageId), kind: field === "plants" ? "plant" : "monster", wave: Number(entry.wave) || 1, enabled: entry.enabled !== false });
      }
    }
  }
  return references;
}

export function validateStageMonsterReferences(config, assets = []) {
  const available = new Set(
    (Array.isArray(assets) ? assets : [])
      .filter(asset => asset?.type === "monster" && asset?.status !== "archived" && typeof asset.id === "string")
      .map(asset => canonicalMonsterId(asset.id))
  );
  const missing = [];
  const stages = config?.stages && typeof config.stages === "object" ? config.stages : {};
  for (const [stageId, stage] of Object.entries(stages)) {
    for (const entry of Array.isArray(stage?.monsters) ? stage.monsters : []) {
      const id = canonicalMonsterId(entry?.id);
      if (id && !available.has(id)) missing.push({ stageId: String(stageId), wave: Number(entry.wave) || 1, id, enabled: entry.enabled !== false });
    }
  }
  return missing;
}
