export function normalizeStageNumber(value) {
  const number = Number(value);
  return Math.max(1, Math.min(100, Math.round(Number.isFinite(number) && number !== 0 ? number : 1)));
}

export function maxWaveForStage(stage) {
  return Number(stage) === 1 ? 5 : 10;
}

export function normalizeWaveNumber(value, stage) {
  const number = Number(value);
  const normalized = Math.round(Number.isFinite(number) && number !== 0 ? number : 1);
  return Math.max(1, Math.min(maxWaveForStage(stage), normalized));
}
