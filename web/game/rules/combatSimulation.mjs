import { PHASE_ONE_ENERGY } from "./phaseOneCombatContract.mjs";

function validEnergy(value) {
  return Number.isFinite(value) && value >= 0;
}

export function resolvePlantPlacement({
  energy,
  plants,
  type,
  col,
  row,
  columns,
  rows,
  customConfig = null
} = {}) {
  if (!validEnergy(energy) || !Array.isArray(plants)) {
    return { ok: false, reason: "INVALID_PLACEMENT_STATE" };
  }
  const config = Number.isFinite(customConfig?.plantingEnergyCost) &&
    customConfig.plantingEnergyCost >= 0 &&
    Number.isFinite(customConfig?.hp) &&
    customConfig.hp > 0
      ? customConfig
      : null;
  if (!config) return { ok: false, reason: "UNKNOWN_PLANT_TYPE" };
  if (
    !Number.isInteger(col) || !Number.isInteger(row) ||
    !Number.isInteger(columns) || !Number.isInteger(rows) ||
    columns < 1 || rows < 1 ||
    col < 0 || col >= columns || row < 0 || row >= rows
  ) {
    return { ok: false, reason: "CELL_OUT_OF_BOUNDS" };
  }
  if (plants.some((plant) => plant?.alive && plant.col === col && plant.row === row)) {
    return { ok: false, reason: "CELL_OCCUPIED" };
  }
  if (energy < config.plantingEnergyCost) {
    return { ok: false, reason: "INSUFFICIENT_ENERGY" };
  }

  return {
    ok: true,
    reason: "PLANT_PLACED",
    energy: energy - config.plantingEnergyCost,
    plant: Object.freeze({
      type,
      col,
      row,
      hp: config.hp,
      alive: true,
      energyCost: config.plantingEnergyCost
    })
  };
}

export function resolvePlantUproot({ energy, plant } = {}) {
  if (!validEnergy(energy) || !plant || plant.alive !== true) {
    return { ok: false, reason: "INVALID_UPROOT_STATE" };
  }
  const configuredCost = Number.isFinite(plant.studioPlant?.combat?.energyCost) &&
    plant.studioPlant.combat.energyCost >= 0
    ? plant.studioPlant.combat.energyCost
    : null;
  if (!Number.isFinite(configuredCost)) {
    return { ok: false, reason: "UNKNOWN_PLANT_TYPE" };
  }
  if (plant.energyCost !== undefined && plant.energyCost !== configuredCost) {
    return { ok: false, reason: "PLANT_COST_MISMATCH" };
  }

  // Preserve the live game rule: manual uprooting refunds the full planting
  // cost, even if that takes energy above the normal pickup cap.
  return {
    ok: true,
    reason: "PLANT_UPROOTED",
    energy: energy + configuredCost,
    refund: configuredCost
  };
}

export function resolveEnergyPickup(energy, requestedAmount) {
  const current = validEnergy(energy)
    ? Math.min(PHASE_ONE_ENERGY.maximum, energy)
    : 0;
  const amount = Number.isFinite(requestedAmount)
    ? Math.max(0, requestedAmount)
    : 0;
  const collected = Math.min(amount, PHASE_ONE_ENERGY.maximum - current);
  return Object.freeze({
    energy: current + collected,
    collected
  });
}

export function applyHitPointsDamage(currentHp, damage) {
  if (
    !Number.isFinite(currentHp) || currentHp < 0 ||
    !Number.isFinite(damage) || damage < 0
  ) {
    throw new RangeError("INVALID_HIT_POINTS_DAMAGE");
  }
  const damageApplied = Math.min(currentHp, damage);
  const hp = Math.max(0, currentHp - damageApplied);
  return Object.freeze({
    hp,
    damageApplied,
    defeated: hp === 0
  });
}

export function calculateStatusEffectDamage(damage, armorMultiplier, incomingMultiplier, ignoreArmor = false) {
  if (!Number.isFinite(damage) || damage < 0) {
    throw new RangeError("INVALID_STATUS_EFFECT_DAMAGE");
  }
  const armor = ignoreArmor === true
    ? 1
    : Number.isFinite(armorMultiplier) && armorMultiplier > 0
      ? armorMultiplier
      : 1;
  const incoming = Number.isFinite(incomingMultiplier) && incomingMultiplier >= 0
    ? incomingMultiplier
    : 1;
  return damage * armor * incoming;
}

// Shared collision geometry for every combatant. All positions, half-widths and
// ranges use the same lane-local unit, so large sprites and mounted actors do
// not inherit a one-cell or center-to-center combat rule.
export function resolveCombatRange({
  attackerLocalX,
  targetLocalX,
  attackerHalfWidth = 0,
  targetHalfWidth = 0,
  range = 0
} = {}) {
  if (![attackerLocalX, targetLocalX, attackerHalfWidth, targetHalfWidth, range].every(Number.isFinite) ||
      attackerHalfWidth < 0 || targetHalfWidth < 0 || range < 0) {
    throw new RangeError("INVALID_COMBAT_RANGE");
  }
  const centerDistance = Math.abs(targetLocalX - attackerLocalX);
  const centerReach = attackerHalfWidth + targetHalfWidth + range;
  const edgeDistance = Math.max(0, centerDistance - attackerHalfWidth - targetHalfWidth);
  return Object.freeze({ centerDistance, centerReach, edgeDistance, withinRange: edgeDistance <= range });
}

// Select the nearest eligible opponent in a lane using visible body-edge distance.
// direction: 1 = targets ahead to the right, -1 = ahead to the left, 0 = either side.
export function selectNearestLaneTarget({
  targets, row, attackerLocalX, attackerHalfWidth = 0,
  targetLocalX = (target) => target?.localX,
  targetRow = (target) => target?.row,
  targetHalfWidth = () => 0,
  maxRange = Infinity,
  direction = 0,
  isValid = () => true
} = {}) {
  if (!Array.isArray(targets) || !Number.isInteger(row) || !Number.isFinite(attackerLocalX) ||
      !Number.isFinite(attackerHalfWidth) || attackerHalfWidth < 0 ||
      !(maxRange === Infinity || (Number.isFinite(maxRange) && maxRange >= 0)) ||
      ![-1, 0, 1].includes(direction) || typeof targetLocalX !== "function" ||
      typeof targetRow !== "function" || typeof targetHalfWidth !== "function" || typeof isValid !== "function") {
    throw new RangeError("INVALID_LANE_TARGET_QUERY");
  }
  let nearest = null;
  let nearestDistance = Infinity;
  for (const target of targets) {
    if (!target || targetRow(target) !== row || !isValid(target)) continue;
    const localX = targetLocalX(target);
    const halfWidth = targetHalfWidth(target);
    if (!Number.isFinite(localX) || !Number.isFinite(halfWidth) || halfWidth < 0) continue;
    if (direction !== 0 && (localX - attackerLocalX) * direction < 0) continue;
    const range = resolveCombatRange({
      attackerLocalX, targetLocalX: localX, attackerHalfWidth, targetHalfWidth: halfWidth
    });
    if (range.edgeDistance > maxRange || range.edgeDistance >= nearestDistance) continue;
    nearest = target;
    nearestDistance = range.edgeDistance;
  }
  return nearest;
}

export function resolveMonsterLaneStep({
  localX,
  speed,
  deltaSeconds,
  blockerLocalX = null,
  biteReach = 0
} = {}) {
  if (
    !Number.isFinite(localX) ||
    !Number.isFinite(speed) || speed < 0 ||
    !Number.isFinite(deltaSeconds) || deltaSeconds < 0 ||
    (blockerLocalX !== null && !Number.isFinite(blockerLocalX)) ||
    !Number.isFinite(biteReach) || biteReach < 0
  ) {
    throw new RangeError("INVALID_MONSTER_LANE_STEP");
  }

  const proposedLocalX = localX - speed * deltaSeconds;
  if (blockerLocalX === null) {
    return Object.freeze({ localX: proposedLocalX, stoppedByPlant: false });
  }

  const stopLocalX = blockerLocalX + biteReach;
  const nextLocalX = Math.max(proposedLocalX, stopLocalX);
  return Object.freeze({
    localX: nextLocalX,
    stoppedByPlant: nextLocalX === stopLocalX
  });
}

export function resolveMonsterFreezeStep(remainingMs, deltaMs) {
  if (!Number.isFinite(remainingMs) || remainingMs < 0 ||
      !Number.isFinite(deltaMs) || deltaMs < 0) {
    throw new RangeError("INVALID_MONSTER_FREEZE_STEP");
  }
  const nextRemainingMs = Math.max(0, remainingMs - deltaMs);
  return Object.freeze({
    remainingMs: nextRemainingMs,
    isFrozen: nextRemainingMs > 0
  });
}

export function resolveProjectileLaneStep({ localX, speed, deltaSeconds } = {}) {
  if (
    !Number.isFinite(localX) ||
    !Number.isFinite(speed) || speed < 0 ||
    !Number.isFinite(deltaSeconds) || deltaSeconds < 0
  ) {
    throw new RangeError("INVALID_PROJECTILE_LANE_STEP");
  }
  return localX + speed * deltaSeconds;
}

export function selectLaneBlocker({ plants, row, monsterLocalX, monsterHalfWidth = 0, maxOvershoot = 0 } = {}) {
  if (!Array.isArray(plants) || !Number.isInteger(row) || !Number.isFinite(monsterLocalX) ||
      !Number.isFinite(monsterHalfWidth) || monsterHalfWidth < 0 ||
      !Number.isFinite(maxOvershoot) || maxOvershoot < 0) {
    throw new RangeError("INVALID_LANE_BLOCKER_QUERY");
  }
  let nearest = null;
  let nearestEdgeDistance = Infinity;
  for (const candidate of plants) {
    if (
      !candidate?.plant?.alive ||
      !(candidate.plant?.studioPlant?.combat?.mode === "blocker" || candidate.plant?.studioPlant?.combat?.blocksMonsters === true) ||
      candidate.plant.row !== row ||
      !Number.isFinite(candidate.localX) ||
      candidate.localX - monsterLocalX > maxOvershoot
    ) continue;
    const targetHalfWidth = Number.isFinite(candidate.halfWidth) && candidate.halfWidth >= 0
      ? candidate.halfWidth
      : 0;
    const range = resolveCombatRange({
      attackerLocalX: monsterLocalX,
      targetLocalX: candidate.localX,
      attackerHalfWidth: monsterHalfWidth,
      targetHalfWidth
    });
    if (range.edgeDistance >= nearestEdgeDistance) continue;
    nearest = candidate;
    nearestEdgeDistance = range.edgeDistance;
  }
  return nearest?.plant ?? null;
}

export function selectProjectileTarget({ monsters, row, localX, collisionRadius } = {}) {
  if (
    !Array.isArray(monsters) || !Number.isInteger(row) ||
    !Number.isFinite(localX) || !Number.isFinite(collisionRadius) || collisionRadius < 0
  ) throw new RangeError("INVALID_PROJECTILE_TARGET_QUERY");

  // When multiple monsters overlap the projectile's collision area,
  // hit the one nearest to the projectile rather than whichever happens
  // to appear first in the scene array.
  let nearest = null;
  let nearestDistance = Infinity;
  for (const monster of monsters) {
    if (!monster?.alive || monster.row !== row || !Number.isFinite(monster.localX)) continue;
    const distance = Math.abs(monster.localX - localX);
    if (distance > collisionRadius * (monster.widthScale || 1) || distance >= nearestDistance) continue;
    nearest = monster;
    nearestDistance = distance;
  }
  return nearest;
}

export function selectFarmerMeleeTarget({
  monsters, row, farmerX, reach, attackerHalfWidth = 0,
  targetHalfWidth = (monster) => Math.max(0, Number(monster?.halfWidth) || 0)
} = {}) {
  if (
    !Array.isArray(monsters) || !Number.isInteger(row) ||
    !Number.isFinite(farmerX) || !Number.isFinite(reach) || reach < 0 ||
    !Number.isFinite(attackerHalfWidth) || attackerHalfWidth < 0 ||
    typeof targetHalfWidth !== "function"
  ) throw new RangeError("INVALID_MELEE_TARGET_QUERY");

  let target = null;
  let nearestDistance = Infinity;
  for (const monster of monsters) {
    if (!monster?.alive || monster.row !== row || !Number.isFinite(monster.x)) continue;
    const halfWidth = targetHalfWidth(monster);
    if (!Number.isFinite(halfWidth) || halfWidth < 0) continue;
    const range = resolveCombatRange({
      attackerLocalX: farmerX,
      targetLocalX: monster.x,
      attackerHalfWidth,
      targetHalfWidth: halfWidth,
      range: reach
    });
    if (!range.withinRange || range.edgeDistance >= nearestDistance) continue;
    target = monster;
    nearestDistance = range.edgeDistance;
  }
  return target;
}


export function advanceCooldown(remainingMs, deltaMs) {
  if (!Number.isFinite(remainingMs) || !Number.isFinite(deltaMs) || deltaMs < 0) {
    throw new RangeError("INVALID_COOLDOWN_STEP");
  }
  return remainingMs - deltaMs;
}

export function resolveBiteAttack({ cooldownMs, deltaMs, intervalMs } = {}) {
  if (
    !Number.isFinite(cooldownMs) ||
    !Number.isFinite(deltaMs) || deltaMs < 0 ||
    !Number.isFinite(intervalMs) || intervalMs <= 0
  ) throw new RangeError("INVALID_BITE_ATTACK_TIMING");
  const remainingMs = advanceCooldown(cooldownMs, deltaMs);
  const shouldAttack = remainingMs <= 0;
  return Object.freeze({
    shouldAttack,
    cooldownMs: shouldAttack ? intervalMs : remainingMs
  });
}

export function resolveMonsterMovementEffectsStep({
  isJumping,
  jumpCooldownMs,
  jumpElapsedMs,
  jumpDurationMs,
  deltaMs,
  jumpSpeedMultiplier,
  jumpVisualHeight,
  visualScale,
  nextJumpDurationMs,
  nextJumpResetCooldownMs,
  burstCooldownMs,
  burstRemainingMs,
  burstDurationMs,
  burstSpeedMultiplier,
  nextBurstCooldownMs,
  enableJump = true
} = {}) {
  const finite = [
    deltaMs, burstCooldownMs, burstRemainingMs, burstDurationMs, burstSpeedMultiplier,
    ...(enableJump ? [jumpCooldownMs, jumpElapsedMs, jumpSpeedMultiplier, jumpVisualHeight, visualScale] : [])
  ].every(Number.isFinite);
  if (
    typeof isJumping !== "boolean" || typeof enableJump !== "boolean" || !finite || deltaMs < 0 ||
    (enableJump && (jumpSpeedMultiplier <= 0 || visualScale < 0)) ||
    burstDurationMs < 0 || burstSpeedMultiplier <= 0 ||
    (isJumping && (!Number.isFinite(jumpDurationMs) || jumpDurationMs <= 0))
  ) throw new RangeError("INVALID_MONSTER_MOVEMENT_EFFECTS_STEP");

  let jumping = isJumping;
  let jumpElapsed = jumpElapsedMs;
  let jumpDuration = jumpDurationMs;
  let jumpCooldown = jumpCooldownMs;
  let jumpStarted = false;
  let jumpLanded = false;
  let jumpOffset = 0;
  let movementMultiplier = 1;
  if (!enableJump) {
    jumping = false;
    jumpElapsed = 0;
    jumpOffset = 0;
  }

  if (enableJump) {
    jumpCooldown = advanceCooldown(jumpCooldown, deltaMs);
    if (!jumping && jumpCooldown <= 0) {
      if (!Number.isFinite(nextJumpDurationMs) || nextJumpDurationMs <= 0) {
        throw new RangeError("MISSING_MONSTER_JUMP_DURATION");
      }
      jumping = true;
      jumpElapsed = 0;
      jumpDuration = nextJumpDurationMs;
      jumpStarted = true;
    }
  
    if (jumping) {
      jumpElapsed += deltaMs;
      const progress = Math.max(0, Math.min(1, jumpElapsed / jumpDuration));
      jumpOffset = -Math.sin(progress * Math.PI) * jumpVisualHeight * visualScale;
      movementMultiplier *= jumpSpeedMultiplier;
      if (progress >= 1) {
        jumping = false;
        jumpElapsed = 0;
        if (!Number.isFinite(nextJumpResetCooldownMs) || nextJumpResetCooldownMs < 0) {
          throw new RangeError("MISSING_MONSTER_JUMP_RESET");
        }
        jumpCooldown = nextJumpResetCooldownMs;
        jumpLanded = true;
        jumpOffset = 0;
      }
    }
  
  }
  let burstCooldown = advanceCooldown(burstCooldownMs, deltaMs);
  let burstRemaining = burstRemainingMs;
  let burstStarted = false;
  if (burstCooldown <= 0 && burstRemaining <= 0) {
    if (!Number.isFinite(nextBurstCooldownMs) || nextBurstCooldownMs < 0) {
      throw new RangeError("MISSING_MONSTER_BURST_RESET");
    }
    burstRemaining = burstDurationMs;
    burstCooldown = nextBurstCooldownMs;
    burstStarted = true;
  }
  if (burstRemaining > 0) {
    burstRemaining = Math.max(0, burstRemaining - deltaMs);
    movementMultiplier *= burstSpeedMultiplier;
  }

  return Object.freeze({
    isJumping: jumping,
    jumpCooldownMs: jumpCooldown,
    jumpElapsedMs: jumpElapsed,
    jumpDurationMs: jumpDuration,
    jumpOffset,
    jumpStarted,
    jumpLanded,
    burstCooldownMs: burstCooldown,
    burstRemainingMs: burstRemaining,
    burstStarted,
    movementMultiplier
  });
}

export function findNextConfiguredMonsterWave(groups, fromWave = 1, maxWave = 10) {
  if (!Array.isArray(groups) || !Number.isInteger(fromWave) || fromWave < 1 ||
      !Number.isInteger(maxWave) || maxWave < 1 || maxWave > 100) {
    throw new RangeError("INVALID_CONFIGURED_MONSTER_WAVE_RANGE");
  }
  if (fromWave > maxWave) return null;
  for (let wave = fromWave; wave <= maxWave; wave += 1) {
    if (groups.some((entry) => entry?.enabled !== false && Math.max(1, Number(entry?.wave) || 1) === wave)) {
      return wave;
    }
  }
  return null;
}

export function resolveStageMonsterGroupSpawnStep({
  groups,
  progress,
  elapsedMs = 0,
  deltaMs
} = {}) {
  if (!Array.isArray(groups) || !Array.isArray(progress) ||
      progress.length !== groups.length ||
      !Number.isFinite(elapsedMs) || elapsedMs < 0 ||
      !Number.isFinite(deltaMs) || deltaMs < 0) {
    throw new RangeError("INVALID_STAGE_MONSTER_GROUP_SPAWN_STATE");
  }
  const nextElapsedMs = elapsedMs + deltaMs;
  const nextProgress = progress.map((item, index) => {
    const group = groups[index];
    const count = Number(group?.count);
    const spawned = Number(item?.spawned);
    if (!Number.isInteger(count) || count < 1 || count > 500 ||
        !Number.isInteger(spawned) || spawned < 0 || spawned > count) {
      throw new RangeError("INVALID_STAGE_MONSTER_GROUP_PROGRESS");
    }
    return { spawned };
  });
  const dueSpawns = [];
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const group = groups[groupIndex];
    const state = nextProgress[groupIndex];
    const delay = Math.max(0, Number(group.firstSpawnDelayMs) || 0);
    const interval = Math.max(100, Number(group.spawnIntervalMs) || 5000);
    while (state.spawned < group.count && delay + state.spawned * interval <= nextElapsedMs) {
      dueSpawns.push({
        groupIndex,
        spawnOrdinal: state.spawned,
        scheduledAtMs: delay + state.spawned * interval
      });
      state.spawned += 1;
    }
  }
  dueSpawns.sort((a, b) => a.scheduledAtMs - b.scheduledAtMs || a.groupIndex - b.groupIndex);
  return Object.freeze({
    elapsedMs: nextElapsedMs,
    progress: Object.freeze(nextProgress.map((item) => Object.freeze(item))),
    dueSpawns: Object.freeze(dueSpawns.map((item) => Object.freeze(item))),
    allScheduled: nextProgress.every((item, index) => item.spawned >= groups[index].count)
  });
}
