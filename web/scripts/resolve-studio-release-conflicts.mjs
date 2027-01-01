import { writeFileSync } from "node:fs";
import { mergeBattleGridLayouts } from "../game/studio/battleGridSync.mjs";
import {
  mergeStudioReleaseRegistry,
  mergeStudioReleaseStageConfig
} from "../game/studio/studioReleaseMerge.mjs";
import { readGitJsonAt } from "../game/studio/gitJsonAt.mjs";

const [baseSha, productionSha, studioSha] = process.argv.slice(2);
if (![baseSha, productionSha, studioSha].every((sha) => /^[a-f0-9]{40}$/i.test(sha || ""))) {
  throw new Error("Usage: node resolve-studio-release-conflicts.mjs <base-sha> <production-sha> <studio-sha>");
}

function writeJson(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + "\\n", "utf8");
}

const gridPath = "web/game/data/battleGridLayouts.json";
const stagePath = "web/game/data/stageEncounterConfig.json";
const registryPath = "web/game/data/studioAssetRegistry.json";

const baseGrid = readGitJsonAt(baseSha, gridPath, { version: 1, stages: {} });
const productionGrid = readGitJsonAt(productionSha, gridPath, { version: 1, stages: {} });
const studioGrid = readGitJsonAt(studioSha, gridPath, { version: 1, stages: {} });
writeJson(gridPath, mergeBattleGridLayouts({ base: baseGrid, local: productionGrid, remote: studioGrid }));

const productionStages = readGitJsonAt(productionSha, stagePath);
const studioStages = readGitJsonAt(studioSha, stagePath);
writeJson(stagePath, mergeStudioReleaseStageConfig({ production: productionStages, studio: studioStages }));

const productionRegistry = readGitJsonAt(productionSha, registryPath);
const studioRegistry = readGitJsonAt(studioSha, registryPath);
writeJson(registryPath, mergeStudioReleaseRegistry({ production: productionRegistry, studio: studioRegistry }));

process.stdout.write("Resolved Studio release JSON conflicts with stage ownership, grid three-way merge, and ID/tombstone-aware registry merge.\\n");
