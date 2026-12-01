const PRIORITY = Object.freeze({ idle: 0, walk: 10, run: 10, jump: 15, attack: 20, hit: 30, death: 40 });

function fallbackFor(state, available) {
  const candidates = state === "run" || state === "jump" ? ["walk", "idle"]
    : state === "walk" || state === "attack" || state === "hit" ? ["idle"]
    : [];
  return candidates.find((candidate) => available.has(candidate)) || null;
}

/**
 * Resolve a requested character pose without allowing locomotion or attacks
 * to overwrite impact/death poses. A non-looping action is allowed to finish.
 */
export function resolveCharacterAnimationState({
  requestedState,
  availableStates = [],
  currentState = "",
  currentPlaying = false,
  currentLoop = true,
  now = 0,
  hitUntil = 0,
  alive = true,
  attacking = false,
  moving = false
} = {}) {
  const available = new Set(Array.isArray(availableStates) ? availableStates : []);
  if (!available.size) return null;
  if (!alive || requestedState === "death" || currentState === "death") {
    return available.has("death") ? "death" : null;
  }

  if (available.has("hit") && (Number(hitUntil) > Number(now) ||
      (currentState === "hit" && currentPlaying && !currentLoop))) {
    return "hit";
  }

  if (available.has("attack") && (attacking || requestedState === "attack" ||
      (currentState === "attack" && currentPlaying && !currentLoop))) {
    return "attack";
  }

  let desired = moving
    ? (requestedState === "jump" && available.has("jump") ? "jump"
      : requestedState === "run" && available.has("run") ? "run" : "walk")
    : requestedState === "walk" || requestedState === "run" ? "idle" : requestedState;

  if (!available.has(desired)) desired = fallbackFor(desired, available);
  if (!desired && available.has("idle")) desired = "idle";
  if (!desired && available.has("walk")) desired = "walk";

  // Keep the explicit ordering centralized and deterministic if future states
  // are added to the resolver.
  if (currentState && currentPlaying && !currentLoop &&
      (PRIORITY[currentState] || 0) > (PRIORITY[desired] || 0) &&
      available.has(currentState)) return currentState;
  return desired;
}

/** Choose walk vs run from the authored movement speed and available sheets. */
export function resolveCharacterMovementState({ speed = 0, runThreshold = 18, availableStates = [] } = {}) {
  const available = new Set(Array.isArray(availableStates) ? availableStates : []);
  if (available.has("run") && Number(speed) >= Number(runThreshold)) return "run";
  if (available.has("walk")) return "walk";
  if (available.has("run")) return "run";
  return available.has("idle") ? "idle" : null;
}
