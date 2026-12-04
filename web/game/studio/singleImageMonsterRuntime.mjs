const STATUS_ALIASES = Object.freeze({
  fire: "burn",
  burning: "burn",
  ice: "freeze",
  shock: "electric-shock",
  electric: "electric-shock",
  toxin: "poison",
  blast: "explosion"
});

const STATUS_IDS = new Set(["burn", "freeze", "electric-shock", "poison", "explosion", "stun-stars"]);

export function resolveSingleImageMonsterMotionState(visualState) {
  return visualState === "hit" ? "hurt" : visualState;
}

// The Studio jump checkbox is authoritative. An authored jump timeline may
// customize a permitted jump, but must never silently re-enable a disabled one.
export function isSingleImageMonsterJumpEnabled(profile) {
  return Boolean(profile && profile.enabled !== false && profile.jump === true && profile.states?.jump !== false);
}

export function resolveSingleImageMonsterAuthoredMotion({
  eventMotion = null, resolvedVisualState = "idle", statusHasPriority = false,
  alive = true, now = 0, jumpEnabled = true
} = {}) {
  if (!eventMotion || !(Number(now) < Number(eventMotion.until))) return null;
  // A stale authored timeline must not animate a jump after the Studio toggle is disabled.
  if (eventMotion.state === "jump" && !jumpEnabled) return null;
  if (!alive) return resolvedVisualState === "death" && eventMotion.state === "death" ? eventMotion : null;
  if (!statusHasPriority) return eventMotion;
  return resolveSingleImageMonsterMotionState(eventMotion.state) === resolveSingleImageMonsterMotionState(resolvedVisualState)
    ? eventMotion
    : null;
}

export function resolveSingleImageMonsterStatus(effectIds) {
  const incoming = Array.isArray(effectIds) ? effectIds : [];
  const firstRecognized = incoming.find((id) =>
    ["fire", "burning", "ice", "shock", "electric", "toxin", "blast", ...STATUS_IDS].includes(id)
  );
  return STATUS_ALIASES[firstRecognized] || (STATUS_IDS.has(firstRecognized) ? firstRecognized : null);
}

export function resolveSingleImageMonsterVisualState({
  alive = true,
  freezeStage = 0,
  status = "",
  statusUntil = 0,
  hitUntil = 0,
  now = 0,
  isEating = false,
  isJumping = false,
  movementState = "idle"
} = {}) {
  // Death is terminal; lingering control/status timers must never mask it.
  if (!alive) return "death";
  if (Number(freezeStage) > 0) return "freeze";
  if (status && Number(now) < Number(statusUntil || 0)) return status;
  if (Number(hitUntil) > Number(now)) return "hit";
  if (isEating) return "attack";
  if (isJumping) return "jump";
  return ["walk", "run", "idle"].includes(movementState) ? movementState : "idle";
}

export function resolveSingleImageMonsterJumpStep({
  isJumping = false,
  cooldownMs = 0,
  elapsedMs = 0,
  durationMs = 560,
  deltaMs = 0,
  speedMultiplier = 1.12,
  visualHeight = 34,
  visualScale = 1,
  nextDurationMs = durationMs,
  nextCooldownMs = 2400,
  enabled = true
} = {}) {
  const finite = [cooldownMs, elapsedMs, durationMs, deltaMs, speedMultiplier, visualHeight, visualScale];
  if (typeof isJumping !== "boolean" || typeof enabled !== "boolean" ||
      !finite.every(Number.isFinite) || deltaMs < 0 || durationMs <= 0 ||
      speedMultiplier <= 0 || visualHeight < 0 || visualScale < 0) {
    throw new RangeError("INVALID_SINGLE_IMAGE_MONSTER_JUMP_STEP");
  }
  if (!enabled) return Object.freeze({
    isJumping: false, cooldownMs: Math.max(0, cooldownMs), elapsedMs: 0,
    durationMs, jumpOffset: 0, movementMultiplier: 1, jumpStarted: false, jumpLanded: false
  });
  let jumping = isJumping;
  let cooldown = Math.max(0, cooldownMs - deltaMs);
  let elapsed = elapsedMs;
  let currentDuration = durationMs;
  let jumpStarted = false;
  let jumpLanded = false;
  if (!jumping && cooldown <= 0) {
    if (!Number.isFinite(nextDurationMs) || nextDurationMs <= 0) {
      throw new RangeError("MISSING_SINGLE_IMAGE_MONSTER_JUMP_DURATION");
    }
    jumping = true;
    elapsed = 0;
    currentDuration = nextDurationMs;
    jumpStarted = true;
  }
  let jumpOffset = 0;
  let movementMultiplier = 1;
  if (jumping) {
    elapsed += deltaMs;
    const progress = Math.max(0, Math.min(1, elapsed / currentDuration));
    jumpOffset = -Math.sin(progress * Math.PI) * visualHeight * visualScale;
    movementMultiplier = speedMultiplier;
    if (progress >= 1) {
      jumping = false;
      elapsed = 0;
      if (!Number.isFinite(nextCooldownMs) || nextCooldownMs < 0) {
        throw new RangeError("MISSING_SINGLE_IMAGE_MONSTER_JUMP_COOLDOWN");
      }
      cooldown = nextCooldownMs;
      jumpLanded = true;
      jumpOffset = 0;
    }
  }
  return Object.freeze({
    isJumping: jumping, cooldownMs: cooldown, elapsedMs: elapsed,
    durationMs: currentDuration, jumpOffset, movementMultiplier, jumpStarted, jumpLanded
  });
}


const DEFAULT_JUMP_RANDOM_RANGES = Object.freeze({
  durationMinMs: 480,
  durationMaxMs: 640,
  cooldownMinMs: 1800,
  cooldownMaxMs: 3000
});

function resolveSafeIntegerRange(min, max, fallbackMin, fallbackMax) {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min) {
    return [fallbackMin, fallbackMax];
  }
  return [min, max];
}

export function resolveSingleImageMonsterJumpRandomRanges(profile = {}) {
  const source = profile && typeof profile === "object" ? profile : {};
  const [durationMinMs, durationMaxMs] = resolveSafeIntegerRange(
    source.jumpDurationMinMs, source.jumpDurationMaxMs,
    DEFAULT_JUMP_RANDOM_RANGES.durationMinMs, DEFAULT_JUMP_RANDOM_RANGES.durationMaxMs
  );
  const [cooldownMinMs, cooldownMaxMs] = resolveSafeIntegerRange(
    source.jumpResetCooldownMinMs, source.jumpResetCooldownMaxMs,
    DEFAULT_JUMP_RANDOM_RANGES.cooldownMinMs, DEFAULT_JUMP_RANDOM_RANGES.cooldownMaxMs
  );
  return Object.freeze({ durationMinMs, durationMaxMs, cooldownMinMs, cooldownMaxMs });
}
