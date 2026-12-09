// Versioned, renderer-independent combat contract for Stage 1.
// Keep gameplay values here so a future trusted server simulator and the Phaser
// client consume the same rules instead of maintaining separate balance tables.
export const PHASE_ONE_COMBAT_CONTRACT_VERSION = 2;

// Stage rosters and wave schedules are authored per stage in Studio.
export const PHASE_ONE_BOARD = Object.freeze({ columns: 8, rows: 5, laneWidth: 420.823, spawnLocalX: 238.4115, homeLocalX: -300 });
export const PHASE_ONE_MONSTER_RENDER_BOUNDS = Object.freeze({ width: 360, height: 298 });
export function getPlantLaneLocalX(col) {
  if (!Number.isInteger(col) || col < 0 || col >= PHASE_ONE_BOARD.columns) throw new RangeError("INVALID_PLANT_COLUMN");
  return ((col + 0.5) / PHASE_ONE_BOARD.columns) * PHASE_ONE_BOARD.laneWidth - PHASE_ONE_BOARD.laneWidth / 2;
}
export const PHASE_ONE_ENERGY = Object.freeze({ initial: 150, maximum: 300 });

export const PHASE_ONE_TIMING = Object.freeze({
  waveIntermissionMs: 5000,
  energyPickupTtlMs: 12000
});

export const PHASE_ONE_REWARDS = Object.freeze({
  ordinaryMonsterDefeatCoins: 8
});

export const PHASE_ONE_FARMER = Object.freeze({
  clubDamage: 42,
  clubReachPx: 112,
  initialX: 220,
  movementSpeedPxPerSecond: 115,
  movementBounds: Object.freeze({ minX: 105, maxX: 1010, lanePaddingPx: 22 }),
  plantingSpeedPxPerSecond: 320,
  plantingAnimationDurationMs: 750,
  returnSpeedPxPerSecond: 420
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
  }),
  tank: Object.freeze({
    baseHp: 260, hitsToDefeat: 10, speedMultiplier: 0.72, maxSpeed: 22, plantDamage: 18,
    attackIntervalMs: 1250, incomingDamageMultiplier: 0.85, widthScale: 1.18,
    heightScale: 1.12, wobbleDurationMs: 620
  }),
  fast: Object.freeze({
    baseHp: 120, hitsToDefeat: 5, speedMultiplier: 1.35, maxSpeed: 40, plantDamage: 12,
    attackIntervalMs: 900, incomingDamageMultiplier: 1, widthScale: 0.88,
    heightScale: 0.92, wobbleDurationMs: 420
  }),
  ranged: Object.freeze({
    baseHp: 145, hitsToDefeat: 6, speedMultiplier: 0.9, maxSpeed: 27, plantDamage: 14,
    attackIntervalMs: 1400, incomingDamageMultiplier: 1, widthScale: 1,
    heightScale: 1, wobbleDurationMs: 500
  }),
  armored: Object.freeze({
    baseHp: 230, hitsToDefeat: 9, speedMultiplier: 0.78, maxSpeed: 24, plantDamage: 20,
    attackIntervalMs: 1300, incomingDamageMultiplier: 0.7, widthScale: 1.12,
    heightScale: 1.08, wobbleDurationMs: 680
  }),
  boss: Object.freeze({
    baseHp: 520, hitsToDefeat: 18, speedMultiplier: 0.65, maxSpeed: 20, plantDamage: 35,
    attackIntervalMs: 1600, incomingDamageMultiplier: 0.6, widthScale: 1.55,
    heightScale: 1.45, wobbleDurationMs: 760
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
