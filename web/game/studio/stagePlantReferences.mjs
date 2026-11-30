import { canonicalPlantId } from "./plantIdentity.mjs";

export function validateStagePlantReferences(config, assets = []) {
  const available = new Set(
    (Array.isArray(assets) ? assets : [])
      .filter(asset => asset?.type === "plant" && asset?.status !== "archived" && typeof asset.id === "string")
      .map(asset => canonicalPlantId(asset.id))
  );
  const missing = [];
  const stages = config?.stages && typeof config.stages === "object" ? config.stages : {};
  for (const [stageId, stage] of Object.entries(stages)) {
    for (const entry of Array.isArray(stage?.plants) ? stage.plants : []) {
      const id = canonicalPlantId(entry?.id);
      if (id && !available.has(id)) {
        missing.push({ stageId: String(stageId), id, enabled: entry.enabled !== false });
      }
    }
  }
  return missing;
}
