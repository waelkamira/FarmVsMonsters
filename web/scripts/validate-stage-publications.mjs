import { readFile } from "node:fs/promises";
import { evaluateStagePublishPrerequisites } from "../game/studio/stageReleaseGate.mjs";
import { auditStudioStoredFiles } from "../game/studio/storedFileAudit.mjs";

const config = JSON.parse(await readFile(new URL("../game/data/stageEncounterConfig.json", import.meta.url), "utf8"));
const registry = JSON.parse(await readFile(new URL("../game/data/studioAssetRegistry.json", import.meta.url), "utf8"));
if (!Array.isArray(registry.assets)) throw new TypeError("Studio asset registry must contain an assets array.");

const published = Object.entries(config.stages || {})
  .filter(([, stage]) => stage?.published === true)
  .map(([stageId]) => Number(stageId))
  .sort((a, b) => a - b);
const outsideCampaign = published.filter(stageId => !Number.isInteger(stageId) || stageId < 1 || stageId > 24);
if (outsideCampaign.length) throw new Error("Published stages must be within the 1–24 campaign: " + outsideCampaign.join(", "));

const statusByPath = await auditStudioStoredFiles(registry.assets, { driver: "local", cwd: process.cwd() });
for (const stageId of published) {
  const result = evaluateStagePublishPrerequisites({
    config,
    stageId,
    publishedConfig: config,
    assets: registry.assets,
    statusByPath
  });
  if (!result.eligible) {
    const details = result.errors.map(error => error.code + ": " + error.message).join("\n");
    throw new Error("Stage " + stageId + " cannot be released to players:\n" + details);
  }
}
console.log("Validated " + published.length + " sequentially published campaign stage(s).");
