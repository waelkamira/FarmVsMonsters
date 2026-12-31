const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round = value => Math.round(value * 100) / 100;
const freeze = value => Object.freeze(value);

function buildStageRecipe(stageNumber) {
  const stage = clamp(Math.round(Number(stageNumber) || 1), 1, 24);
  const progress = (stage - 1) / 23;
  const targetWaveCount = 5 + Math.floor(progress * 5);
  const monster = freeze({
    count: 3 + Math.floor(progress * 5),
    wave: 1,
    spawnIntervalMs: Math.round(5000 - progress * 2000),
    firstSpawnDelayMs: 0,
    hpMultiplier: round(1 + progress * 2),
    speedMultiplier: round(1 + progress * 0.4),
    damageMultiplier: round(1 + progress),
    attackIntervalMultiplier: round(1 - progress * 0.25)
  });
  const plant = freeze({
    count: 1,
    visible: true,
    unlocked: true,
    enabled: true,
    hpMultiplier: round(1 + progress),
    damageMultiplier: round(1 + progress * 1.2),
    attackCountMultiplier: round(1 + progress * 0.5),
    attackIntervalMultiplier: round(1 - progress * 0.25),
    energyCostMultiplier: round(1 + progress * 0.35),
    cooldownMultiplier: round(1 - progress * 0.2),
    rangeMultiplier: round(1 + progress * 0.1),
    rangeStageBonus: Math.floor(progress * 2),
    projectileSpeedMultiplier: round(1 + progress * 0.15),
    energyAmountMultiplier: round(1 + progress * 0.5),
    energyIntervalMultiplier: round(1 - progress * 0.15)
  });
  return freeze({
    stage,
    difficulty: stage === 1 ? "prototype" : "stage-" + stage,
    targetWaveCount,
    description: stage === 1
      ? "Stage 1 is the baseline: five waves and unmodified combat profiles."
      : "Progressive recipe for Stage " + stage + "; monster and plant power increase while each stage remains independent.",
    descriptionAr: stage === 1
      ? "المرحلة الأولى هي خط الأساس: خمس موجات وخصائص قتال أساسية دون مضاعفات إضافية."
      : "وصفة متدرجة للمرحلة " + stage + "؛ تزداد قوة الوحوش والنباتات تدريجياً مع الحفاظ على استقلال إعدادات كل مرحلة.",
    monster,
    plant
  });
}

const STAGE_RECIPES = freeze(Array.from({ length: 24 }, (_, index) => buildStageRecipe(index + 1)));

export function getStageDifficultyRecipe(stageNumber) {
  const stage = clamp(Math.round(Number(stageNumber) || 1), 1, 24);
  return STAGE_RECIPES[stage - 1];
}

export function getAllStageDifficultyRecipes() {
  return STAGE_RECIPES;
}
