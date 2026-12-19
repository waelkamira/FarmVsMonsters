export const ATTACK_RANGE_CELL_SIZE_PX = 160;
export const MIN_ATTACK_RANGE_STAGE = 1;
export const MAX_ATTACK_RANGE_STAGE = 8;

export function normalizeAttackRangeStage(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? Math.max(MIN_ATTACK_RANGE_STAGE, Math.min(MAX_ATTACK_RANGE_STAGE, Math.floor(numeric)))
    : MIN_ATTACK_RANGE_STAGE;
}

export function plantRangeToAttackRangeStage(range) {
  const numeric = Number(range);
  if (!Number.isFinite(numeric)) return MIN_ATTACK_RANGE_STAGE;
  return normalizeAttackRangeStage(Math.round((numeric - 1) / ATTACK_RANGE_CELL_SIZE_PX) + 1);
}

export function attackRangeStageToPlantRange(stage) {
  return (normalizeAttackRangeStage(stage) - 1) * ATTACK_RANGE_CELL_SIZE_PX + 1;
}
