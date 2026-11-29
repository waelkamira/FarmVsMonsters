import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rules = readFileSync(new URL("../game/rules/phaseOneRules.mjs", import.meta.url), "utf8");
const gamePage = readFileSync(new URL("../app/game/page.js", import.meta.url), "utf8");
const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const playerAccount = readFileSync(new URL("../game/services/playerAccount.mjs", import.meta.url), "utf8");

test("campaign progression no longer defines starter plants or plant rewards", () => {
  assert.doesNotMatch(rules, /STARTING_PLANT_IDS|CAMPAIGN_PLANT_REWARDS|loadUnlockedPlantIds|unlockPlantReward/);
  assert.doesNotMatch(gamePage, /loadUnlockedPlantIds|radish|mushroom/);
  assert.doesNotMatch(battleScene, /loadUnlockedPlantIds|campaignUnlocked|PLAYTEST_ALL_PLANTS/);
  assert.doesNotMatch(playerAccount, /unlockedPlantIds|loadUnlockedPlantIds/);
});

test("game seed selection derives available plants from the published Studio catalog", () => {
  assert.match(gamePage, /studio-plant-catalog\.json/);
  assert.match(gamePage, /availablePackets/);
  assert.match(gamePage, /selectionUnlocked/);
  assert.match(gamePage, /activeSelected\.length < 1/);
  assert.doesNotMatch(gamePage, /PLANT_PACKETS|STARTER|starter packets/);
});

test("Phaser seed bank is populated from the Studio plant registry and stage roster", () => {
  assert.match(battleScene, /const plantOptions = \(this\.studioPlants \|\| \[\]\)/);
  assert.match(battleScene, /const stageAllowedTypes = this\.stagePlantRosterConfigured/);
  assert.doesNotMatch(battleScene, /MUSHROOM_CONFIG|PUMPKIN_CONFIG|PINEAPPLE_CONFIG|ALL_PLAYTEST_PLANT_IDS/);
});
