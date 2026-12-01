const TEMPLATES = Object.freeze({
  "monster-standard": Object.freeze({ archetype: "monster", intensity: 1, speed: 1 }),
  "monster-heavy": Object.freeze({ archetype: "monster", intensity: 1.2, speed: 0.78 }),
  "monster-fast": Object.freeze({ archetype: "monster", intensity: 0.82, speed: 1.35 }),
  "monster-boss": Object.freeze({ archetype: "monster", intensity: 1.55, speed: 0.9 })
});

const STATES = Object.freeze(["burn", "freeze", "electric-shock", "poison", "stun-stars", "attack", "hit", "death", "explosion"]);
const MOTION_STATES = new Set(["idle", "walk", "run", "attack", "hurt", "hit", "death", "spawn", "jump", "land", "burn", "freeze", "poison", "electric-shock", "stun-stars", "explosion"]);
const MOTION_FIELDS = new Set(["duration", "windup", "strike", "recover", "lean", "recoil", "tilt", "fall", "drop", "height", "squash", "intensity", "squashX", "squashY", "breath", "sway", "bob", "speed", "pop"]);

const bounded = (value, min, max, fallback) => {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) throw new TypeError("قيمة الحركة يجب أن تكون رقماً.");
  return Math.round(Math.max(min, Math.min(max, number)) * 100) / 100;
};

function normalizeMotionOverrides(input) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const result = {};
  for (const [state, values] of Object.entries(source)) {
    if (!MOTION_STATES.has(state) || !values || typeof values !== "object" || Array.isArray(values)) continue;
    const normalized = {};
    for (const [field, value] of Object.entries(values)) {
      if (!MOTION_FIELDS.has(field)) continue;
      const min = field === "duration" ? 80 : 0;
      const max = field === "duration" ? 3000 : field === "intensity" ? 2.5 : field === "windup" || field === "strike" || field === "recover" ? 1 : 200;
      normalized[field] = bounded(value, min, max, 0);
    }
    if (Object.keys(normalized).length) result[state] = Object.freeze(normalized);
  }
  return Object.freeze(result);
}

export const SINGLE_IMAGE_MONSTER_STATES = STATES;
export const SINGLE_IMAGE_MONSTER_TEMPLATES = Object.freeze(
  Object.entries(TEMPLATES).map(([id, value]) => ({ id, ...value }))
);

export function createSingleImageMonsterProfile(input = {}) {
  const profile = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const templateId = TEMPLATES[profile.templateId] ? profile.templateId : "monster-standard";
  const template = TEMPLATES[templateId];
  const inputStates = profile.states && typeof profile.states === "object" && !Array.isArray(profile.states)
    ? profile.states
    : {};
  const enabledStates = {};
  for (const id of STATES) enabledStates[id] = inputStates[id] !== false;
  for (const [id, enabled] of Object.entries(inputStates)) {
    if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length <= 48) enabledStates[id] = enabled !== false;
  }

  const stateMotionSource = profile.stateMotionOverrides && typeof profile.stateMotionOverrides === "object" && !Array.isArray(profile.stateMotionOverrides) ? profile.stateMotionOverrides : {};
  const stateMotionOverrides = {};
  for (const [state, values] of Object.entries(stateMotionSource)) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(state) || state.length > 48 || !values || typeof values !== "object" || Array.isArray(values)) continue;
    const normalized = {};
    for (const [field, value] of Object.entries(values)) {
      if (!MOTION_FIELDS.has(field)) continue;
      const min = field === "duration" ? 80 : 0;
      const max = field === "duration" ? 3000 : field === "intensity" ? 2.5 : ["windup", "strike", "recover"].includes(field) ? 1 : 200;
      normalized[field] = bounded(value, min, max, 0);
    }
    if (Object.keys(normalized).length) stateMotionOverrides[state] = Object.freeze(normalized);
  }

  return Object.freeze({
    version: 2,
    enabled: profile.enabled !== false,
    mode: "single-image",
    templateId,
    archetype: "monster",
    intensity: bounded(profile.intensity, 0, 2.5, template.intensity),
    speed: bounded(profile.speed, 0.25, 3, template.speed),
    idle: profile.idle !== false,
    locomotion: profile.locomotion !== false,
    attack: profile.attack !== false,
    hurt: profile.hurt !== false,
    death: profile.death !== false,
    spawn: profile.spawn !== false,
    jump: Number(profile.version) >= 2 && profile.jump === true,
    states: Object.freeze(enabledStates),
    motionOverrides: normalizeMotionOverrides(profile.motionOverrides),
    stateMotionOverrides: Object.freeze(stateMotionOverrides),
    updatedAt: typeof profile.updatedAt === "string" ? profile.updatedAt : null
  });
}
