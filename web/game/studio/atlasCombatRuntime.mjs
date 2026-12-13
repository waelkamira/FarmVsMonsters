export const ATLAS_COMBAT_STATES = Object.freeze(["WALK", "ATTACK", "RECOVER", "HURT", "DEATH"]);

const COMBAT_FIELDS = new Set(["facing", "walkSpeed", "range", "damage", "hitFrame", "cooldownMs", "hurtImmunityMs"]);

function combatError(sourceName, field, reason) {
  const filename = typeof sourceName === "string" && sourceName.trim() ? sourceName.trim() + ": " : "";
  const error = new TypeError(filename + (field ? "combat." + field : "combat") + " " + reason);
  error.name = "AtlasCombatValidationError";
  error.code = "INVALID_COMBAT_CONFIG";
  return error;
}

export function validateAtlasCombat(metadata, { sourceName = "" } = {}) {
  const combat = metadata?.combat;
  if (!combat || typeof combat !== "object" || Array.isArray(combat)) {
    throw combatError(sourceName, "", "must be an object.");
  }
  if (combat.facing !== "left" && combat.facing !== "right") {
    throw combatError(sourceName, "facing", 'must be "left" or "right".');
  }

  for (const field of ["walkSpeed", "range", "damage"]) {
    if (typeof combat[field] !== "number" || !Number.isFinite(combat[field]) || combat[field] <= 0) {
      throw combatError(sourceName, field, "must be a finite number greater than 0.");
    }
  }
  if (!Number.isInteger(combat.hitFrame) || combat.hitFrame < 0) {
    throw combatError(sourceName, "hitFrame", "must be a non-negative integer sequence position.");
  }

  const attack = metadata.states?.attack;
  if (!Array.isArray(attack?.sequence) || attack.sequence.length === 0) {
    throw combatError(sourceName, "hitFrame", 'requires a non-empty states.attack.sequence.');
  }
  if (combat.hitFrame >= attack.sequence.length) {
    throw combatError(sourceName, "hitFrame", "must be within states.attack.sequence (0 to " + (attack.sequence.length - 1) + ").");
  }
  if (typeof metadata.fps !== "number" || !Number.isFinite(metadata.fps) || metadata.fps <= 0) {
    throw combatError(sourceName, "hitFrame", "requires a positive Atlas fps value.");
  }

  const cooldownMs = combat.cooldownMs ?? 2400;
  if (typeof cooldownMs !== "number" || !Number.isFinite(cooldownMs) || cooldownMs <= 0) {
    throw combatError(sourceName, "cooldownMs", "must be a finite number greater than 0.");
  }
  const hurtImmunityMs = combat.hurtImmunityMs ?? 500;
  if (typeof hurtImmunityMs !== "number" || !Number.isFinite(hurtImmunityMs) || hurtImmunityMs <= 0) {
    throw combatError(sourceName, "hurtImmunityMs", "must be a finite number greater than 0.");
  }

  return {
    facing: combat.facing,
    walkSpeed: combat.walkSpeed,
    range: combat.range,
    damage: combat.damage,
    hitFrame: combat.hitFrame,
    cooldownMs,
    hurtImmunityMs,
    fps: metadata.fps,
    attackSequenceLength: attack.sequence.length,
    unsupportedFields: Object.keys(combat).filter((field) => !COMBAT_FIELDS.has(field))
  };
}

export function createAtlasCombatState() {
  return {
    state: "WALK",
    stateElapsedMs: 0,
    cooldownRemainingMs: 0,
    hurtImmuneUntilMs: 0,
    attackId: 0,
    lockedTarget: null,
    hitFired: false
  };
}

export function selectAtlasCombatTarget({ plants, row, monsterLocalX, facing } = {}) {
  if (!Array.isArray(plants) || !Number.isInteger(row) || !Number.isFinite(monsterLocalX) ||
      (facing !== "left" && facing !== "right")) return null;
  const direction = facing === "right" ? 1 : -1;
  let nearest = null;
  let nearestDistance = Infinity;
  for (const candidate of plants) {
    if (!candidate?.plant?.alive || candidate.plant.row !== row || !Number.isFinite(candidate.localX)) continue;
    const centerDistance = (candidate.localX - monsterLocalX) * direction;
    if (centerDistance < 0) continue;
    const distance = Number.isFinite(candidate.combatDistance)
      ? candidate.combatDistance
      : centerDistance;
    if (distance >= nearestDistance) continue;
    nearest = candidate.plant;
    nearestDistance = distance;
  }
  return nearest;
}

export function registerAtlasCombatHurt(state, { nowMs, hurtImmunityMs }) {
  if (!state || state.state === "DEATH" || !Number.isFinite(nowMs) || !Number.isFinite(hurtImmunityMs)) {
    return { reacted: false, cancelledAttack: false };
  }
  if (nowMs < state.hurtImmuneUntilMs) return { reacted: false, cancelledAttack: false };
  state.hurtImmuneUntilMs = nowMs + hurtImmunityMs;
  if (state.state === "ATTACK" && state.hitFired) {
    return { reacted: false, cancelledAttack: false };
  }
  const cancelledAttack = state.state === "ATTACK";
  state.state = "HURT";
  state.stateElapsedMs = 0;
  state.lockedTarget = null;
  state.hitFired = false;
  return { reacted: true, cancelledAttack };
}

export function markAtlasCombatDeath(state) {
  if (!state) return;
  state.state = "DEATH";
  state.stateElapsedMs = 0;
  state.lockedTarget = null;
  state.hitFired = false;
}

function validFrameDurations(frameCount, durations) {
  if (Array.isArray(durations) && durations.length === frameCount &&
      durations.every((duration) => Number.isFinite(duration) && duration > 0)) {
    return durations;
  }
  return null;
}

function frameTimeAtPosition(position, fps, durations) {
  if (durations) return durations.slice(0, position).reduce((total, duration) => total + duration, 0);
  return position / fps * 1000;
}

function animationDuration(frameCount, fps, durations) {
  if (durations) return durations.reduce((total, duration) => total + duration, 0);
  return frameCount / fps * 1000;
}

function framePositionAtTime(elapsedMs, fps, frameCount, durations) {
  let elapsed = Math.max(0, elapsedMs);
  for (let position = 0; position < frameCount; position += 1) {
    const duration = durations?.[position] ?? 1000 / fps;
    if (elapsed < duration) return position;
    elapsed -= duration;
  }
  return Math.max(0, frameCount - 1);
}

export function advanceAtlasCombat(state, {
  config,
  deltaMs,
  target = null,
  distance = Infinity,
  attackFrameCount,
  attackFrameDurationsMs,
  hurtFrameCount = 1,
  hurtFrameDurationsMs,
  canMove = true,
  canAttack = true,
  targetIsAlive = (candidate) => Boolean(candidate?.alive)
} = {}) {
  if (!state || !config || !Number.isFinite(deltaMs) || deltaMs < 0) {
    throw new TypeError("Atlas combat update requires state, config, and a non-negative deltaMs.");
  }
  const events = [];
  let movement = 0;
  const sequenceLength = Number.isInteger(attackFrameCount) && attackFrameCount > 0
    ? attackFrameCount
    : config.attackSequenceLength;
  const attackDurations = validFrameDurations(sequenceLength, attackFrameDurationsMs);
  const validHurtDurations = validFrameDurations(hurtFrameCount, hurtFrameDurationsMs);
  if (state.state === "DEATH") return { state: state.state, events, movement };

  // Match the standard zombie loop: a defeated target immediately releases
  // the attacker to select the next living target on the next combat update.
  if (state.state === "ATTACK" && !targetIsAlive(state.lockedTarget)) {
    state.state = state.cooldownRemainingMs > 0 ? "RECOVER" : "WALK";
    state.stateElapsedMs = 0;
    state.lockedTarget = null;
    state.hitFired = false;
    events.push({ type: "target-defeated", attackId: state.attackId });
  }

  if (state.state === "WALK") {
    state.cooldownRemainingMs = Math.max(0, state.cooldownRemainingMs - deltaMs);
    if (canAttack && target && targetIsAlive(target) && Number.isFinite(distance) &&
        distance <= config.range && state.cooldownRemainingMs === 0) {
      state.state = "ATTACK";
      state.stateElapsedMs = 0;
      state.attackId += 1;
      state.lockedTarget = target;
      state.hitFired = false;
      state.cooldownRemainingMs = config.cooldownMs;
      events.push({ type: "attack-start", attackId: state.attackId, target });
      if (config.hitFrame === 0) {
        state.hitFired = true;
        if (targetIsAlive(target)) events.push({ type: "hit", attackId: state.attackId, target });
      }
    } else if (canMove && distance > config.range) {
      const direction = config.facing === "right" ? 1 : -1;
      const requestedMovement = config.walkSpeed * deltaMs / 1000;
      movement = direction * (target
        ? Math.min(requestedMovement, Math.max(0, distance - config.range))
        : requestedMovement);
    }
  } else if (state.state === "ATTACK") {
    state.stateElapsedMs += deltaMs;
    state.cooldownRemainingMs = Math.max(0, state.cooldownRemainingMs - deltaMs);
    const hitAtMs = frameTimeAtPosition(config.hitFrame, config.fps, attackDurations);
    if (!state.hitFired && state.stateElapsedMs >= hitAtMs) {
      state.hitFired = true;
      if (targetIsAlive(state.lockedTarget)) {
        events.push({ type: "hit", attackId: state.attackId, target: state.lockedTarget });
      }
    }
    const attackDurationMs = animationDuration(sequenceLength, config.fps, attackDurations);
    if (Number.isFinite(attackDurationMs) && state.stateElapsedMs >= attackDurationMs) {
      state.state = state.cooldownRemainingMs > 0 ? "RECOVER" : "WALK";
      state.stateElapsedMs = 0;
      state.lockedTarget = null;
      state.hitFired = false;
      events.push({ type: "attack-complete", attackId: state.attackId });
    }
  } else if (state.state === "RECOVER") {
    state.cooldownRemainingMs = Math.max(0, state.cooldownRemainingMs - deltaMs);
    if (state.cooldownRemainingMs === 0) {
      state.state = "WALK";
      state.stateElapsedMs = 0;
      state.lockedTarget = null;
      events.push({ type: "recover-complete", attackId: state.attackId });
    }
  } else if (state.state === "HURT") {
    state.stateElapsedMs += deltaMs;
    const safeHurtFrameCount = Math.max(1, hurtFrameCount);
    const hurtDurationMs = animationDuration(
      safeHurtFrameCount,
      config.fps,
      validHurtDurations
    );
    if (state.stateElapsedMs >= hurtDurationMs) {
      state.state = "WALK";
      state.stateElapsedMs = 0;
      events.push({ type: "hurt-complete" });
    }
  }

  return { state: state.state, events, movement };
}

export function getAtlasCombatDebugState(state, config, animationFrameCount, attackFrameDurationsMs) {
  if (!state || !config) return null;
  const frameCount = Math.max(1, Number(animationFrameCount) || config.attackSequenceLength || 1);
  const durations = validFrameDurations(frameCount, attackFrameDurationsMs);
  const framePosition = state.state === "ATTACK"
    ? framePositionAtTime(state.stateElapsedMs, config.fps, frameCount, durations)
    : null;
  return {
    state: state.state,
    lockedTarget: state.lockedTarget?.combatId || state.lockedTarget?.id || null,
    cooldownRemainingMs: Math.round(state.cooldownRemainingMs),
    hitFrame: config.hitFrame,
    hitTimeMs: frameTimeAtPosition(config.hitFrame, config.fps, durations),
    currentFramePosition: framePosition,
    attackFrameCount: frameCount,
    attackId: state.attackId
  };
}
