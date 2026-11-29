import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { STAGE_ONE_PLANTS } from "../game/data/stageOnePlants.mjs";
import {
  PHASE_ONE_COMBAT_CONTRACT_VERSION,
  PHASE_ONE_WAVE_SIZES,
  PHASE_ONE_ENERGY,
  PHASE_ONE_TIMING,
  PHASE_ONE_REWARDS,
  PHASE_ONE_PLANTS,
  PHASE_ONE_FARMER,
  PHASE_ONE_MONSTERS,
  getMonsterSpawnIntervalMs,
  getMonsterCombatStats,
  getMonsterIncomingDamageMultiplier
} from "../game/rules/phaseOneCombatContract.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const rules = readFileSync(resolve(here, "../game/rules/phaseOneRules.mjs"), "utf8");

test("combat contract version, wave roster, and reward policy are explicit", () => {
  assert.equal(PHASE_ONE_COMBAT_CONTRACT_VERSION, 1);
  assert.deepEqual(PHASE_ONE_WAVE_SIZES, [3, 5, 6, 7, 9]);
  assert.equal(PHASE_ONE_WAVE_SIZES.reduce((sum, size) => sum + size, 0), 30);
  assert.deepEqual(PHASE_ONE_ENERGY, { initial: 150, maximum: 300 });
  assert.equal(PHASE_ONE_REWARDS.ordinaryMonsterDefeatCoins, 8);
});

test("active Stage 1 plant encyclopedia matches combat costs and available artwork", () => {
  const contractKeyByPlantId = {
    "energy-mushroom": "energyMushroom",
    "pumpkin-guard": "pumpkin",
    pineapple: "pineapple",
    hazelnut: "hazelnut",
    mango: "mango",
    "snow-thrower": "snowThrower",
  };
  const activePlants = STAGE_ONE_PLANTS.filter((plant) => plant.implemented);
  assert.deepEqual(
    activePlants.map((plant) => plant.id).sort(),
    Object.keys(contractKeyByPlantId).sort()
  );
  for (const plant of activePlants) {
    const contractPlant = PHASE_ONE_PLANTS[contractKeyByPlantId[plant.id]];
    assert.equal(plant.energyCost, contractPlant.plantingEnergyCost, plant.id + " encyclopedia cost must match the combat contract");
    if (plant.artworkStatus === "intentionally-removed") {
      assert.equal(plant.assetPath, null, plant.id + " must not reference deleted artwork");
    } else {
      assert.ok(plant.assetPath, plant.id + " must declare its runtime artwork");
      assert.ok(existsSync(resolve(here, "../public", plant.assetPath.slice(1))), plant.id + " art file must exist");
    }
  }
});

test("pumpkin remains the lane blocker and mushroom remains the resource producer", () => {
  assert.equal(PHASE_ONE_PLANTS.pumpkin.blocksMonsters, true);
  assert.equal(PHASE_ONE_PLANTS.pineapple.plantingEnergyCost, 70);
  assert.equal(PHASE_ONE_PLANTS.pineapple.projectileDamage, 42);
  assert.equal(Object.hasOwn(PHASE_ONE_PLANTS, "radish"), false);
  assert.equal(Object.hasOwn(PHASE_ONE_PLANTS, "electric-mushroom"), false);
  assert.equal(PHASE_ONE_PLANTS.energyMushroom.plantingEnergyCost, 50);
  assert.equal(PHASE_ONE_PLANTS.energyMushroom.hp, 85);
  assert.equal(PHASE_ONE_PLANTS.energyMushroom.energyPerPickup, 15);
  assert.equal(PHASE_ONE_PLANTS.energyMushroom.productionIntervalMs, 12000);
  assert.equal(PHASE_ONE_PLANTS.energyMushroom.pickupTtlMs, 12000);

});

test("Monster 01 stats are the only approved ordinary enemy values", () => {
  const monster = getMonsterCombatStats("monster-01", 1);
  assert.equal(monster.hp, 175);
  assert.equal(monster.speed, 8);
  assert.equal(monster.plantDamage, 16);
  assert.equal(monster.attackIntervalMs, 1150);
  assert.deepEqual(Object.keys(PHASE_ONE_MONSTERS), ["monster-01"]);
  assert.equal(getMonsterIncomingDamageMultiplier(), 1);
});

test("wave pacing is shared and rejects invalid wave numbers", () => {
  assert.equal(PHASE_ONE_TIMING.firstMonsterSpawnDelayMs, 1800);
  assert.equal(PHASE_ONE_TIMING.nextWaveSpawnDelayMs, 1600);
  assert.equal(PHASE_ONE_TIMING.waveIntermissionMs, 5000);
  assert.equal(getMonsterSpawnIntervalMs(1), 5080);
  assert.equal(getMonsterSpawnIntervalMs(5), 4600);
  assert.throws(() => getMonsterSpawnIntervalMs(0), /INVALID_WAVE_NUMBER/);
  assert.throws(() => getMonsterSpawnIntervalMs(6), /INVALID_WAVE_NUMBER/);
});

test("Phaser uses the shared contract and has no duplicate monster balance table", () => {
  assert.match(scene, /getMonsterCombatStats\(archetype, this\.wave\)/);
  assert.doesNotMatch(scene, /PHASE_ONE_REWARDS\.ordinaryMonsterDefeatCoins/);
  assert.match(scene, /Currency is intentionally not granted by client-side combat outcomes/);
  assert.match(scene, /PHASE_ONE_TIMING\.waveIntermissionMs/);
  assert.match(scene, /resolveWaveSpawnStep\(/);
  assert.doesNotMatch(scene, /const COMBAT_BALANCE\s*=/);
  assert.match(rules, /PHASE_ONE_REWARDS\.ordinaryMonsterDefeatCoins/);
  assert.match(rules, /PHASE_ONE_WAVE_SIZES/);
});
