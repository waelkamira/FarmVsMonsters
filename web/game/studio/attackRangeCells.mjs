export const MIN_ATTACK_RANGE_STAGE = 1;
export const MAX_ATTACK_RANGE_STAGE = 8;

// A range stage is a count of occupied grid columns, never a pixel distance.
// Stage 1 means the same cell (zero empty cells); stage N means N-1 empty cells.
export function normalizeAttackRangeStage(value, maxColumns = MAX_ATTACK_RANGE_STAGE) {
  const numeric = Number(value);
  const maximum = Number.isInteger(maxColumns) && maxColumns >= 1
    ? maxColumns
    : MAX_ATTACK_RANGE_STAGE;
  return Number.isFinite(numeric)
    ? Math.max(MIN_ATTACK_RANGE_STAGE, Math.min(maximum, Math.floor(numeric)))
    : MIN_ATTACK_RANGE_STAGE;
}

// Compatibility names retained for callers during the Studio schema migration.
// Values now represent grid stages directly; no fixed pixel cell size is used.
export function plantRangeToAttackRangeStage(range, maxColumns = MAX_ATTACK_RANGE_STAGE) {
  return normalizeAttackRangeStage(range, maxColumns);
}

export function attackRangeStageToPlantRange(stage, maxColumns = MAX_ATTACK_RANGE_STAGE) {
  return normalizeAttackRangeStage(stage, maxColumns);
}
