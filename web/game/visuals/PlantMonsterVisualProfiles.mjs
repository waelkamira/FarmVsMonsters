// Visual behavior and evolution belong to Studio-authored assets.
// Phaser keeps only a neutral reaction fallback for monsters without a custom profile.
const freeze = (value) => Object.freeze(value);
const STANDARD_MONSTER_REACTION = freeze({
  recoilPx: 5, squashX: 1.01, squashY: 0.88, hitDurationMs: 200,
  glowRadius: 2.4, personality: "balanced-and-readable"
});

export const PLANT_ANIMATION_PROFILES = freeze({});
export const MONSTER_REACTION_PROFILES = freeze({ standard: STANDARD_MONSTER_REACTION });
export const PLANT_EVOLUTION_PROFILES = freeze({});
export const MONSTER_EVOLUTION_PROFILES = freeze({});

export function getPlantAnimationProfile() { return null; }
export function getMonsterReactionProfile(monsterId) {
  return MONSTER_REACTION_PROFILES[monsterId] || STANDARD_MONSTER_REACTION;
}
export function getPlantEvolutionProfile() { return null; }
export function getMonsterEvolutionProfile() { return null; }
export function getPlantIdleMotionTransform() { return null; }
