const FIRST_STAGE_RECIPE = Object.freeze({
  stage: 1,
  difficulty: "prototype",
  targetWaveCount: 5,
  description: "المرحلة الأولى: 30 وحشاً عادياً من Monster 01 موزعة على خمس موجات وفق محاكاة القتال المعتمدة.",
  monster: Object.freeze({
    count: 3,
    wave: 1,
    spawnIntervalMs: 5000,
    firstSpawnDelayMs: 0,
    hpMultiplier: 1,
    speedMultiplier: 1,
    damageMultiplier: 1,
    attackIntervalMultiplier: 1
  }),
  plant: Object.freeze({
    count: 1,
    visible: true,
    unlocked: true,
    enabled: true
  })
});

const UNCONFIGURED_STAGE_DEFAULTS = Object.freeze({
  stage: null,
  difficulty: "unconfigured",
  targetWaveCount: null,
  description: "لا توجد وصفة موازنة معتمدة لهذه المرحلة بعد؛ تُستخدم القيم الافتراضية الحالية دون نسخ وصفة المرحلة الأولى.",
  monster: Object.freeze({
    count: 1,
    wave: 1,
    spawnIntervalMs: 5000,
    firstSpawnDelayMs: 0,
    hpMultiplier: 1,
    speedMultiplier: 1,
    damageMultiplier: 1,
    attackIntervalMultiplier: 1
  }),
  plant: Object.freeze({
    count: 1,
    visible: true,
    unlocked: true,
    enabled: true
  })
});

export function getStageDifficultyRecipe(stageNumber) {
  return Number(stageNumber) === 1 ? FIRST_STAGE_RECIPE : UNCONFIGURED_STAGE_DEFAULTS;
}
