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

export function createStageMonsterEntry({
  key,
  id,
  count,
  wave,
  spawnIntervalMs,
  firstSpawnDelayMs,
  hpMultiplier,
  speedMultiplier,
  damageMultiplier,
  attackIntervalMultiplier
}) {
  return {
    key,
    id,
    count,
    wave,
    spawnIntervalMs,
    firstSpawnDelayMs,
    hpMultiplier,
    speedMultiplier,
    damageMultiplier,
    attackIntervalMultiplier,
    enabled: true
  };
}

export function removePlantOnlyFieldsFromMonsterEntries(config) {
  if (!config || typeof config !== "object" || !config.stages || typeof config.stages !== "object") {
    return { config, changed: false };
  }
  let changed = false;
  const stages = Object.fromEntries(Object.entries(config.stages).map(([stageId, stage]) => {
    if (!stage || typeof stage !== "object" || !Array.isArray(stage.monsters)) return [stageId, stage];
    let stageChanged = false;
    const monsters = stage.monsters.map(entry => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        (!Object.hasOwn(entry, "visible") && !Object.hasOwn(entry, "unlocked"))) return entry;
      changed = true;
      stageChanged = true;
      return Object.fromEntries(Object.entries(entry).filter(([field]) => field !== "visible" && field !== "unlocked"));
    });
    return [stageId, stageChanged ? { ...stage, monsters } : stage];
  }));
  return { config: changed ? { ...config, stages } : config, changed };
}
