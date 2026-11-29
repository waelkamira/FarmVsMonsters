// Versioned, renderer-independent combat contract for Stage 1.
// Keep gameplay values here so a future trusted server simulator and the Phaser
// client consume the same rules instead of maintaining separate balance tables.
export const PHASE_ONE_COMBAT_CONTRACT_VERSION = 1;

// Stage 1 is a guided onboarding campaign: 30 ordinary monsters in five readable waves.
export const PHASE_ONE_WAVE_SIZES = Object.freeze([3, 5, 6, 7, 9]);
export const PHASE_ONE_BOARD = Object.freeze({ columns: 8, rows: 5, laneWidth: 420.823, spawnLocalX: 238.4115, homeLocalX: -300 });
export function getPlantLaneLocalX(col) {
  if (!Number.isInteger(col) || col < 0 || col >= PHASE_ONE_BOARD.columns) throw new RangeError("INVALID_PLANT_COLUMN");
  return ((col + 0.5) / PHASE_ONE_BOARD.columns) * PHASE_ONE_BOARD.laneWidth - PHASE_ONE_BOARD.laneWidth / 2;
}
export const PHASE_ONE_ENERGY = Object.freeze({ initial: 150, maximum: 300 });

export const PHASE_ONE_TIMING = Object.freeze({
  firstMonsterSpawnDelayMs: 1800,
  nextWaveSpawnDelayMs: 1600,
  waveIntermissionMs: 5000,
  minimumMonsterSpawnIntervalMs: 2300,
  monsterSpawnIntervalBaseMs: 5200,
  monsterSpawnIntervalWaveReductionMs: 120
});

export function getMonsterSpawnIntervalMs(wave) {
  if (!Number.isInteger(wave) || wave < 1 || wave > PHASE_ONE_WAVE_SIZES.length) {
    throw new RangeError("INVALID_WAVE_NUMBER");
  }
  return Math.max(
    PHASE_ONE_TIMING.minimumMonsterSpawnIntervalMs,
    PHASE_ONE_TIMING.monsterSpawnIntervalBaseMs - wave * PHASE_ONE_TIMING.monsterSpawnIntervalWaveReductionMs
  );
}

export const PHASE_ONE_REWARDS = Object.freeze({
  ordinaryMonsterDefeatCoins: 8
});

export const PHASE_ONE_FARMER = Object.freeze({
  clubDamage: 42,
  clubReachPx: 112
});

