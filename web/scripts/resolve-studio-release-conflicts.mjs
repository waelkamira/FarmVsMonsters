import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { mergeBattleGridLayouts } from "../game/studio/battleGridSync.mjs";
import {
  mergeStudioReleaseRegistry,
  mergeStudioReleaseStageConfig
} from "../game/studio/studioReleaseMerge.mjs";

const [baseSha, productionSha, studioSha] = process.argv.slice(2);
if (![baseSha, productionSha, studioSha].every((sha) => /^[a-f0-9]{40}$/i.test(sha || ""))) {
  throw new Error("Usage: node resolve-studio-release-conflicts.mjs <base-sha> <production-sha> <studio-sha>");
}

function readJsonAt(ref, file, fallback = null) {
  try {
    const content = execFileSync("git", ["show", ref + ":" + file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return JSON.parse(content);
  } catch (error) {
    if (fallback !== null && String(error.stderr || error.message || "").includes("does not exist")) return fallback;
    throw new Error("Could not read " + file + " at " + ref + ": " + String(error.stderr || error.message || error));
  }
}

function writeJson(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n", "utf8");
}

const gridPath = "web/game/data/battleGridLayouts.json";
const stagePath = "web/game/data/stageEncounterConfig.json";
const registryPath = "web/game/data/studioAssetRegistry.json";

const baseGrid = readJsonAt(baseSha, gridPath, { version: 1, stages: {} });
const productionGrid = readJsonAt(productionSha, gridPath, { version: 1, stages: {} });
const studioGrid = readJsonAt(studioSha, gridPath, { version: 1, stages: {} });
writeJson(gridPath, mergeBattleGridLayouts({ base: baseGrid, local: productionGrid, remote: studioGrid }));

const productionStages = readJsonAt(productionSha, stagePath);
const studioStages = readJsonAt(studioSha, stagePath);
writeJson(stagePath, mergeStudioReleaseStageConfig({ production: productionStages, studio: studioStages }));

const productionRegistry = readJsonAt(productionSha, registryPath);
const studioRegistry = readJsonAt(studioSha, registryPath);
writeJson(registryPath, mergeStudioReleaseRegistry({ production: productionRegistry, studio: studioRegistry }));

process.stdout.write("Resolved Studio release JSON conflicts with stage ownership, grid three-way merge, and ID/tombstone-aware registry merge.\n");
