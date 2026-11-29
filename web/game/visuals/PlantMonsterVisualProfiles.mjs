// Shared monster presentation defaults. Plant presentation is owned by Studio assets.
const freeze = (value) => Object.freeze(value);

export const MONSTER_REACTION_PROFILES = freeze({
  "monster-01": freeze({ recoilPx: 5, squashX: 1.01, squashY: 0.88, hitDurationMs: 200, glowRadius: 2.4, personality: "balanced-and-readable" })
});

export const MONSTER_EVOLUTION_PROFILES = freeze({
  "monster-01": freeze({ stages: freeze([
    freeze({ level: 1, title: "Monster 01", visual: "approved base character artwork" }),
    freeze({ level: 2, title: "Monster 01 · Level 2", visual: "future approved visual evolution" }),
    freeze({ level: 3, title: "Monster 01 · Level 3", visual: "future approved signature form" })
  ]) })
});

export function getMonsterReactionProfile(monsterId) {
  return MONSTER_REACTION_PROFILES[monsterId] || MONSTER_REACTION_PROFILES["monster-01"];
}

export function getMonsterEvolutionProfile(monsterId) {
  return MONSTER_EVOLUTION_PROFILES[monsterId] || null;
}
