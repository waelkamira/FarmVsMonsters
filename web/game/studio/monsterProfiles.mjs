const LIMITS = Object.freeze({
  hp: [1, 5000], speed: [0.1, 100], plantDamage: [1, 500],
  attackIntervalMs: [250, 10000], widthScale: [0.5, 2], heightScale: [0.5, 2],
  incomingDamageMultiplier: [0.1, 3], maxMovementMultiplier: [1, 3], hitDurationMs: [60, 600], glowRadius: [0, 30],
  squashX: [1, 1.5], squashY: [0.5, 1], recoilPx: [0, 30],
  spawnWeight: [0, 100], firstWave: [1, 10]
});
const INTEGER_FIELDS = new Set(["hp", "plantDamage", "attackIntervalMs", "spawnWeight", "firstWave"]);

function bounded(value, field, fallback) {
  const number = Number(value ?? fallback);
  const [min, max] = LIMITS[field];
  if (!Number.isFinite(number)) throw new RangeError(field + " must be finite.");
  if (INTEGER_FIELDS.has(field) && !Number.isInteger(number)) throw new RangeError(field + " must be a whole number.");
  if (number < min || number > max) throw new RangeError(field + " must be between " + min + " and " + max + ".");
  return INTEGER_FIELDS.has(field) ? number : Math.round(number * 100) / 100;
}

export function createStudioMonsterProfile(input = {}) {
  const p = input && typeof input === "object" ? input : {};
  for (const field of ["hp", "speed", "plantDamage", "attackIntervalMs"]) {
    if (p[field] === undefined || p[field] === null) throw new TypeError("Studio monster profile requires " + field + ".");
  }
  const reaction = p.reactionProfile && typeof p.reactionProfile === "object" ? p.reactionProfile : {};
  return Object.freeze({
    hp: bounded(p.hp, "hp", 175),
    speed: bounded(p.speed, "speed", 8),
    plantDamage: bounded(p.plantDamage, "plantDamage", 16),
    attackIntervalMs: bounded(p.attackIntervalMs, "attackIntervalMs", 1150),
    widthScale: bounded(p.widthScale, "widthScale", 1),
    heightScale: bounded(p.heightScale, "heightScale", 1),
    incomingDamageMultiplier: bounded(p.incomingDamageMultiplier, "incomingDamageMultiplier", 1),
    maxMovementMultiplier: bounded(p.maxMovementMultiplier, "maxMovementMultiplier", 1.85),
    tint: /^#[0-9a-f]{6}$/i.test(String(p.tint || "")) ? String(p.tint) : "#ffffff",
    reactionProfile: Object.freeze({
      hitDurationMs: bounded(reaction.hitDurationMs, "hitDurationMs", 180),
      glowRadius: bounded(reaction.glowRadius, "glowRadius", 14),
      squashX: bounded(reaction.squashX, "squashX", 1.16),
      squashY: bounded(reaction.squashY, "squashY", 0.84),
      recoilPx: bounded(reaction.recoilPx, "recoilPx", 6)
    }),
    spawnWeight: bounded(p.spawnWeight, "spawnWeight", 100),
    firstWave: bounded(p.firstWave, "firstWave", 1)
  });
}

export function resolveStudioMonsterRuntimeProfile(profile) {
  if (!profile) throw new TypeError("A Studio monster combat profile is required.");
  return Object.freeze({
    hp: profile.hp,
    maxHp: profile.hp,
    speed: profile.speed,
    plantDamage: profile.plantDamage,
    attackIntervalMs: profile.attackIntervalMs,
    widthScale: profile.widthScale,
    heightScale: profile.heightScale,
    incomingDamageMultiplier: profile.incomingDamageMultiplier ?? 1,
    maxMovementMultiplier: profile.maxMovementMultiplier ?? 1.85,
    tint: profile.tint || "#ffffff",
    reactionProfile: profile.reactionProfile || null
  });
}

export function selectWeightedStudioMonster(monsters, wave, randomInt) {
  if (!Array.isArray(monsters) || typeof randomInt !== "function") return null;
  const candidates = monsters.filter(monster => monster?.monsterProfile?.spawnWeight > 0 && monster.monsterProfile.firstWave <= wave);
  const total = candidates.reduce((sum, monster) => sum + monster.monsterProfile.spawnWeight, 0);
  if (!total || randomInt(1, 100) > Math.min(100, total)) return null;
  let roll = randomInt(1, total);
  for (const monster of candidates) {
    roll -= monster.monsterProfile.spawnWeight;
    if (roll <= 0) return monster;
  }
  return candidates[candidates.length - 1] || null;
}
