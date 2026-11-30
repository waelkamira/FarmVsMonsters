// Visual behavior is authored with Studio assets. Runtime defaults stay generic.
const freeze = value => Object.freeze(value);
export const PLANT_ANIMATION_PROFILES = freeze({});
export const MONSTER_REACTION_PROFILES = freeze({
  default: freeze({ recoilPx: 5, squashX: 1.01, squashY: 0.88, hitDurationMs: 200, glowRadius: 2.4, personality: "balanced-and-readable" })
});
export const PLANT_EVOLUTION_PROFILES = freeze({});
export const MONSTER_EVOLUTION_PROFILES = freeze({});
export function getPlantAnimationProfile() { return null; }
export function getMonsterReactionProfile() { return MONSTER_REACTION_PROFILES.default; }
export function getPlantEvolutionProfile() { return null; }
export function getMonsterEvolutionProfile() { return null; }
export function getPlantIdleMotionTransform() { return null; }
