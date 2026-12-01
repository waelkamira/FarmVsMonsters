import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { STAGE_ONE_PLANTS } from "../game/data/stageOnePlants.mjs";
import {
  PHASE_ONE_COMBAT_CONTRACT_VERSION,
  PHASE_ONE_ENERGY,
  PHASE_ONE_TIMING,
  PHASE_ONE_REWARDS,
  PHASE_ONE_MONSTERS,
  getMonsterCombatStats,
  getMonsterIncomingDamageMultiplier
} from "../game/rules/phaseOneCombatContract.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const rules = readFileSync(resolve(here, "../game/rules/phaseOneRules.mjs"), "utf8");
const contract = readFileSync(resolve(here, "../game/rules/phaseOneCombatContract.mjs"), "utf8");

test("combat contract version, generic timing and reward policy are explicit", () => {
  assert.equal(PHASE_ONE_COMBAT_CONTRACT_VERSION, 2);
  assert.deepEqual(PHASE_ONE_ENERGY, { initial: 150, maximum: 300 });
  assert.equal(PHASE_ONE_TIMING.waveIntermissionMs, 5000);
  assert.equal(PHASE_ONE_TIMING.energyPickupTtlMs, 12000);
  assert.equal(PHASE_ONE_REWARDS.ordinaryMonsterDefeatCoins, 8);
  assert.doesNotMatch(contract, /PHASE_ONE_WAVE_SIZES|firstMonsterSpawnDelayMs|nextWaveSpawnDelayMs|monsterSpawnInterval/);
});

test("Stage 1 has no built-in plant encyclopedia entries", () => {
  assert.deepEqual(STAGE_ONE_PLANTS, []);
});

test("combat contract contains no hardcoded plant roster or plant balance defaults", () => {
  assert.doesNotMatch(contract, /PHASE_ONE_PLANTS|PHASE_ONE_PLANT_EVENT_TYPES|energyMushroom|snowThrower/);
  assert.doesNotMatch(rules, /MUSHROOM_CONFIG|PUMPKIN_CONFIG|PINEAPPLE_CONFIG|HAZELNUT_CONFIG|MANGO_CONFIG|SNOW_THROWER_CONFIG/);
});

test("Studio monsters support implemented combat archetypes", () => {
  const monster = getMonsterCombatStats("standard", 1);
  assert.equal(monster.hp, 175);
  assert.equal(monster.speed, 8);
  assert.equal(monster.plantDamage, 16);
  assert.equal(monster.attackIntervalMs, 1150);
  assert.deepEqual(Object.keys(PHASE_ONE_MONSTERS), ["standard", "tank", "fast", "ranged", "armored", "boss"]);
  assert.equal(getMonsterIncomingDamageMultiplier(), 1);
});

test("monster spawn timing is configured per Studio group, with only a shared intermission", () => {
  assert.equal(PHASE_ONE_TIMING.waveIntermissionMs, 5000);
  assert.doesNotMatch(contract, /firstMonsterSpawnDelayMs|nextWaveSpawnDelayMs|minimumMonsterSpawnIntervalMs|getMonsterSpawnIntervalMs/);
});

test("Phaser uses the shared contract and has no duplicate monster balance table", () => {
  assert.match(scene, /getMonsterCombatStats\(archetype, this\.wave\)/);
  assert.doesNotMatch(scene, /DRAGON|dragon/i);
  assert.doesNotMatch(scene, /PHASE_ONE_REWARDS\.ordinaryMonsterDefeatCoins/);
  assert.match(scene, /Currency is intentionally not granted by client-side combat outcomes/);
  assert.match(scene, /PHASE_ONE_TIMING\.waveIntermissionMs/);
  assert.match(scene, /resolveStageMonsterGroupSpawnStep\(/);
  assert.doesNotMatch(scene, /resolveWaveSpawnStep|PHASE_ONE_WAVE_SIZES|spawnTimer/);
  assert.doesNotMatch(scene, /const COMBAT_BALANCE\s*=/);
  assert.match(rules, /PHASE_ONE_REWARDS\.ordinaryMonsterDefeatCoins/);
  assert.doesNotMatch(rules, /PHASE_ONE_WAVE_SIZES|PHASE_ONE_TOTAL_MONSTERS|ordinaryMonsterCountForStage/);
});
