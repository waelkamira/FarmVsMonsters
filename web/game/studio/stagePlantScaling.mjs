const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const positiveMultiplier = (value, fallback = 1) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};
const scaledInteger = (value, multiplier, min, max) =>
  Math.round(clamp((Number(value) || 0) * positiveMultiplier(multiplier), min, max));

export const STAGE_PLANT_SCALING_FIELDS = Object.freeze([
  "hpMultiplier",
  "damageMultiplier",
  "attackCountMultiplier",
  "attackIntervalMultiplier",
  "energyCostMultiplier",
  "cooldownMultiplier",
  "rangeMultiplier",
  "rangeStageBonus",
  "projectileSpeedMultiplier",
  "energyAmountMultiplier",
  "energyIntervalMultiplier"
]);

export function resolveStagePlantCombatProfile(combat, stageSettings = {}) {
  const base = combat && typeof combat === "object" ? combat : {};
  const settings = stageSettings && typeof stageSettings === "object" ? stageSettings : {};
  const hpMultiplier = positiveMultiplier(settings.hpMultiplier);
  const damageMultiplier = positiveMultiplier(settings.damageMultiplier);
  const attackCountMultiplier = positiveMultiplier(settings.attackCountMultiplier);
  const attackIntervalMultiplier = positiveMultiplier(settings.attackIntervalMultiplier);
  const energyCostMultiplier = positiveMultiplier(settings.energyCostMultiplier);
  const cooldownMultiplier = positiveMultiplier(settings.cooldownMultiplier);
  const rangeMultiplier = positiveMultiplier(settings.rangeMultiplier);
  const rangeStageBonus = clamp(Math.round(Number(settings.rangeStageBonus) || 0), 0, 7);
  const authoredRangeStage = Number(base.rangeStage ?? 8) || 1;
  const baseRangeStage = base.mode === "projectile" && authoredRangeStage === 4 && base.rangeStageUserEdited !== true
    ? 8
    : authoredRangeStage;
  // BattleScene selects plant targets by grid columns (rangeStage), not by the
  // legacy pixel-valued range field. Apply both stage controls to that runtime
  // field while preserving the historical full-lane default and 8-column cap.
  const effectiveRangeStage = Math.round(baseRangeStage * rangeMultiplier) + rangeStageBonus;
  const projectileSpeedMultiplier = positiveMultiplier(settings.projectileSpeedMultiplier);
  const energyAmountMultiplier = positiveMultiplier(settings.energyAmountMultiplier);
  const energyIntervalMultiplier = positiveMultiplier(settings.energyIntervalMultiplier);

  const resolvedAttackCount = scaledInteger(base.attackCount ?? 1, attackCountMultiplier, 1, 8);
  const baseAttackCooldowns = Array.isArray(base.attackCooldownsMs) ? base.attackCooldownsMs : [];
  const attackSlotCount = Math.max(resolvedAttackCount, baseAttackCooldowns.length);
  const attackCooldownsMs = Array.from({ length: attackSlotCount }, (_, index) => {
    const authoredCooldown = Number(baseAttackCooldowns[index]);
    const fallbackCooldown = Number(base.cooldownMs) > 0 ? Number(base.cooldownMs) : 1800;
    return scaledInteger(Number.isFinite(authoredCooldown) && authoredCooldown > 0 ? authoredCooldown : fallbackCooldown, attackIntervalMultiplier, 100, 120000);
  });

  return Object.freeze({
    ...base,
    hp: scaledInteger(base.hp ?? 1, hpMultiplier, 1, 5000),
    damage: Number(base.damage) <= 0 ? 0 : scaledInteger(base.damage, damageMultiplier, 1, 1000),
    attackCount: resolvedAttackCount,
    energyCost: scaledInteger(base.energyCost ?? 0, energyCostMultiplier, 0, 250),
    cooldownMs: scaledInteger(base.cooldownMs ?? 1800, cooldownMultiplier, 250, 30000),
    attackCooldownsMs,
    range: scaledInteger(base.range ?? 1, rangeMultiplier, 1, 1121),
    rangeStage: clamp(effectiveRangeStage, 1, 8),
    // Only mark a changed range as resolved; preserve untouched legacy profiles.
    ...(rangeMultiplier !== 1 || rangeStageBonus !== 0 ? { rangeStageUserEdited: true } : {}),
    projectileSpeed: scaledInteger(base.projectileSpeed ?? 0, projectileSpeedMultiplier, 0, 1200),
    energyAmount: scaledInteger(base.energyAmount ?? 1, energyAmountMultiplier, 1, 100),
    energyIntervalMs: scaledInteger(base.energyIntervalMs ?? 12000, energyIntervalMultiplier, 1000, 120000)
  });
}
