const DEFINITIONS = [
  { id: "electric", visualEffectId: "electric-shock", label: "الصعق الكهربائي", stateId: "electric-shock", durationMs: 1800, instantDamage: 20, damagePerSecond: 8, movementMultiplier: 0, attackMultiplier: 0, priority: 100, stunned: true, enabled: true },
  { id: "chill", visualEffectId: "freeze", label: "التبريد والإبطاء", stateId: "freeze", durationMs: 4000, instantDamage: 15, damagePerSecond: 0, movementMultiplier: 0.5, attackMultiplier: 0.5, priority: 70, enabled: true },
  { id: "freeze", visualEffectId: "freeze", label: "التجمّد التراكمي", stateId: "freeze", durationMs: 5000, instantDamage: 10, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 1, priority: 120, cumulativeHits: 5, fullHoldMs: 2500, recoveryIntervalMs: 400, enabled: true },
  { id: "burn", visualEffectId: "burn", label: "الحرق", stateId: "burn", durationMs: 3500, maxStacks: 3, instantDamage: 25, damagePerSecond: 12, movementMultiplier: 1.4, attackMultiplier: 1, priority: 45, enabled: true },
  { id: "poison", visualEffectId: "poison", label: "التسمّم", stateId: "poison", durationMs: 5000, maxStacks: 3, instantDamage: 10, damagePerSecond: 5, movementMultiplier: 0.8, attackMultiplier: 1, priority: 40, enabled: true },
  { id: "fume", visualEffectId: "smoke-puff", label: "الغاز السام", stateId: "poison", durationMs: 2500, maxStacks: 3, instantDamage: 12, damagePerSecond: 6, movementMultiplier: 0.9, attackMultiplier: 0.6, priority: 50, ignoreArmor: true, enabled: true },
  { id: "butter", visualEffectId: "stun-stars", label: "الزبدة / الشلل", stateId: "stun-stars", durationMs: 4000, instantDamage: 15, damagePerSecond: 0, movementMultiplier: 0, attackMultiplier: 0, priority: 95, stunned: true, enabled: true },
  { id: "sap", visualEffectId: "leaf-burst", label: "الصمغ اللزج", stateId: "sap", durationMs: 5000, instantDamage: 10, damagePerSecond: 0, movementMultiplier: 0.3, attackMultiplier: 0.6, priority: 35, enabled: true },
  { id: "hypno", visualEffectId: "magic-sparkle", label: "التنويم المغناطيسي", stateId: "hypno", durationMs: 0, instantDamage: 0, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 1, priority: 30, charmed: true, enabled: true },
  { id: "shrink", visualEffectId: "magic-sparkle", label: "التصغير", stateId: "shrink", durationMs: 5000, instantDamage: 10, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 0.5, scaleMultiplier: 0.55, priority: 25, enabled: true },
  { id: "knock", visualEffectId: "recoil-pop", label: "الارتداد", stateId: "knock", durationMs: 700, instantDamage: 20, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 1, knockbackDistance: 120, knockbackDirection: 1, priority: 60, enabled: true },
  { id: "splash", visualEffectId: "juice-splat", label: "الانفجار الرذاذي", stateId: "splash", durationMs: 900, instantDamage: 40, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 1, priority: 20, enabled: true },
  { id: "explode", visualEffectId: "explosion", label: "الانفجار", stateId: "explosion", durationMs: 2200, instantDamage: 200, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 1, knockbackDistance: 120, knockbackDirection: 1, priority: 80, enabled: true },
  { id: "squash", visualEffectId: "heavy-smash", label: "السحق", stateId: "squash", durationMs: 1100, instantDamage: 90, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 1, priority: 30, enabled: true },
  { id: "mine", visualEffectId: "dirt-pop", label: "القذف للأعلى", stateId: "mine", durationMs: 1100, instantDamage: 150, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 1, verticalImpulse: 220, priority: 30, enabled: true },
  { id: "chomp", visualEffectId: "chew-crumbs", label: "البلع", stateId: "chomp", durationMs: 2500, instantDamage: 0, damagePerSecond: 0, movementMultiplier: 0, attackMultiplier: 0, priority: 110, stunned: true, enabled: true },
  { id: "blow", visualEffectId: "speed-dust", label: "النفخ بعيداً", stateId: "blow", durationMs: 1400, instantDamage: 0, damagePerSecond: 0, movementMultiplier: 1, attackMultiplier: 1, knockbackDistance: 700, knockbackDirection: 1, priority: 60, enabled: true },
  { id: "magnet", visualEffectId: "charge-glow", label: "السحب المغناطيسي", stateId: "magnet", durationMs: 1500, instantDamage: 0, damagePerSecond: 0, movementMultiplier: 0.7, attackMultiplier: 1, pullStrength: 14, priority: 25, enabled: true },
  { id: "spikes", visualEffectId: "slash", label: "الأشواك الأرضية", stateId: "spikes", durationMs: 2500, maxStacks: 3, instantDamage: 15, damagePerSecond: 15, movementMultiplier: 0.8, attackMultiplier: 1, priority: 35, enabled: true },
  { id: "stun", visualEffectId: "stun-stars", label: "الدوخة / الذهول", stateId: "stun-stars", durationMs: 2000, instantDamage: 10, damagePerSecond: 0, movementMultiplier: 0, attackMultiplier: 0, priority: 90, stunned: true, enabled: true },
  { id: "laser", visualEffectId: "lightning-strike", label: "الليزر", stateId: "laser", durationMs: 700, maxStacks: 3, instantDamage: 0, damagePerSecond: 60, movementMultiplier: 1, attackMultiplier: 1, priority: 30, enabled: true },
  { id: "plasma", visualEffectId: "charge-glow", label: "البلازما", stateId: "plasma", durationMs: 1600, instantDamage: 50, damagePerSecond: 6, movementMultiplier: 0, attackMultiplier: 0, priority: 85, stunned: true, enabled: true },
  { id: "tangle", visualEffectId: "leaf-burst", label: "التشابك", stateId: "tangle", durationMs: 2500, instantDamage: 100, damagePerSecond: 0, movementMultiplier: 0, attackMultiplier: 0, priority: 100, stunned: true, sinkDistance: 70, enabled: true }
];

export const MONSTER_STATUS_EFFECT_DEFINITIONS = Object.freeze(DEFINITIONS.map((item) => Object.freeze(item)));
const DEFINITION_BY_ID = new Map(MONSTER_STATUS_EFFECT_DEFINITIONS.map((item) => [item.id, item]));
export const MONSTER_STATUS_EFFECT_CODES = Object.freeze(Object.fromEntries(
  MONSTER_STATUS_EFFECT_DEFINITIONS.map((item, index) => [item.id, index + 1])
));
export const MONSTER_STATUS_EFFECT_IDS_BY_CODE = Object.freeze(Object.fromEntries(
  MONSTER_STATUS_EFFECT_DEFINITIONS.map((item, index) => [String(index + 1), item.id])
));
export function resolveMonsterStatusEffectIdByCode(code) {
  return MONSTER_STATUS_EFFECT_IDS_BY_CODE[String(code)] || null;
}
const EFFECT_ALIASES = Object.freeze({
  "electric-shock": "electric",
  "lightning-strike": "laser",
  "jolt-bounce": "electric",
  "charge-glow": "plasma",
  "frost-aura": "freeze",
  "fire-aura": "burn",
  "smoke-puff": "fume",
  "juice-splat": "splash",
  "heavy-smash": "squash",
  "recoil-pop": "knock",
  "slash": "spikes",
  "speed-dust": "blow",
  "leaf-burst": "tangle",
  "chew-crumbs": "chomp",
  "magic-sparkle": "hypno",
  "comic-stars": "stun",
  "dirt-pop": "mine",
  "heavy-landing": "squash",
  "bubble-pop-death": "explode",
  "glow-pulse": "plasma",
  "explosion": "explode",
  "stun-stars": "stun"
});

const bounded = (value, min, max, fallback) => {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) return fallback;
  return Math.round(Math.max(min, Math.min(max, number)) * 100) / 100;
};
const validStateId = (value) => typeof value === "string" && value.length <= 48 &&
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export function resolveMonsterStatusEffectId(effectId) {
  if (typeof effectId !== "string") return null;
  const id = EFFECT_ALIASES[effectId] || effectId;
  return DEFINITION_BY_ID.has(id) ? id : null;
}

export function createMonsterStatusEffectProfile(input = {}) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const incoming = source.effects && typeof source.effects === "object" && !Array.isArray(source.effects)
    ? source.effects
    : source;
  const effects = {};
  for (const definition of MONSTER_STATUS_EFFECT_DEFINITIONS) {
    const value = incoming[definition.id] && typeof incoming[definition.id] === "object" &&
      !Array.isArray(incoming[definition.id]) ? incoming[definition.id] : {};
    effects[definition.id] = Object.freeze({
      enabled: value.enabled === undefined ? definition.enabled : value.enabled === true,
      visualEffectId: definition.visualEffectId,
      stateId: value.stateId === null || value.stateId === "" ? null :
        (validStateId(value.stateId) ? value.stateId : definition.stateId),
      durationMs: bounded(value.durationMs, 0, 60000, definition.durationMs),
      maxStacks: Math.round(bounded(value.maxStacks, 1, 5, definition.maxStacks || 1)),
      instantDamage: bounded(value.instantDamage, 0, 1000, definition.instantDamage || 0),
      damagePerSecond: bounded(value.damagePerSecond, 0, 1000, definition.damagePerSecond || 0),
      movementMultiplier: bounded(value.movementMultiplier, 0, 2, definition.movementMultiplier ?? 1),
      attackMultiplier: bounded(value.attackMultiplier, 0, 2, definition.attackMultiplier ?? 1),
      scaleMultiplier: bounded(value.scaleMultiplier, 0.1, 2, definition.scaleMultiplier ?? 1),
      knockbackDistance: bounded(value.knockbackDistance, 0, 700, definition.knockbackDistance || 0),
      knockbackDirection: Number(value.knockbackDirection ?? definition.knockbackDirection) < 0 ? -1 : 1,
      pullStrength: bounded(value.pullStrength, 0, 30, definition.pullStrength || 0),
      verticalImpulse: bounded(value.verticalImpulse, 0, 220, definition.verticalImpulse || 0),
      sinkDistance: bounded(value.sinkDistance, 0, 70, definition.sinkDistance || 0),
      fullHoldMs: bounded(value.fullHoldMs, 0, 30000, definition.fullHoldMs || 0),
      recoveryIntervalMs: bounded(value.recoveryIntervalMs, 100, 2000, definition.recoveryIntervalMs || 400),
      cumulativeHits: Math.round(bounded(value.cumulativeHits, 1, 10, definition.cumulativeHits || 5)),
      priority: bounded(value.priority, 0, 200, definition.priority),
      stunned: value.stunned === undefined ? definition.stunned === true : value.stunned === true,
      charmed: value.charmed === undefined ? definition.charmed === true : value.charmed === true,
      ignoreArmor: value.ignoreArmor === undefined ? definition.ignoreArmor === true : value.ignoreArmor === true,
      visual: Object.freeze({
        intensity: bounded(value.visual?.intensity, 0, 3, 1),
        scale: bounded(value.visual?.scale, 0.25, 3, 1),
        speed: bounded(value.visual?.speed, 0.25, 3, 1),
        durationMs: bounded(value.visual?.durationMs, 0, 10000, 0),
        alpha: bounded(value.visual?.alpha, 0, 1, 1),
        offsetX: bounded(value.visual?.offsetX, -100, 100, 0),
        offsetY: bounded(value.visual?.offsetY, -100, 100, 0),
        rotation: bounded(value.visual?.rotation, -180, 180, 0)
      })
    });
  }
  return Object.freeze({ version: 1, effects: Object.freeze(effects) });
}

export function resolveMonsterStatusEffect(profile, effectId) {
  const id = resolveMonsterStatusEffectId(effectId);
  if (!id) return null;
  const normalized = createMonsterStatusEffectProfile(profile);
  const binding = normalized.effects[id];
  if (!binding?.enabled) return null;
  return Object.freeze({ id, sourceEffectId: effectId, ...binding });
}
