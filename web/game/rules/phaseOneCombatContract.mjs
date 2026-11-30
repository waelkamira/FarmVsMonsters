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
export const ENERGY_PICKUP_TTL_MS = 12000;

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

export const PHASE_ONE_MONSTER_SCALING = Object.freeze({
  baseHp: 65,
  hpPerWave: 4,
  baseSpeed: 8,
  speedPerWave: 1.35,
  maxBaseSpeed: 30
});

export const PHASE_ONE_MONSTERS = Object.freeze({
  standard: Object.freeze({
    baseHp: 175, hitsToDefeat: 7, speedMultiplier: 1, maxSpeed: 30, plantDamage: 16,
    attackIntervalMs: 1150, incomingDamageMultiplier: 1, widthScale: 1,
    heightScale: 1, wobbleDurationMs: 520
  })
});

export function getMonsterCombatStats(archetype, wave) {
  const profile = PHASE_ONE_MONSTERS[archetype];
  if (!profile || !Number.isInteger(wave) || wave < 1 || wave > 10) {
    throw new RangeError("INVALID_MONSTER_COMBAT_INPUT");
  }

  const hp = profile.hitsToDefeat
    ? profile.baseHp + (wave - 1) * 8
    : Math.round((PHASE_ONE_MONSTER_SCALING.baseHp + Math.floor(wave * PHASE_ONE_MONSTER_SCALING.hpPerWave)) * profile.hpMultiplier);
  const baseSpeed = Math.min(PHASE_ONE_MONSTER_SCALING.maxBaseSpeed, PHASE_ONE_MONSTER_SCALING.baseSpeed + (wave - 1) * PHASE_ONE_MONSTER_SCALING.speedPerWave);

  return Object.freeze({
    ...profile,
    hp,
    maxHp: hp,
    speed: Math.min(profile.maxSpeed, baseSpeed * profile.speedMultiplier)
  });
}

export function getMonsterIncomingDamageMultiplier() {
  return PHASE_ONE_MONSTERS.standard.incomingDamageMultiplier;
}
