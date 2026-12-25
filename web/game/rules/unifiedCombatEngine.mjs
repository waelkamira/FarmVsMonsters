export const UNIFIED_COMBAT_ENGINE_VERSION = 1;

const RANGE_TYPES = new Set(["close", "medium", "long", "global"]);
const MEANS_TYPES = new Set(["bite", "strike", "tool", "projectile", "energy", "wave"]);
const INTERRUPT_POLICIES = new Set(["windup_only", "always", "never"]);
const MOVEMENT_POLICIES = new Set(["advance", "hold", "wait"]);

function fail(field, reason) {
  const error = new TypeError("Invalid unified combat config: " + field + " " + reason);
  error.code = "INVALID_UNIFIED_COMBAT_CONFIG";
  throw error;
}

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function frameOffsetMs(frame, startFrame, fps, playbackRate) {
  return ((frame - startFrame) / (fps * playbackRate)) * 1000;
}

export function validateUnifiedClipFps({ fps, actualFps, tolerance = 0 } = {}) {
  if (!finite(fps) || fps <= 0 || !finite(actualFps) || actualFps <= 0 ||
      !finite(tolerance) || tolerance < 0) {
    throw new RangeError("INVALID_UNIFIED_CLIP_FPS");
  }
  if (Math.abs(fps - actualFps) > tolerance) {
    const error = new RangeError("UNIFIED_CLIP_FPS_MISMATCH");
    error.code = "UNIFIED_CLIP_FPS_MISMATCH";
    throw error;
  }
  return true;
}

export function mapUnifiedSourceFrame(clipFrame, sourceOffsetFrame = 0) {
  if (!Number.isInteger(clipFrame) || clipFrame < 1 ||
      !Number.isInteger(sourceOffsetFrame) || sourceOffsetFrame < 0) {
    throw new RangeError("INVALID_UNIFIED_SOURCE_FRAME");
  }
  return clipFrame + sourceOffsetFrame;
}

export function getUnifiedAttackTiming(attack) {
  if (!attack?.clip || !finite(attack.clip.fps) || attack.clip.fps <= 0 ||
      !finite(attack.playbackRate) || attack.playbackRate <= 0) {
    throw new RangeError("INVALID_UNIFIED_ATTACK_TIMING");
  }
  return Object.freeze({
    releaseOffsetMs: frameOffsetMs(
      attack.clip.releaseFrame, attack.clip.startFrame, attack.clip.fps, attack.playbackRate
    ),
    reloadDoneOffsetMs: Number.isInteger(attack.clip.reloadDoneFrame)
      ? frameOffsetMs(attack.clip.reloadDoneFrame, attack.clip.startFrame, attack.clip.fps, attack.playbackRate)
      : null,
    durationMs: attackDurationMs(attack)
  });
}

function attackDurationMs(attack) {
  const clip = attack.clip;
  return ((clip.endFrame - clip.startFrame + 1) / (clip.fps * attack.playbackRate)) * 1000;
}

function resolveHurtDurationMs(profile) {
  const clip = profile.clips?.states?.hurt;
  const fps = profile.clips?.fps;
  if (!clip || !Number.isInteger(clip.startFrame) || !Number.isInteger(clip.endFrame) ||
      clip.startFrame < 1 || clip.endFrame < clip.startFrame || !finite(fps) || fps <= 0) {
    return null;
  }
  return ((clip.endFrame - clip.startFrame + 1) / fps) * 1000;
}

function compareIds(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function validateUnifiedCombatProfile(profile) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) fail("profile", "must be an object.");
  if (typeof profile.id !== "string" || !profile.id.trim()) fail("id", "must be a non-empty string.");
  if (!["plant", "monster"].includes(profile.kind)) fail("kind", 'must be "plant" or "monster".');

  if (!profile.targeting || typeof profile.targeting !== "object" || Array.isArray(profile.targeting)) {
    fail("targeting", "must be an object.");
  }
  if (profile.targeting.blockersOnly !== undefined && typeof profile.targeting.blockersOnly !== "boolean") {
    fail("targeting.blockersOnly", "must be boolean when provided.");
  }
  const collision = profile.collision;
  if (!collision || !finite(collision.widthPct) || collision.widthPct <= 0 ||
      !finite(collision.offsetXPct)) {
    fail("collision", "requires positive widthPct and finite offsetXPct.");
  }

  if (!profile.movement || typeof profile.movement !== "object") fail("movement", "must be an object.");
  for (const field of ["onNoTarget", "onOutOfRange", "onAllOnCooldown"]) {
    if (!MOVEMENT_POLICIES.has(profile.movement[field])) {
      fail("movement." + field, "must be advance, hold, or wait.");
    }
  }
  if (typeof profile.movement.canMove !== "boolean") fail("movement.canMove", "must be boolean.");
  if (typeof profile.movement.stopWhenAttacking !== "boolean") {
    fail("movement.stopWhenAttacking", "must be boolean.");
  }
  if (typeof profile.movement.resumeAfterTargetLost !== "boolean") {
    fail("movement.resumeAfterTargetLost", "must be boolean.");
  }
  if (profile.movement.walkSpeed !== undefined && (!finite(profile.movement.walkSpeed) || profile.movement.walkSpeed < 0)) {
    fail("movement.walkSpeed", "must be a non-negative number when provided.");
  }
  if (profile.movement.speedLevel !== undefined &&
      (!Number.isInteger(profile.movement.speedLevel) || profile.movement.speedLevel < 1 || profile.movement.speedLevel > 10)) {
    fail("movement.speedLevel", "must be an integer from 1 to 10.");
  }

  if (profile.globalCooldownMs !== undefined &&
      (!finite(profile.globalCooldownMs) || profile.globalCooldownMs < 0)) {
    fail("globalCooldownMs", "must be non-negative when provided.");
  }
  if (!profile.clips || !finite(profile.clips.fps) || profile.clips.fps <= 0) {
    fail("clips.fps", "must contain the positive frame rate for character state clips.");
  }
  if (profile.clips.actualFps !== undefined) {
    try {
      validateUnifiedClipFps({ fps: profile.clips.fps, actualFps: profile.clips.actualFps });
    } catch {
      fail("clips.fps", "must match the actual state-video frame rate.");
    }
  }
  if (profile.clips.stateSource !== undefined && profile.clips.stateSource !== null &&
      (typeof profile.clips.stateSource !== "string" || !profile.clips.stateSource.trim())) {
    fail("clips.stateSource", "must be a non-empty attack id or null.");
  }
  if (profile.clips.file !== undefined && typeof profile.clips.file !== "string") {
    fail("clips.file", "must be a string when provided; Atlas animations do not require a video file.");
  }
  for (const stateId of ["idle_or_walk", "hurt", "death"]) {
    const stateClip = profile.clips.states?.[stateId];
    if (!stateClip || !Number.isInteger(stateClip.startFrame) ||
        !Number.isInteger(stateClip.endFrame) || stateClip.startFrame < 1 ||
        stateClip.endFrame < stateClip.startFrame) {
      fail("clips.states." + stateId, "must define an inclusive 1-based frame range.");
    }
  }
  if (!Array.isArray(profile.attacks)) fail("attacks", "must be an array.");

  const ids = new Set();
  for (let index = 0; index < profile.attacks.length; index += 1) {
    const attack = profile.attacks[index];
    const prefix = "attacks[" + index + "].";
    if (!attack || typeof attack !== "object" || Array.isArray(attack)) fail(prefix.slice(0, -1), "must be an object.");
    if (typeof attack.id !== "string" || !attack.id.trim() || ids.has(attack.id)) fail(prefix + "id", "must be a unique non-empty string.");
    ids.add(attack.id);
    if (attack.enabled !== undefined && typeof attack.enabled !== "boolean") fail(prefix + "enabled", "must be boolean.");
    if (!RANGE_TYPES.has(attack.range)) fail(prefix + "range", "must be a supported range type.");
    if (!MEANS_TYPES.has(attack.means)) fail(prefix + "means", "must be a supported means type.");
    if (attack.rangeStage !== undefined &&
        (!Number.isInteger(attack.rangeStage) || attack.rangeStage < 1 || attack.rangeStage > 8)) {
      fail(prefix + "rangeStage", "must be an integer from 1 to 8.");
    }
    if (!finite(attack.minRange) || attack.minRange < 0 ||
        !finite(attack.maxRange) || attack.maxRange <= attack.minRange) {
      fail(prefix + "minRange/maxRange", "must define a non-empty non-negative half-open range.");
    }
    if (!finite(attack.rangeHysteresis) || attack.rangeHysteresis < 1) fail(prefix + "rangeHysteresis", "must be at least 1.");
    if (!finite(attack.priority)) fail(prefix + "priority", "must be finite.");
    if (!finite(attack.damage) || attack.damage < 0) fail(prefix + "damage", "must be non-negative.");
    if (!finite(attack.cooldownMs) || attack.cooldownMs < 0) fail(prefix + "cooldownMs", "must be non-negative.");
    if (!finite(attack.playbackRate) || attack.playbackRate <= 0) fail(prefix + "playbackRate", "must be positive.");
    if (!INTERRUPT_POLICIES.has(attack.interruptible)) fail(prefix + "interruptible", "must be windup_only, always, or never.");

    const clip = attack.clip;
    if (!clip || (clip.file !== undefined && typeof clip.file !== "string") ||
        !finite(clip.fps) || clip.fps <= 0 ||
        !Number.isInteger(clip.startFrame) || !Number.isInteger(clip.endFrame) ||
        clip.startFrame < 1 || clip.endFrame < clip.startFrame) {
      fail(prefix + "clip", "requires positive fps and an inclusive 1-based frame range; Atlas-native clips need no video file.");
    }
    if (clip.actualFps !== undefined) {
      try {
        validateUnifiedClipFps({ fps: clip.fps, actualFps: clip.actualFps });
      } catch {
        fail(prefix + "clip.fps", "must match the actual attack-video frame rate.");
      }
    }
    if (clip.sourceOffsetFrame !== undefined &&
        (!Number.isInteger(clip.sourceOffsetFrame) || clip.sourceOffsetFrame < 0)) {
      fail(prefix + "clip.sourceOffsetFrame", "must be a non-negative integer.");
    }
    if (clip.clipSeconds !== undefined && (!finite(clip.clipSeconds) || clip.clipSeconds <= 0)) {
      fail(prefix + "clip.clipSeconds", "must be positive when provided.");
    }
    if (!Number.isInteger(clip.releaseFrame) ||
        clip.releaseFrame < clip.startFrame || clip.releaseFrame > clip.endFrame) {
      fail(prefix + "clip.releaseFrame", "must be within the inclusive clip range.");
    }
    if (clip.windupEndFrame !== undefined &&
        (!Number.isInteger(clip.windupEndFrame) ||
         clip.windupEndFrame < clip.startFrame || clip.windupEndFrame > clip.releaseFrame)) {
      fail(prefix + "clip.windupEndFrame", "must be within the clip and no later than releaseFrame.");
    }
    for (const [field, point] of [["spawnPointPct", attack.spawnPointPct]]) {
      if (!point || !finite(point.x) || !finite(point.y) ||
          point.x < 0 || point.x > 100 || point.y < 0 || point.y > 100) {
        fail(prefix + field, "must contain x and y percentages from 0 to 100.");
      }
    }
    const hitArea = attack.hitAreaPct;
    if (!hitArea || ![hitArea.x, hitArea.y, hitArea.w, hitArea.h].every(finite) ||
        hitArea.x < 0 || hitArea.y < 0 || hitArea.w <= 0 || hitArea.h <= 0 ||
        hitArea.x + hitArea.w > 100 || hitArea.y + hitArea.h > 100) {
      fail(prefix + "hitAreaPct", "must be a valid rectangle within the full frame.");
    }
    if (attack.maxTargets !== undefined &&
        (!Number.isInteger(attack.maxTargets) || attack.maxTargets < 1)) {
      fail(prefix + "maxTargets", "must be a positive integer.");
    }
    if (attack.pierce !== undefined &&
        (!Number.isInteger(attack.pierce) || attack.pierce < 0)) {
      fail(prefix + "pierce", "must be a non-negative integer.");
    }
    if (attack.effects !== undefined && !Array.isArray(attack.effects)) {
      fail(prefix + "effects", "must be an array.");
    }
    if (attack.means === "projectile") {
      if (!attack.projectile || typeof attack.projectile !== "object" || Array.isArray(attack.projectile)) {
        fail(prefix + "projectile", "is required when means is projectile.");
      }
    }
    if (clip.reloadDoneFrame !== undefined &&
        (!Number.isInteger(clip.reloadDoneFrame) ||
         clip.reloadDoneFrame < clip.releaseFrame || clip.reloadDoneFrame > clip.endFrame)) {
      fail(prefix + "clip.reloadDoneFrame", "must be at or after releaseFrame and within the clip.");
    }
    if (attack.targeting !== undefined && attack.targeting !== null &&
        (typeof attack.targeting !== "object" || Array.isArray(attack.targeting))) {
      fail(prefix + "targeting", "must be an object when provided.");
    }
  }
  if (profile.clips.stateSource != null) {
    const sourceAttack = profile.attacks.find((attack) => attack.id === profile.clips.stateSource);
    if (!sourceAttack) {
      fail("clips.stateSource", "must reference an attack id in this character profile.");
    }
    if (profile.clips.fps !== sourceAttack.clip.fps) {
      fail("clips.fps", "must match the FPS of the attack selected by stateSource.");
    }
    if (profile.clips.file !== undefined && profile.clips.file !== sourceAttack.clip.file) {
      fail("clips.file", "must match the video file selected by stateSource.");
    }
  }
  return true;
}

export function resolveUnifiedTargeting(profile, attack) {
  if (!profile || !profile.targeting || typeof profile.targeting !== "object") {
    throw new TypeError("A character targeting object is required.");
  }
  if (attack?.targeting != null) {
    if (typeof attack.targeting !== "object" || Array.isArray(attack.targeting)) {
      throw new TypeError("Attack targeting override must be an object.");
    }
    return attack.targeting;
  }
  return profile.targeting;
}

export function createUnifiedCombatState({ fixedStepMs = 1 } = {}) {
  if (!Number.isInteger(fixedStepMs) || fixedStepMs < 1) {
    throw new RangeError("fixedStepMs must be a positive integer.");
  }
  return {
    fixedStepMs,
    accumulatorMs: 0,
    timeMs: 0,
    phase: "idle",
    attackSequence: 0,
    currentAttack: null,
    lockedTarget: null,
    attackElapsedMs: 0,
    releaseProcessed: false,
    pendingHurt: false,
    ammoLoaded: true,
    projectileSpawned: false,
    pendingIncomingHit: false,
    pendingDeath: false,
    hurtElapsedMs: 0,
    attackReadyAt: Object.create(null),
    globalReadyAt: 0,
    lastSelectedAttackId: null,
    holdAfterTargetLoss: false,
    dead: false
  };
}

export function resolveUnifiedCollisionBounds({ frameWidthPx, scale, collision } = {}) {
  if (!finite(frameWidthPx) || frameWidthPx <= 0 || !finite(scale) || scale <= 0 ||
      !collision || !finite(collision.widthPct) || collision.widthPct <= 0 ||
      !finite(collision.offsetXPct)) {
    throw new RangeError("INVALID_UNIFIED_COLLISION_BOUNDS");
  }
  return Object.freeze({
    widthPx: frameWidthPx * collision.widthPct / 100 * scale,
    offsetXPx: frameWidthPx * collision.offsetXPct / 100 * scale
  });
}

export function resolveUnifiedHitAreaBounds({
  frameWidthPx, frameHeightPx, scaleX, scaleY, hitAreaPct
} = {}) {
  if (!finite(frameWidthPx) || frameWidthPx <= 0 ||
      !finite(frameHeightPx) || frameHeightPx <= 0 ||
      !finite(scaleX) || scaleX <= 0 || !finite(scaleY) || scaleY <= 0 ||
      !hitAreaPct || ![hitAreaPct.x, hitAreaPct.y, hitAreaPct.w, hitAreaPct.h].every(finite) ||
      hitAreaPct.x < 0 || hitAreaPct.y < 0 || hitAreaPct.w <= 0 || hitAreaPct.h <= 0 ||
      hitAreaPct.x + hitAreaPct.w > 100 || hitAreaPct.y + hitAreaPct.h > 100) {
    throw new RangeError("INVALID_UNIFIED_HIT_AREA");
  }
  return Object.freeze({
    x: frameWidthPx * hitAreaPct.x / 100 * scaleX,
    y: frameHeightPx * hitAreaPct.y / 100 * scaleY,
    widthPx: frameWidthPx * hitAreaPct.w / 100 * scaleX,
    heightPx: frameHeightPx * hitAreaPct.h / 100 * scaleY
  });
}

export function resolveUnifiedAttackRangePx(attack, cellSizePx) {
  if (!attack || !finite(attack.maxRange) || attack.maxRange <= 0) {
    throw new RangeError("INVALID_UNIFIED_ATTACK_RANGE");
  }
  const stage = attack.rangeStage;
  if (stage === undefined || stage === null) return attack.maxRange;
  if (!Number.isInteger(stage) || stage < 1 || stage > 8 ||
      !finite(cellSizePx) || cellSizePx <= 0) {
    throw new RangeError("INVALID_UNIFIED_ATTACK_RANGE_STAGE");
  }
  // Stage 1 is strict same-cell contact. Stages 2–8 allow one through
  // seven completely empty cells between the occupied monster/plant cells.
  return stage === 1 ? 1 : stage * cellSizePx + 1;
}

export function resolveUnifiedGridAttackRangeUnits(attack) {
  const stage = attack?.rangeStage;
  if (!Number.isInteger(stage) || stage < 1 || stage > 8) {
    throw new RangeError("INVALID_UNIFIED_ATTACK_RANGE_STAGE");
  }
  // Stage 1 is exact same-cell contact; stage 2 spans one empty cell, etc.
  // These units are logical grid-column deltas, not pixels.
  return stage === 1 ? 0.5 : stage;
}

export function resolveUnifiedTargetBodyBounds({ characterBounds, centerX, scaleX = 1, fallbackBounds } = {}) {
  const fallback = fallbackBounds && {
    centerX: fallbackBounds.centerX,
    width: fallbackBounds.width,
    centerY: fallbackBounds.centerY,
    height: fallbackBounds.height
  };
  if (!characterBounds || !finite(characterBounds.width) || characterBounds.width <= 0 ||
      !finite(centerX) || !finite(scaleX) || scaleX === 0) {
    return fallback;
  }
  return {
    centerX,
    width: characterBounds.width * Math.abs(scaleX),
    centerY: fallback?.centerY,
    height: fallback?.height
  };
}

export function resolveUnifiedGridCellDistance({ attackerColumn, targetColumn, cellSizePx } = {}) {
  if (!Number.isInteger(attackerColumn) || !Number.isInteger(targetColumn) ||
      !finite(cellSizePx) || cellSizePx <= 0) {
    throw new RangeError("INVALID_UNIFIED_GRID_CELL_DISTANCE");
  }
  // Stage 1 (zero) is the same grid cell; each additional stage permits
  // exactly one more column of separation.
  return Math.abs(attackerColumn - targetColumn) * cellSizePx;
}

export function resolveUnifiedEdgeDistance({
  attackerX, targetX, attackerWidthPx, targetWidthPx,
  attackerOffsetXPx = 0, targetOffsetXPx = 0
} = {}) {
  if (![attackerX, targetX, attackerWidthPx, targetWidthPx,
    attackerOffsetXPx, targetOffsetXPx].every(finite) ||
      attackerWidthPx < 0 || targetWidthPx < 0) {
    throw new RangeError("INVALID_UNIFIED_EDGE_DISTANCE");
  }
  const attackerCenterX = attackerX + attackerOffsetXPx;
  const targetCenterX = targetX + targetOffsetXPx;
  const centerDistance = Math.abs(targetCenterX - attackerCenterX);
  return Math.max(0, centerDistance - attackerWidthPx / 2 - targetWidthPx / 2);
}

export function mirrorUnifiedCollision(collision) {
  if (!collision || !finite(collision.offsetXPct)) {
    throw new TypeError("collision.offsetXPct must be finite.");
  }
  return { ...collision, offsetXPct: -collision.offsetXPct };
}

export function mirrorUnifiedAttackGeometry(attack) {
  if (!attack || typeof attack !== "object") throw new TypeError("attack must be an object.");
  const mirrored = { ...attack };
  if (attack.spawnPointPct) {
    mirrored.spawnPointPct = { ...attack.spawnPointPct, x: 100 - attack.spawnPointPct.x };
  }
  if (attack.hitAreaPct) {
    mirrored.hitAreaPct = {
      ...attack.hitAreaPct,
      x: 100 - attack.hitAreaPct.x - attack.hitAreaPct.w
    };
  }
  return mirrored;
}

function targetIsValid(target, predicate) {
  return Boolean(target && predicate(target));
}

function resolveDistance(target, fallbackDistance, getDistanceToTarget) {
  if (typeof getDistanceToTarget === "function") return getDistanceToTarget(target);
  return target ? fallbackDistance : Infinity;
}

function withinRange(attack, distance, useHysteresis = false) {
  if (!finite(distance)) return false;
  // A selected grid-cell range is an explicit gameplay contract, not a hint.
  // Hysteresis is retained only for legacy pixel-range attacks; applying it to
  // authored stages can make a zero-empty-cell contact attack reach across a gap.
  const hasAuthoredRangeStage = Number.isInteger(attack.rangeStage) &&
    attack.rangeStage >= 1 && attack.rangeStage <= 8;
  const factor = useHysteresis && !hasAuthoredRangeStage ? attack.rangeHysteresis : 1;
  const maxDistance = attack.maxRange * factor;
  // Include the exact authored boundary so movement can stop without deadlocking.
  return distance >= attack.minRange / factor && distance <= maxDistance;
}

function getInRangeAttacks(state, profile, distance) {
  return profile.attacks.filter((attack) => attack.enabled !== false &&
    (withinRange(attack, distance) ||
     (attack.id === state.lastSelectedAttackId && withinRange(attack, distance, true))));
}

function selectAttack(state, candidates) {
  const ready = candidates.filter((attack) =>
    (state.attackReadyAt[attack.id] ?? 0) <= state.timeMs);
  return ready.sort((a, b) => b.priority - a.priority ||
    Math.max(0, (state.attackReadyAt[a.id] ?? 0) - state.timeMs) -
      Math.max(0, (state.attackReadyAt[b.id] ?? 0) - state.timeMs) ||
    compareIds(a.id, b.id))[0] ?? null;
}

function movementDirective(profile, field) {
  if (profile.movement.canMove !== true) return "hold";
  return profile.movement[field];
}

function beginAttack(state, attack, target) {
  state.phase = "attacking";
  state.attackSequence += 1;
  state.currentAttack = attack;
  state.lockedTarget = target;
  state.attackElapsedMs = 0;
  state.releaseProcessed = false;
  state.pendingHurt = false;
  state.projectileSpawned = false;
  state.lastSelectedAttackId = attack.id;
  return {
    type: "attack-start",
    sequence: state.attackSequence,
    attackId: attack.id,
    target
  };
}

function beginHurt(state, events, reason) {
  const attackId = state.currentAttack?.id ?? null;
  state.phase = "hurt";
  state.hurtElapsedMs = 0;
  state.currentAttack = null;
  state.lockedTarget = null;
  state.attackElapsedMs = 0;
  state.releaseProcessed = false;
  state.pendingHurt = false;
  state.projectileSpawned = false;
  events.push({ type: "hurt-start", attackId, reason });
}

function releaseAttack(state, profile, events, targetIsAlive, getDistanceToTarget, fallbackDistance) {
  const attack = state.currentAttack;
  const target = state.lockedTarget;
  state.releaseProcessed = true;
  const distance = resolveDistance(target, fallbackDistance, getDistanceToTarget);
  if (!targetIsValid(target, targetIsAlive) || !withinRange(attack, distance)) {
    events.push({ type: "attack-missed", sequence: state.attackSequence, attackId: attack.id, target });
    return false;
  }
  events.push({
    type: attack.means === "projectile" ? "projectile-spawn" : "direct-attack-release",
    sequence: state.attackSequence,
    attackId: attack.id,
    target,
    attackConfig: attack,
    targeting: resolveUnifiedTargeting(profile, attack),
    damage: attack.damage,
    damageType: attack.damageType ?? null,
    spawnPointPct: attack.spawnPointPct ?? null,
    hitAreaPct: attack.hitAreaPct ?? null,
    projectile: attack.means === "projectile" ? attack.projectile : null,
    maxTargets: attack.maxTargets ?? null,
    pierce: attack.pierce ?? null,
    effects: attack.effects ?? []
  });
  return attack.means === "projectile";
}

function processAttackTick(state, profile, events, targetIsAlive, getDistanceToTarget, fallbackDistance, incomingHit) {
  const attack = state.currentAttack;
  const clip = attack.clip;
  state.attackElapsedMs += state.fixedStepMs;
  const releaseAtMs = frameOffsetMs(clip.releaseFrame, clip.startFrame, clip.fps, attack.playbackRate);
  const clipEndAtMs = attackDurationMs(attack);
  const reloadAtMs = Number.isInteger(clip.reloadDoneFrame)
    ? frameOffsetMs(clip.reloadDoneFrame, clip.startFrame, clip.fps, attack.playbackRate)
    : attack.means === "projectile" ? clipEndAtMs : null;
  const windupEndAtMs = Number.isInteger(clip.windupEndFrame)
    ? frameOffsetMs(clip.windupEndFrame, clip.startFrame, clip.fps, attack.playbackRate)
    : releaseAtMs;

  // Process frame-scheduled release cues before input events on the same fixed tick.
  // This makes a hit on the release boundary observe the post-release ammo state.
  if (!state.releaseProcessed && state.attackElapsedMs >= releaseAtMs) {
    const projectileSpawned = releaseAttack(
      state, profile, events, targetIsAlive, getDistanceToTarget, fallbackDistance
    );
    if (projectileSpawned) {
      state.projectileSpawned = true;
      state.ammoLoaded = false;
    }
  }

  if (state.projectileSpawned && reloadAtMs !== null &&
      state.attackElapsedMs >= reloadAtMs) {
    state.ammoLoaded = true;
  }

  if (incomingHit && attack.interruptible !== "never") {
    const interruptibleNow = attack.interruptible === "always" ||
      (attack.interruptible === "windup_only" && state.attackElapsedMs < windupEndAtMs);
    if (interruptibleNow) {
      const ammoLocked = attack.means === "projectile" &&
        state.projectileSpawned && !state.ammoLoaded;
      if (ammoLocked) {
        if (!state.pendingHurt) events.push({ type: "hurt-deferred", attackId: attack.id });
        state.pendingHurt = true;
      } else {
        beginHurt(state, events, "incoming-hit");
        return;
      }
    }
  }

  if (state.pendingHurt && state.ammoLoaded) {
    beginHurt(state, events, "deferred-incoming-hit");
    return;
  }

  if (state.attackElapsedMs >= clipEndAtMs) {
    state.phase = "idle";
    state.attackReadyAt[attack.id] = state.timeMs + attack.cooldownMs;
    state.globalReadyAt = state.timeMs + (profile.globalCooldownMs ?? 0);
    state.currentAttack = null;
    state.lockedTarget = null;
    state.attackElapsedMs = 0;
    state.releaseProcessed = false;
    events.push({ type: "attack-complete", sequence: state.attackSequence, attackId: attack.id });
  }
}

function processTick(state, input, events) {
  const {
    profile, target, distance, targetIsAlive, getDistanceToTarget,
    attackerAlive, incomingHit, hurtDurationMs
  } = input;
  state.timeMs += state.fixedStepMs;

  if (attackerAlive === false) {
    if (!state.dead) {
      const cancelledAttackId = state.currentAttack?.id ?? null;
      state.dead = true;
      state.phase = "dead";
      state.currentAttack = null;
      state.lockedTarget = null;
      state.pendingHurt = false;
      state.projectileSpawned = false;
      state.pendingIncomingHit = false;
      state.pendingDeath = false;
      state.releaseProcessed = false;
      state.attackElapsedMs = 0;
      events.push({ type: "death", cancelledAttackId });
    }
    return "hold";
  }
  if (state.dead || state.phase === "dead") return "hold";

  if (state.phase === "attacking") {
    if (!targetIsValid(state.lockedTarget, targetIsAlive)) state.holdAfterTargetLoss = true;
    processAttackTick(state, profile, events, targetIsAlive, getDistanceToTarget, distance, incomingHit);
    return profile.movement.canMove && profile.movement.stopWhenAttacking === false
      ? "advance"
      : "hold";
  }

  if (state.phase === "hurt") {
    state.hurtElapsedMs += state.fixedStepMs;
    if (state.hurtElapsedMs >= hurtDurationMs) {
      state.phase = "idle";
      state.hurtElapsedMs = 0;
      events.push({ type: "hurt-complete" });
    }
    return "hold";
  }

  if (incomingHit) {
    beginHurt(state, events, "incoming-hit");
    return "hold";
  }

  if (!targetIsValid(target, targetIsAlive)) {
    if (state.holdAfterTargetLoss && profile.movement.resumeAfterTargetLost === false) return "hold";
    state.holdAfterTargetLoss = false;
    return movementDirective(profile, "onNoTarget");
  }
  state.holdAfterTargetLoss = false;
  if (!finite(distance)) return movementDirective(profile, "onOutOfRange");

  const inRange = getInRangeAttacks(state, profile, distance);
  if (inRange.length === 0) return movementDirective(profile, "onOutOfRange");

  const selected = selectAttack(state, inRange);
  // Multi-attack profiles are independent slots: each attackReadyAt timestamp
  // governs its own cadence. A shared global cooldown must not serialize them.
  if (!selected || (profile.attacks.length <= 1 && state.globalReadyAt > state.timeMs)) {
    return movementDirective(profile, "onAllOnCooldown");
  }
  events.push(beginAttack(state, selected, target));
  return profile.movement.canMove && profile.movement.stopWhenAttacking === false
    ? "advance"
    : "hold";
}

export function advanceUnifiedCombat(state, {
  profile,
  deltaMs,
  target = null,
  distance = Infinity,
  getDistanceToTarget,
  targetIsAlive = (candidate) => candidate?.alive !== false,
  attackerAlive = true,
  incomingHit = false,
  hurtDurationMs
} = {}) {
  if (!state || !profile || !finite(deltaMs) || deltaMs < 0) {
    throw new TypeError("advanceUnifiedCombat requires state, profile, and non-negative deltaMs.");
  }
  validateUnifiedCombatProfile(profile);
  const resolvedHurtDurationMs = finite(hurtDurationMs) && hurtDurationMs >= 0
    ? hurtDurationMs
    : resolveHurtDurationMs(profile);
  if (!finite(resolvedHurtDurationMs) || resolvedHurtDurationMs < 0) {
    throw new TypeError("A valid hurt clip or hurtDurationMs is required.");
  }
  if (typeof targetIsAlive !== "function" ||
      (getDistanceToTarget !== undefined && typeof getDistanceToTarget !== "function")) {
    throw new TypeError("Target predicates must be functions.");
  }

  state.accumulatorMs += deltaMs;
  if (incomingHit) state.pendingIncomingHit = true;
  if (attackerAlive === false) state.pendingDeath = true;
  const events = [];
  let movement = "hold";
  while (state.accumulatorMs + 1e-9 >= state.fixedStepMs) {
    state.accumulatorMs = Math.max(0, state.accumulatorMs - state.fixedStepMs);
    const tickIncomingHit = state.pendingIncomingHit;
    state.pendingIncomingHit = false;
    const tickAttackerAlive = state.pendingDeath ? false : attackerAlive;
    movement = processTick(state, {
      profile, target, distance, targetIsAlive, getDistanceToTarget,
      attackerAlive: tickAttackerAlive,
      incomingHit: tickIncomingHit,
      hurtDurationMs: resolvedHurtDurationMs
    }, events);
  }
  return Object.freeze({
    phase: state.phase,
    timeMs: state.timeMs,
    movement,
    events: Object.freeze(events)
  });
}
