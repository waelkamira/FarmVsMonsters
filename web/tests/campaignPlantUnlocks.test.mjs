import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CAMPAIGN_PROGRESS_KEY,
  unlockNextStage,
  loadUnlockedStage
} from "../game/rules/phaseOneRules.mjs";

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}

test("plant ownership and unlocks are no longer maintained by campaign progression", () => {
  const rules = readFileSync(new URL("../game/rules/phaseOneRules.mjs", import.meta.url), "utf8");
  const account = readFileSync(new URL("../game/services/playerAccount.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(rules, /STARTING_PLANT_IDS|CAMPAIGN_PLANT_REWARDS|loadUnlockedPlantIds|unlockPlantReward|purchasePlant/);
  assert.doesNotMatch(account, /unlockedPlantIds|loadUnlockedPlantIds/);
});

test("browser-side victories cannot unlock stages or plant rewards", () => {
  const storage = createStorage();
  assert.equal(unlockNextStage(storage, 1), false);
  assert.equal(loadUnlockedStage(storage), 1);
  assert.equal(storage.getItem(CAMPAIGN_PROGRESS_KEY), null);
});

test("legacy browser saves cannot create Studio plants or alter the Studio registry", () => {
  const storage = createStorage({
    [CAMPAIGN_PROGRESS_KEY]: JSON.stringify({
      version: 1,
      unlockedStage: 10,
      completedStages: [1,2,3,4,5,6,7,8,9],
      unlockedPlantIds: ["pumpkin", "pineapple", "hazelnut", "mango"]
    })
  });
  assert.equal(loadUnlockedStage(storage), 1);
  assert.equal(unlockNextStage(storage, 10), false);
  const registry = JSON.parse(readFileSync(new URL("../game/data/studioAssetRegistry.json", import.meta.url), "utf8"));
  assert.equal(registry.assets.some(asset => asset.id === "radish" || asset.id === "electric-mushroom"), false);
});
