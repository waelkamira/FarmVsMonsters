import { PHASE_ONE_REWARDS, PHASE_ONE_WAVE_SIZES, PHASE_ONE_ENERGY } from "./phaseOneCombatContract.mjs";
import { resolveEnergyPickup, resolveMonsterArchetype } from "./combatSimulation.mjs";

export { PHASE_ONE_WAVE_SIZES };
export const PHASE_ONE_TOTAL_MONSTERS = PHASE_ONE_WAVE_SIZES.reduce((sum, count) => sum + count, 0);
export const CAMPAIGN_STAGE_COUNT = 10;
const CAMPAIGN_STAGE_MONSTER_COUNTS = Object.freeze([30, 31, 32, 33, 34, 35, 36, 37, 38, 39]);
export const ordinaryMonsterCountForStage = (stage) =>
  Number.isInteger(stage) && stage >= 1 && stage <= CAMPAIGN_STAGE_COUNT ? CAMPAIGN_STAGE_MONSTER_COUNTS[stage - 1] : 0;

export const INITIAL_ENERGY = PHASE_ONE_ENERGY.initial;
export const MAX_ENERGY = PHASE_ONE_ENERGY.maximum;
export const MONSTER_KILL_COIN_REWARD = PHASE_ONE_REWARDS.ordinaryMonsterDefeatCoins;
export const collectEnergy = resolveEnergyPickup;

export function isWaveComplete(spawnedCount, waveSize, livingMonsterCount) {
  return spawnedCount >= waveSize && livingMonsterCount === 0;
}
export function isPhaseOneVictory(wave, totalWaves, spawnedCount, waveSize, livingMonsterCount) {
  return wave === totalWaves && isWaveComplete(spawnedCount, waveSize, livingMonsterCount);
}
export const monsterArchetypeFor = resolveMonsterArchetype;

export const PROGRESSION_STORAGE_KEY = "farmVsMonsters.progression.v1";
export const PROGRESSION_DATA_VERSION = 1;
export function normalizeCoins(value) {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(numeric) && numeric >= 0 ? numeric : 0;
}
export function loadSavedCoins(_storage) { return 0; }
export function saveCoins(_storage, _value) { return false; }
export function purchasePlant({ coins, plantId, price, unlockedPlantIds = [] } = {}) {
  const balance = normalizeCoins(coins);
  if (!Array.isArray(unlockedPlantIds)) return { ok: false, reason: "invalid-unlocks", coins: balance, unlockedPlantIds: [] };
  const id = typeof plantId === "string" ? plantId.trim() : "";
  if (!id) return { ok: false, reason: "invalid-plant", coins: balance, unlockedPlantIds: [...unlockedPlantIds] };
  if (unlockedPlantIds.includes(id)) return { ok: false, reason: "already-unlocked", coins: balance, unlockedPlantIds: [...unlockedPlantIds] };
  if (!Number.isSafeInteger(price) || price <= 0) return { ok: false, reason: "invalid-price", coins: balance, unlockedPlantIds: [...unlockedPlantIds] };
  if (balance < price) return { ok: false, reason: "insufficient-coins", coins: balance, unlockedPlantIds: [...unlockedPlantIds] };
  return { ok: true, reason: "purchased", coins: balance - price, unlockedPlantIds: [...unlockedPlantIds, id] };
}

export const CAMPAIGN_PROGRESS_KEY = "farmVsMonsters.campaignProgress.v1";
export function loadUnlockedStage(_storage) { return 1; }
export const STARTING_PLANT_IDS = Object.freeze([]);
export const CAMPAIGN_PLANT_REWARDS = Object.freeze({});
function readCampaignProgress(storage) {
  if (!storage || typeof storage.getItem !== "function") return {};
  try {
    const data = JSON.parse(storage.getItem(CAMPAIGN_PROGRESS_KEY) || "{}");
    return data && data.version === 1 ? data : {};
  } catch { return {}; }
}
export function loadUnlockedPlantIds(_storage) { return []; }
export function unlockPlantReward(_storage, _completedStage) { return false; }
export function unlockNextStage(_storage, _completedStage) { return false; }
export const CAMPAIGN_MONSTER_IDS = Object.freeze([]);
export function loadDiscoveredMonsterIds(_storage) { return []; }
export function recordMonsterDiscovery(_storage, _monsterId) { return false; }
