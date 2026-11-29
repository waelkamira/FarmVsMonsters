import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { canonicalPlantId } from "../game/studio/plantIdentity.mjs";
import {
  PHASE_ONE_COMBAT_CONTRACT_VERSION,
  PHASE_ONE_WAVE_SIZES,
  PHASE_ONE_ENERGY,
  PHASE_ONE_TIMING,
  PHASE_ONE_REWARDS,
  PHASE_ONE_MONSTERS,
  getMonsterSpawnIntervalMs,
  getMonsterCombatStats,
  getMonsterIncomingDamageMultiplier
} from "../game/rules/phaseOneCombatContract.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const rules = readFileSync(resolve(here, "../game/rules/phaseOneRules.mjs"), "utf8");
const stageConfig = JSON.parse(readFileSync(resolve(here, "../game/data/stageEncounterConfig.json"), "utf8"));
const registry = JSON.parse(readFileSync(resolve(here, "../game/data/studioAssetRegistry.json"), "utf8"));

test("combat contract version, wave roster, and reward policy are explicit", () => {
  assert.equal(PHASE_ONE_COMBAT_CONTRACT_VERSION, 1);
  assert.deepEqual(PHASE_ONE_WAVE_SIZES, [3, 5, 6, 7, 9]);
  assert.equal(PHASE_ONE_WAVE_SIZES.reduce((sum, size) => sum + size, 0), 30);
  assert.deepEqual(PHASE_ONE_ENERGY, { initial: 150, maximum: 300 });
  assert.equal(PHASE_ONE_REWARDS.ordinaryMonsterDefeatCoins, 8);
});

test("every active Stage 1 plant resolves to a Studio entity with an editable combat profile", () => {
  const plants = registry.assets.filter(asset => asset.type === "plant" && asset.status !== "archived" && asset.tombstoned !== true);
  const byId = new Map(plants.map(asset => [canonicalPlantId(asset.id), asset]));
  const entries = stageConfig.stages["1"].plants || [];
  assert.ok(entries.length > 0);
  for (const entry of entries) {
    const plant = byId.get(canonicalPlantId(entry.id));
    assert.ok(plant, entry.id + " must be present in Studio registry");
    assert.ok(plant.combat?.mode, entry.id + " must have a Studio combat mode");
    assert.ok(Number.isFinite(plant.combat.energyCost), entry.id + " must have a Studio energy cost");
    assert.ok(Number.isFinite(plant.combat.hp), entry.id + " must have Studio health");
  }
  assert.equal(byId.has("radish"), false);
  assert.equal(byId.has("electric-mushroom"), false);
});

test("Studio projectile profiles reference separately registered managed projectile assets", () => {
  const byId = new Map(registry.assets.map(asset => [asset.id, asset]));
  for (const plant of registry.assets.filter(asset => asset.type === "plant" && asset.combat?.mode === "projectile")) {
    const projectile = plant.combat.projectile;
    assert.ok(projectile?.managed === true, plant.id + " projectile must be Studio-managed");
    const asset = byId.get(projectile.id);
    assert.ok(asset, plant.id + " projectile asset must exist in registry");
    assert.equal(asset.type, "plantProjectile");
    assert.equal(asset.path, projectile.path);
  }
  assert.ok(registry.assets.some(asset => asset.type === "plantProjectile"));
});

test("Phaser consumes Studio profiles for planting, energy, blockers and projectiles", () => {
  assert.match(scene, /const plantOptions = \(this\.studioPlants \|\| \[\]\)/);
  assert.match(scene, /this\.studioPlantsByType\?\.\[canonicalPlantId\(type\)\]/);
  assert.match(scene, /studioProfile\?\.mode === "energy"/);
  assert.match(scene, /studioProfile\?\.mode === "blocker"/);
  assert.match(scene, /profile\.freezeProjectile === true/);
  assert.match(scene, /this\.stagePlantRosterConfigured/);
  assert.doesNotMatch(scene, /MUSHROOM_CONFIG|PUMPKIN_CONFIG|PINEAPPLE_CONFIG|HAZELNUT_CONFIG|MANGO_CONFIG|SNOW_THROWER_CONFIG|ELECTRIC_MUSHROOM_CONFIG|loadUnlockedPlantIds|PLAYTEST_ALL_PLANTS/);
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

test("legacy plant definition and unlock modules are no longer runtime sources", () => {
  assert.doesNotMatch(rules, /PHASE_ONE_PLANTS|STARTING_PLANT_IDS|CAMPAIGN_PLANT_REWARDS|loadUnlockedPlantIds|unlockPlantReward/);
  assert.doesNotMatch(scene, /SEED_PACKET_IDS|REQUIRED_STARTER_SEEDS|PLANT_PACKETS|STARTER_LOADOUT/);
});
