import { auditStudioAssetRegistry, applyStudioAssetFileAudit, isPlayerReleaseEligibleAsset } from "./assetReadiness.mjs";
import { buildAssetDependencyReport } from "./assetDependencies.mjs";
import { canonicalPlantId } from "./plantIdentity.mjs";
import { validateStageEncounterConfig } from "./stageEncounterConfig.mjs";

const canonicalId = value => typeof value === "string" ? value.trim().toLowerCase() : "";

function findAsset(assets, id, type) {
  const normalizedId = type === "plant" ? canonicalPlantId(id) : canonicalId(id);
  return assets.find((asset) =>
    asset?.type === type &&
    (type === "plant" ? canonicalPlantId(asset.id) : canonicalId(asset.id)) === normalizedId
  ) || null;
}

export function evaluateStageReleaseGate({ config, stageId, assets, statusByPath }) {
  const validated = validateStageEncounterConfig(config);
  const id = String(stageId);
  const stage = validated.stages[id];
  if (!stage) throw new TypeError("Stage " + id + " is not present in the stage configuration.");

  const errors = [];
  const activePlants = stage.plants.filter((plant) => plant.visible !== false && plant.enabled !== false);
  const activeMonsters = stage.monsters.filter((monster) => monster.enabled !== false);
  if (stage.plantsConfigured !== true) errors.push({ code: "STAGE_PLANTS_UNCONFIGURED", message: "Stage plants are not marked as configured." });
  if (stage.monstersConfigured !== true) errors.push({ code: "STAGE_MONSTERS_UNCONFIGURED", message: "Stage monsters are not marked as configured." });
  if (!activePlants.length) errors.push({ code: "STAGE_PLANTS_EMPTY", message: "Stage has no visible plants." });
  if (!activeMonsters.length) errors.push({ code: "STAGE_MONSTERS_EMPTY", message: "Stage has no enabled monsters." });
  if (!stage.farmerId) errors.push({ code: "STAGE_FARMER_REQUIRED", message: "Stage must have one assigned farmer." });

  const registryAssets = Array.isArray(assets) ? assets : [];
  const required = new Map();
  const missingPlants = [];
  const missingMonsters = [];
  const missingFarmers = [];
  const requireRecord = (entry, type, missing) => {
    const asset = findAsset(registryAssets, entry.id, type);
    if (!asset) {
      missing.push(entry.id);
      return;
    }
    required.set(asset.id, asset);
  };
  for (const plant of activePlants) requireRecord(plant, "plant", missingPlants);
  for (const monster of activeMonsters) requireRecord(monster, "monster", missingMonsters);
  if (stage.farmerId) requireRecord({ id: stage.farmerId }, "farmer", missingFarmers);

  if (missingPlants.length || missingMonsters.length || missingFarmers.length) {
    errors.push({
      code: "STAGE_ASSET_MISSING",
      message: "Stage roster references assets that are not present in the Studio registry.",
      missingPlants,
      missingMonsters,
      missingFarmers
    });
  }

  const queue = [...required.values()];
  const visited = new Set();
  while (queue.length) {
    const asset = queue.shift();
    if (!asset?.id || visited.has(asset.id)) continue;
    visited.add(asset.id);
    if (!isPlayerReleaseEligibleAsset(asset)) {
      errors.push({
        code: "ASSET_NOT_PUBLISHED",
        assetId: asset.id,
        message: "Required asset " + asset.id + " must be published and have no pending release request."
      });
    }
    if (Array.isArray(asset.cutoutRigProfile?.needsReview) && asset.cutoutRigProfile.needsReview.length) {
      errors.push({
        code: "ASSET_MOTION_UNREVIEWED",
        assetId: asset.id,
        message: "Required asset " + asset.id + " has unreviewed motion states."
      });
    }
    const dependencies = buildAssetDependencyReport(registryAssets, asset.id);
    for (const dependency of dependencies?.unresolved || []) {
      errors.push({
        code: "ASSET_REFERENCE_UNRESOLVED",
        assetId: asset.id,
        targetId: dependency.targetId,
        message: "Required asset " + asset.id + " has an unresolved reference to " + dependency.targetName + "."
      });
    }
    for (const dependency of dependencies?.dependencies || []) {
      if (dependency.kind === "asset" && dependency.targetId) {
        const target = registryAssets.find((candidate) => candidate?.id === dependency.targetId);
        if (target) {
          required.set(target.id, target);
          if (!visited.has(target.id)) queue.push(target);
        }
      } else if (dependency.path && statusByPath?.[dependency.path] !== "present") {
        errors.push({
          code: "ASSET_FILE_UNVERIFIED",
          assetId: asset.id,
          path: dependency.path,
          message: "Required file " + dependency.path + " is missing or could not be verified."
        });
      }
    }
  }

  const allAuditedAssets = [...registryAssets];
  const fileAudit = applyStudioAssetFileAudit(
    auditStudioAssetRegistry(allAuditedAssets),
    allAuditedAssets,
    statusByPath
  );
  for (const asset of required.values()) {
    const report = fileAudit.assets.find((entry) => entry.id === asset.id);
    if (!report || report.readiness !== "ready" || report.fileChecks.some((check) => check.status !== "present")) {
      errors.push({
        code: "ASSET_INTEGRITY_FAILED",
        assetId: asset.id,
        message: "Required asset " + asset.id + " failed registry or stored-file integrity checks."
      });
    }
  }

  return {
    eligible: errors.length === 0,
    errors: [...new Map(errors.map((error) => [JSON.stringify(error), error])).values()],
    requiredAssetIds: [...required.keys()],
    fileAudit: fileAudit.fileAudit
  };
}


export function evaluateStagePublishPrerequisites({ config, stageId, publishedConfig, assets, statusByPath }) {
  const id = Number(stageId);
  if (!Number.isInteger(id) || id < 1 || id > 24) {
    throw new TypeError("Stage ID must be an integer from 1 through 24.");
  }
  const errors = [];
  if (id > 1) {
    const previousStageId = String(id - 1);
    const alreadyPublished = publishedConfig?.stages?.[String(id)]?.published === true;
    const previousPublishedInProduction = publishedConfig?.stages?.[previousStageId]?.published === true;
    const previousPublishedInRelease = config?.stages?.[previousStageId]?.published === true;
    if (!previousPublishedInRelease || (!alreadyPublished && !previousPublishedInProduction)) {
      errors.push({
        code: "PREVIOUS_STAGE_NOT_PUBLISHED",
        previousStageId,
        message: "Stage " + id + " cannot be newly published before stage " + (id - 1) + " is already published to players and remains published in this release."
      });
    }
  }
  const gate = evaluateStageReleaseGate({ config, stageId: String(id), assets, statusByPath });
  return {
    eligible: errors.length === 0 && gate.eligible,
    errors: [...errors, ...gate.errors],
    requiredAssetIds: gate.requiredAssetIds,
    fileAudit: gate.fileAudit
  };
}
