import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  PHASE_ONE_COMBAT_CONTRACT_VERSION,
  PHASE_ONE_WAVE_SIZES,
  PHASE_ONE_ENERGY,
  PHASE_ONE_TIMING,
  PHASE_ONE_REWARDS,
  PHASE_ONE_FARMER,
  getMonsterSpawnIntervalMs
} from "../game/rules/phaseOneCombatContract.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const scene = readFileSync(resolve(root, "game/scenes/BattleScene.js"), "utf8");
const rules = readFileSync(resolve(root, "game/rules/phaseOneRules.mjs"), "utf8");
const registry = JSON.parse(readFileSync(resolve(root, "game/data/studioAssetRegistry.json"), "utf8"));
const stageConfig = JSON.parse(readFileSync(resolve(root, "game/data/stageEncounterConfig.json"), "utf8"));

test("combat contract version, wave roster, and reward policy are explicit", () => {
  assert.equal(PHASE_ONE_COMBAT_CONTRACT_VERSION, 1);
  assert.deepEqual(PHASE_ONE_WAVE_SIZES, [3, 5, 6, 7, 9]);
  assert.equal(PHASE_ONE_WAVE_SIZES.reduce((sum, size) => sum + size, 0), 30);
  assert.deepEqual(PHASE_ONE_ENERGY, { initial: 150, maximum: 300 });
  assert.equal(PHASE_ONE_REWARDS.ordinaryMonsterDefeatCoins, 8);
});

test("Stage 1 plant roster resolves exclusively to combat-ready Studio registry entries", () => {
  const plants = registry.assets.filter(asset => asset.type === "plant" && asset.status !== "archived" && asset.combat?.mode);
  const stagePlants = stageConfig.stages["1"].plants.filter(entry => entry.enabled !== false && entry.visible !== false);
  assert.ok(stagePlants.length > 0);
  for (const entry of stagePlants) {
    const plant = plants.find(asset => asset.id === entry.id);
    assert.ok(plant, entry.id + " must be a combat-ready Studio plant");
    assert.ok(plant.path && existsSync(resolve(root, "public", plant.path.replace(/^\//, ""))));
    assert.ok(Number.isFinite(plant.combat.energyCost));
    assert.ok(Number.isFinite(plant.combat.hp));
  }
  assert.equal(plants.some(plant => ["radish", "electric-mushroom"].includes(plant.id)), false);
});

test("plant combat balance is absent from campaign rules and the phase combat contract", () => {
  const contract = readFileSync(resolve(root, "game/rules/phaseOneCombatContract.mjs"), "utf8");
  assert.doesNotMatch(contract, /PHASE_ONE_PLANTS|PHASE_ONE_PLANT_EVENT_TYPES/);
  assert.doesNotMatch(rules, /MUSHROOM_CONFIG|PUMPKIN_CONFIG|PINEAPPLE_CONFIG|HAZELNUT_CONFIG|MANGO_CONFIG|SNOW_THROWER_CONFIG|CAMPAIGN_PLANT_REWARDS|STARTING_PLANT_IDS/);
  assert.doesNotMatch(scene, /MUSHROOM_CONFIG|PUMPKIN_CONFIG|PINEAPPLE_CONFIG|HAZELNUT_CONFIG|MANGO_CONFIG|SNOW_THROWER_CONFIG|ELECTRIC_MUSHROOM_CONFIG/);
});

test("Monster 01 base combat stats are authored in Studio, not a phase contract", () => {
  const monster = registry.assets.find(asset => asset.type === "monster" && asset.id === "01");
  assert.ok(monster?.monsterProfile);
  assert.equal(monster.monsterProfile.hp, 175);
  assert.equal(monster.monsterProfile.speed, 8);
  assert.equal(monster.monsterProfile.plantDamage, 16);
  assert.equal(monster.monsterProfile.attackIntervalMs, 1150);
  assert.doesNotMatch(readFileSync(resolve(root, "game/rules/phaseOneCombatContract.mjs"), "utf8"), /PHASE_ONE_MONSTERS|getMonsterCombatStats/);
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
  assert.doesNotMatch(scene, /DRAGON|dragon/i);
  assert.doesNotMatch(scene, /PHASE_ONE_REWARDS\.ordinaryMonsterDefeatCoins/);
  assert.match(scene, /Currency is intentionally not granted by client-side combat outcomes/);
  assert.match(scene, /PHASE_ONE_TIMING\.waveIntermissionMs/);
  assert.match(scene, /resolveWaveSpawnStep\(/);
  assert.doesNotMatch(scene, /const COMBAT_BALANCE\s*=/);
});
