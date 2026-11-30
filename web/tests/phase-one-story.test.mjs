import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const assets = JSON.parse(readFileSync(resolve(here, "../game/data/phase-one-story-assets.json"), "utf8"));
const manifest = JSON.parse(readFileSync(resolve(here, "../public/assets/asset-manifest.json"), "utf8"));
const worlds = readFileSync(resolve(here, "../game/data/campaignWorlds.mjs"), "utf8");

test("Stage 1 victory is driven by Studio-configured waves without a boss encounter", () => {
  assert.match(scene, /if \(isPhaseOneVictory\(this\.wave, this\.totalWaves, this\.spawnedThisWave, this\.waveSize, this\.monsters\.length\)\) \{\s*this\.endGame\(true\)/);
  assert.match(scene, /this\.stageMonsterRosterConfigured = true;/);
  assert.match(scene, /this\.stagePlantRosterConfigured = true;/);
  assert.doesNotMatch(scene, /PHASE_ONE_WAVE_SIZES|PHASE_ONE_TOTAL_MONSTERS|dragon|princessActor|beginPrincessRescue|PHASE_ONE_DRAGON/i);
});

test("retired dragon and rescue art are absent from the story asset contract", () => {
  assert.equal(assets.version, 1);
  assert.equal(assets.runtimeEnabled, false);
  assert.equal(assets.assets.some((asset) => /dragon|princess|sling|rescue|carry/i.test(asset.key + " " + asset.path + " " + asset.purpose)), false);
  assert.equal(manifest.assets.some((asset) => /dragon|hyena/i.test(asset.key + " " + asset.url)), false);
});

test("retired plant and monster source folders and unused plant card are removed", () => {
  assert.equal(existsSync(resolve(here, "../../شخصيات/النباتات")), false);
  assert.equal(existsSync(resolve(here, "../../شخصيات/الوحوش")), false);
  assert.equal(manifest.assets.some((asset) => asset.key === "items-ui-ui-mushroom-card"), false);
  assert.equal(existsSync(resolve(here, "../../Documentation/FARM_ECONOMY_AND_STORAGE_SETUP.md")), false);
  assert.doesNotMatch(worlds, /dragon|🐉/i);
});

test("client victory remains a playtest result and never persists campaign rewards", () => {
  assert.doesNotMatch(scene, /unlockNextStage\(window\.localStorage/);
  assert.doesNotMatch(scene, /unlockPlantReward\(window\.localStorage/);
  assert.match(scene, /A local victory is a playtest result/);
  assert.match(scene, /LOCAL PLAYTEST · PROGRESS AND REWARDS NOT SAVED/);
  assert.doesNotMatch(scene, /syncProgressAfterVictory\(\)/);
});
