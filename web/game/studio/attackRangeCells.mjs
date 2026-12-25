export const MIN_ATTACK_RANGE_STAGE = 1;
export const MAX_ATTACK_RANGE_STAGE = 8;
const LEGACY_REFERENCE_CELL_PX = 160;

export function normalizeAttackRangeStage(value, maxColumns = MAX_ATTACK_RANGE_STAGE) {
  const numeric = Number(value);
  const maximum = Number.isInteger(maxColumns) && maxColumns >= 1 ? maxColumns : MAX_ATTACK_RANGE_STAGE;
  return Number.isFinite(numeric)
    ? Math.max(MIN_ATTACK_RANGE_STAGE, Math.min(maximum, Math.floor(numeric)))
    : MIN_ATTACK_RANGE_STAGE;
}

// Read-only migration for historical pixel-valued profiles. New Studio edits
// persist rangeStage and gameplay never converts authored range through pixels.
export function plantRangeToAttackRangeStage(legacyRange, maxColumns = MAX_ATTACK_RANGE_STAGE) {
  const numeric = Number(legacyRange);
  if (!Number.isFinite(numeric)) return MIN_ATTACK_RANGE_STAGE;
  return normalizeAttackRangeStage(Math.round((numeric - 1) / LEGACY_REFERENCE_CELL_PX) + 1, maxColumns);
}

export function attackRangeStageToPlantRange(stage, maxColumns = MAX_ATTACK_RANGE_STAGE) {
  return normalizeAttackRangeStage(stage, maxColumns);
}
