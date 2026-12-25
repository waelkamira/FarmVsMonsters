/**
 * Normalize independent attack slots for a Studio-authored plant.
 * Each slot owns its own cooldown; a missing legacy configuration is one attack.
 */
export function normalizePlantAttackCooldowns({
  attackCount = 1,
  attackCooldownsMs = [],
  defaultCooldownMs = 1800
} = {}) {
  const count = Math.max(1, Math.min(8, Math.floor(Number(attackCount) || 1)));
  const fallback = Math.max(100, Math.min(120000, Number(defaultCooldownMs) || 1800));
  return Array.from({ length: count }, (_, index) => {
    const value = Number(attackCooldownsMs?.[index]);
    return Math.max(100, Math.min(120000, Number.isFinite(value) && value > 0 ? value : fallback));
  });
}

export function advancePlantAttackCooldowns(remainingMs, deltaMs) {
  if (!Array.isArray(remainingMs) || !Number.isFinite(deltaMs) || deltaMs < 0) {
    throw new TypeError("Invalid plant attack cooldown state.");
  }
  return remainingMs.map((value) => Math.max(0, (Number(value) || 0) - deltaMs));
}

export function findReadyPlantAttackIndex(remainingMs) {
  if (!Array.isArray(remainingMs)) throw new TypeError("Plant attack cooldowns must be an array.");
  return remainingMs.findIndex((value) => Number.isFinite(value) && value <= 0);
}
