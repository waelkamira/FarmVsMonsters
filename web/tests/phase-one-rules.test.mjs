import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { selectLaneBlocker } from "../game/rules/combatSimulation.mjs";
import { PHASE_ONE_MONSTERS, PHASE_ONE_REWARDS, getMonsterIncomingDamageMultiplier } from "../game/rules/phaseOneCombatContract.mjs";
import { canonicalPlantId } from "../game/studio/plantIdentity.mjs";
import {
  PHASE_ONE_WAVE_SIZES,
  PHASE_ONE_TOTAL_MONSTERS,
  ordinaryMonsterCountForStage,
  INITIAL_ENERGY,
  MAX_ENERGY,
  MONSTER_KILL_COIN_REWARD,
  PROGRESSION_STORAGE_KEY,
  normalizeCoins,
  loadSavedCoins,
  saveCoins,
  collectEnergy,
  isWaveComplete,
  isPhaseOneVictory,
  monsterArchetypeFor,
  CAMPAIGN_PROGRESS_KEY,
  CAMPAIGN_STAGE_COUNT,
  loadUnlockedStage,
  unlockNextStage,
  loadDiscoveredMonsterIds,
  recordMonsterDiscovery
} from "../game/rules/phaseOneRules.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const soundAssets = JSON.parse(readFileSync(resolve(here, "../game/data/sound-assets.json"), "utf8"));
const registry = JSON.parse(readFileSync(resolve(here, "../game/data/studioAssetRegistry.json"), "utf8"));
const stageConfig = JSON.parse(readFileSync(resolve(here, "../game/data/stageEncounterConfig.json"), "utf8"));
const studioPage = readFileSync(resolve(here, "../app/studio/page.js"), "utf8");

test("CC0 Kenney sound assets are bundled locally and mapped to gameplay events", () => {
  assert.equal(soundAssets.license, "CC0-1.0");
  assert.equal(soundAssets.creator, "Kenney");
  assert.ok(soundAssets.assets.length >= 10);
  for (const asset of soundAssets.assets) {
    assert.ok(asset.key.startsWith("sfx-"));
    assert.ok(asset.path.startsWith("/assets/audio/sfx/"));
    assert.ok(existsSync(resolve(here, "../public", asset.path.slice(1))), "missing sound file: " + asset.path);
  }
  assert.match(scene, /for \(const asset of soundAssets\.assets\) \{\s*this\.load\.audio\(asset\.key, asset\.path\);/);
  assert.match(scene, /playFarmerFootsteps\(dt\)/);
  assert.match(scene, /playMonsterJumpSound\(\)/);
  assert.match(scene, /playMonsterBiteSound\(\)/);
  assert.match(scene, /playMonsterHitSound\(\)/);
  assert.match(scene, /playMonsterDefeatSound\(\)/);
});

test("five Phase 1 waves and campaign stage counts remain explicit", () => {
  assert.deepEqual(PHASE_ONE_WAVE_SIZES, [3, 5, 6, 7, 9]);
  assert.equal(PHASE_ONE_TOTAL_MONSTERS, 30);
  assert.deepEqual(Array.from({ length: 10 }, (_, i) => ordinaryMonsterCountForStage(i + 1)), [30,31,32,33,34,35,36,37,38,39]);
  assert.equal(ordinaryMonsterCountForStage(0), 0);
  assert.equal(ordinaryMonsterCountForStage(11), 0);
  assert.equal(CAMPAIGN_STAGE_COUNT, 10);
});

test("plant combat values, modes, and projectile dependencies come only from Studio", () => {
  const plants = registry.assets.filter(asset => asset.type === "plant" && asset.status !== "archived" && asset.tombstoned !== true);
  const byId = new Map(plants.map(asset => [canonicalPlantId(asset.id), asset]));
  for (const entry of stageConfig.stages["1"].plants || []) {
    const plant = byId.get(canonicalPlantId(entry.id));
    assert.ok(plant?.combat?.mode, entry.id + " must have a Studio combat profile");
    assert.ok(Number.isFinite(plant.combat.energyCost));
    assert.ok(Number.isFinite(plant.combat.hp));
  }
  const mushroom = byId.get("mushroom").combat;
  assert.equal(mushroom.mode, "energy");
  assert.equal(mushroom.energyCost, 50);
  assert.equal(mushroom.hp, 85);
  assert.equal(mushroom.energyAmount, 15);
  assert.equal(mushroom.energyIntervalMs, 12000);
  assert.equal(mushroom.energyPickupTtlMs, 12000);
  const pumpkin = byId.get("pumpkin").combat;
  assert.equal(pumpkin.mode, "blocker");
  assert.equal(pumpkin.energyCost, 75);
  assert.equal(pumpkin.hp, 520);
  for (const plant of plants.filter(asset => asset.combat?.mode === "projectile")) {
    assert.equal(plant.combat.projectile?.managed, true, plant.id);
    const projectile = registry.assets.find(asset => asset.id === plant.combat.projectile.id);
    assert.equal(projectile?.type, "plantProjectile");
    assert.equal(projectile?.path, plant.combat.projectile.path);
  }
  assert.equal(byId.has("radish"), false);
  assert.equal(byId.has("electric-mushroom"), false);
  assert.match(studioPage, /energyPickupTtlMs/);
  assert.match(studioPage, /freezeProjectile/);
  assert.match(studioPage, /freezeDurationMs/);
});

test("Phaser consumes Studio plant profiles and no longer defines its own plant catalog", () => {
  assert.match(scene, /const plantOptions = \(this\.studioPlants \|\| \[\]\)/);
  assert.match(scene, /this\.studioPlantsByType\?\.\[canonicalPlantId\(type\)\]/);
  assert.match(scene, /studioProfile\?\.mode === "energy"/);
  assert.match(scene, /studioProfile\?\.mode === "blocker"/);
  assert.match(scene, /profile\.freezeProjectile === true/);
  assert.match(scene, /this\.stagePlantRosterConfigured/);
  assert.doesNotMatch(scene, /MUSHROOM_CONFIG|PUMPKIN_CONFIG|PINEAPPLE_CONFIG|HAZELNUT_CONFIG|MANGO_CONFIG|SNOW_THROWER_CONFIG|ELECTRIC_MUSHROOM_CONFIG|loadUnlockedPlantIds|PLAYTEST_ALL_PLANTS/);
});

test("initial energy and Monster 01 balance remain in the shared game rules", () => {
  assert.equal(INITIAL_ENERGY, 150);
  assert.equal(MAX_ENERGY, 300);
  assert.equal(MONSTER_KILL_COIN_REWARD, 8);
  assert.equal(PHASE_ONE_REWARDS.ordinaryMonsterDefeatCoins, 8);
  assert.equal(getMonsterIncomingDamageMultiplier(), 1);
  assert.equal(monsterArchetypeFor("monster-01"), "monster-01");
  assert.deepEqual(Object.keys(PHASE_ONE_MONSTERS), ["monster-01"]);
});

test("energy collection never exceeds 300 and never grants negative energy", () => {
  assert.deepEqual(collectEnergy(100, 15), { energy: 115, collected: 15 });
  assert.deepEqual(collectEnergy(299, 15), { energy: 300, collected: 1 });
  assert.deepEqual(collectEnergy(300, 15), { energy: 300, collected: 0 });
  assert.deepEqual(collectEnergy(120, -20), { energy: 120, collected: 0 });
});

test("client-controlled storage cannot create or restore authoritative currency or unlock stages", () => {
  const values = new Map([[PROGRESSION_STORAGE_KEY, JSON.stringify({ version: 1, coins: 999999 })]]);
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); }
  };
  assert.equal(loadSavedCoins(storage), 0);
  assert.equal(saveCoins(storage, 24), false);
  assert.equal(normalizeCoins(-1), 0);
  assert.equal(normalizeCoins(1.5), 0);
  assert.equal(loadUnlockedStage(storage), 1);
  assert.equal(unlockNextStage(storage, 1), false);
});

test("Studio monster IDs are not restricted by a hardcoded campaign allowlist", () => {
  const values = new Map();
  const storage = { getItem(key) { return values.get(key) || null; }, setItem(key, value) { values.set(key, value); } };
  assert.equal(recordMonsterDiscovery(storage, "monster-02"), true);
  assert.deepEqual(loadDiscoveredMonsterIds(storage), ["monster-02"]);
  assert.equal(values.has(CAMPAIGN_PROGRESS_KEY), true);
});

test("only plants explicitly marked as blockers by Studio stop monsters", () => {
  const blocker = { type: "pumpkin", row: 1, alive: true, blocksMonsters: true };
  const ordinary = { type: "hazelnut", row: 1, alive: true, blocksMonsters: false };
  assert.equal(selectLaneBlocker({
    plants: [{ plant: ordinary, localX: -0.5 }, { plant: blocker, localX: -0.25 }],
    row: 1, monsterLocalX: 0
  }), blocker);
  assert.equal(selectLaneBlocker({ plants: [{ plant: ordinary, localX: -0.5 }], row: 1, monsterLocalX: 0 }), null);
});

test("wave completion and victory use only the shared wave conditions", () => {
  assert.equal(isWaveComplete(3, 3, 0), true);
  assert.equal(isWaveComplete(2, 3, 0), false);
  assert.equal(isPhaseOneVictory(5, 5, 9, 9, 0), true);
  assert.equal(isPhaseOneVictory(4, 5, 9, 9, 0), false);
});
