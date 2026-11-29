import { canonicalPlantId } from "./plantIdentity.mjs";

/**
 * Stage rosters may reference only plant entities represented in the Studio
 * registry. Built-in gameplay IDs are not implicitly considered available.
 */
export function validateStagePlantReferences(config, assets = []) {
  const available = new Set(
    (Array.isArray(assets) ? assets : [])
      .filter(asset => asset?.type === "plant" && asset?.status !== "archived" && asset?.tombstoned !== true && typeof asset.id === "string")
      .map(asset => canonicalPlantId(asset.id)),
  );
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
