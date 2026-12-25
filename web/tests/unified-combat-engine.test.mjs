import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceUnifiedCombat,
  createUnifiedCombatState,
  mirrorUnifiedAttackGeometry,
  mirrorUnifiedCollision,
  resolveUnifiedAttackRangePx,
  resolveUnifiedGridAttackRangeUnits,
  resolveUnifiedCollisionBounds,
  resolveUnifiedEdgeDistance,
  resolveUnifiedGridCellDistance,
  resolveUnifiedTargetBodyBounds,
  resolveUnifiedHitAreaBounds,
  validateUnifiedCombatProfile,
  resolveUnifiedTargeting,
  validateUnifiedClipFps,
  mapUnifiedSourceFrame,
  getUnifiedAttackTiming
} from "../game/rules/unifiedCombatEngine.mjs";

function makeAttack(overrides = {}) {
  const base = {
    id: "bite",
    enabled: true,
    range: "close",
    means: "bite",
    minRange: 0,
    maxRange: 65,
    rangeHysteresis: 1,
    priority: 1,
    damage: 12,
    damageType: "physical",
    cooldownMs: 100,
    playbackRate: 1,
    interruptible: "windup_only",
    clip: {
      file: "bite.mp4",
      fps: 12,
      sourceOffsetFrame: 0,
      startFrame: 18,
      endFrame: 42,
      releaseFrame: 34,
      windupEndFrame: 30
    },
    spawnPointPct: { x: 70, y: 50 },
    hitAreaPct: { x: 60, y: 30, w: 25, h: 40 },
    projectile: null,
    maxTargets: 1,
    pierce: 0,
    effects: []
  };
  return {
    ...base,
    ...overrides,
    clip: { ...base.clip, ...(overrides.clip || {}) }
  };
}

function makeProfile(attacks = [makeAttack()], overrides = {}) {
  return {
    id: "test-monster",
    kind: "monster",
    targeting: { mode: "nearest", laneOnly: true },
    collision: { widthPct: 30, offsetXPct: 0 },
    movement: {
      canMove: true,
      walkSpeed: 20,
      stopWhenAttacking: true,
      onNoTarget: "advance",
      onOutOfRange: "advance",
      onAllOnCooldown: "wait",
      resumeAfterTargetLost: true
    },
    clips: {
      file: "character-states.mp4",
      fps: 12,
      states: {
        idle_or_walk: { startFrame: 1, endFrame: 24, stillFromFrame: 1 },
        hurt: { startFrame: 25, endFrame: 36, stillFromFrame: 25 },
        death: { startFrame: 37, endFrame: 72, stillFromFrame: 37 }
      }
    },
    attacks,
    ...overrides
  };
}

function step(state, profile, options = {}) {
  return advanceUnifiedCombat(state, {
    profile,
    deltaMs: 1,
    target: { id: "plant-1", alive: true },
    distance: 40,
    ...options
  });
}

test("validates an independent attack profile and rejects ambiguous frame contracts", () => {
  assert.equal(validateUnifiedCombatProfile(makeProfile()), true);
  assert.throws(() => validateUnifiedCombatProfile(makeProfile([
    makeAttack({ id: "same" }),
    makeAttack({ id: "same", minRange: 65, maxRange: 100 })
  ])), /unique non-empty string/);
  assert.throws(() => validateUnifiedCombatProfile(makeProfile([
    makeAttack({ means: "projectile" })
  ])), /projectile is required/);
});

test("movement speed level is bounded and does not alter authored attack frame timing", () => {
  const profile = makeProfile();
  profile.movement.speedLevel = 1;
  assert.equal(validateUnifiedCombatProfile(profile), true);
  profile.movement.speedLevel = 10;
  assert.equal(validateUnifiedCombatProfile(profile), true);
  for (const valid of [1.3, 7.6, 9.9]) {
    profile.movement.speedLevel = valid;
    assert.equal(validateUnifiedCombatProfile(profile), true);
  }
  for (const invalid of [0, 10.1, 11, "2"]) {
    assert.throws(() => validateUnifiedCombatProfile(makeProfile([], {
      movement: { ...makeProfile().movement, speedLevel: invalid }
    })), /movement.speedLevel/);
  }
  const attack = makeAttack();
  const baseline = getUnifiedAttackTiming(attack);
  const fastProfile = makeProfile([attack], { movement: { ...makeProfile().movement, speedLevel: 10 } });
  assert.equal(validateUnifiedCombatProfile(fastProfile), true);
  assert.deepEqual(getUnifiedAttackTiming(attack), baseline);
});

test("fixed-step simulation produces the same event timeline for different delta partitions", () => {
  const profile = makeProfile();
  const a = createUnifiedCombatState({ fixedStepMs: 1 });
  const b = createUnifiedCombatState({ fixedStepMs: 1 });
  const targetA = { id: "plant-a", alive: true };
  const targetB = { id: "plant-b", alive: true };
  const eventsA = [];
  const eventsB = [];
  for (let i = 0; i < 2500; i += 1) {
    eventsA.push(...advanceUnifiedCombat(a, {
      profile, deltaMs: 1, target: targetA, distance: 40
    }).events);
  }
  for (const deltaMs of [7, 13, 31, 49, 100, 300, 500, 700, 800]) {
    eventsB.push(...advanceUnifiedCombat(b, {
      profile, deltaMs, target: targetB, distance: 40
    }).events);
  }
  assert.deepEqual(eventsA.map((event) => [event.type, event.attackId, event.sequence]),
    eventsB.map((event) => [event.type, event.attackId, event.sequence]));
  assert.equal(a.timeMs, b.timeMs);
});

test("lost target before release completes the clip without damage or projectile creation", () => {
  const profile = makeProfile();
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  step(state, profile, { target });
  target.alive = false;
  const result = advanceUnifiedCombat(state, {
    profile, deltaMs: 3000, target, distance: 40
  });
  assert.equal(result.events.some((event) => event.type === "direct-attack-release"), false);
  assert.equal(result.events.some((event) => event.type === "projectile-spawn"), false);
  assert.equal(result.events.some((event) => event.type === "attack-missed"), true);
  assert.equal(result.events.some((event) => event.type === "attack-complete"), true);
  assert.equal(state.phase, "idle");
});

test("projectile ammo lock defers an allowed hit reaction until reload is complete", () => {
  const attack = makeAttack({
    id: "throw",
    means: "projectile",
    interruptible: "always",
    projectile: { id: "seed-shot" },
    clip: {
      file: "throw.mp4",
      fps: 12,
      startFrame: 1,
      endFrame: 60,
      releaseFrame: 10,
      reloadDoneFrame: 30,
      windupEndFrame: 6
    }
  });
  const profile = makeProfile([attack]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  step(state, profile, { target });
  const release = advanceUnifiedCombat(state, {
    profile, deltaMs: 750, target, distance: 40
  });
  assert.equal(release.events.some((event) => event.type === "projectile-spawn"), true);
  const deferred = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 40, incomingHit: true
  });
  assert.equal(deferred.events.some((event) => event.type === "hurt-deferred"), true);
  assert.equal(state.phase, "attacking");
  assert.equal(state.ammoLoaded, false);
  const untilReload = advanceUnifiedCombat(state, {
    profile, deltaMs: 1666, target, distance: 40
  });
  assert.equal(state.phase, "hurt");
  assert.equal(state.ammoLoaded, true);
  assert.equal(untilReload.events.some((event) => event.type === "hurt-start"), true);
  assert.equal(untilReload.events.some((event) => event.type === "attack-complete"), false);
});

test("death cancels future attacker events but does not revoke an already spawned projectile", () => {
  const attack = makeAttack({
    id: "throw",
    means: "projectile",
    interruptible: "always",
    projectile: { id: "seed-shot" },
    clip: {
      file: "throw.mp4",
      fps: 12,
      startFrame: 1,
      endFrame: 60,
      releaseFrame: 10,
      reloadDoneFrame: 30,
      windupEndFrame: undefined
    }
  });
  const profile = makeProfile([attack]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  step(state, profile, { target });
  const spawned = advanceUnifiedCombat(state, {
    profile, deltaMs: 750, target, distance: 40
  });
  assert.equal(spawned.events.some((event) => event.type === "projectile-spawn"), true);
  const death = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 40, attackerAlive: false
  });
  assert.deepEqual(death.events.map((event) => event.type), ["death"]);
  assert.equal(state.phase, "dead");
  assert.equal(death.events.some((event) => event.type === "projectile-spawn"), false);
});

test("switches deterministically between half-open attack ranges at the shared boundary", () => {
  const close = makeAttack({ id: "a-close", minRange: 0, maxRange: 65, priority: 1 });
  const long = makeAttack({
    id: "b-long", range: "long", minRange: 65, maxRange: 500,
    priority: 1, clip: { ...close.clip, file: "long.mp4" }
  });
  const profile = makeProfile([close, long]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  const first = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 64
  });
  assert.equal(first.events.find((event) => event.type === "attack-start")?.attackId, "a-close");
  const complete = advanceUnifiedCombat(state, {
    profile, deltaMs: 2084, target, distance: 65
  });
  assert.equal(complete.events.some((event) => event.type === "attack-complete"), true);
  const next = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 65
  });
  assert.equal(next.events.find((event) => event.type === "attack-start")?.attackId, "b-long");
});

test("mirrors direct-hit geometry around the full frame without changing vertical values", () => {
  const mirrored = mirrorUnifiedAttackGeometry(makeAttack());
  assert.deepEqual(mirrored.spawnPointPct, { x: 30, y: 50 });
  assert.deepEqual(mirrored.hitAreaPct, { x: 15, y: 30, w: 25, h: 40 });
  assert.deepEqual(mirrorUnifiedCollision({ widthPct: 30, offsetXPct: 12 }), {
    widthPct: 30, offsetXPct: -12
  });
});

test("collision width and edge distance use scaled full-frame dimensions", () => {
  const bounds = resolveUnifiedCollisionBounds({
    frameWidthPx: 200,
    scale: 1.5,
    collision: { widthPct: 30, offsetXPct: 10 }
  });
  assert.deepEqual(bounds, { widthPx: 90, offsetXPx: 30 });
  assert.equal(resolveUnifiedEdgeDistance({
    attackerX: 100, targetX: 180, attackerWidthPx: 40, targetWidthPx: 20
  }), 50);
});

test("interruptible windup can be interrupted before its boundary but never after it", () => {
  const profile = makeProfile([makeAttack({
    interruptible: "windup_only",
    clip: { ...makeAttack().clip, windupEndFrame: 30 }
  })]);
  const earlyState = createUnifiedCombatState();
  step(earlyState, profile);
  const early = advanceUnifiedCombat(earlyState, {
    profile, deltaMs: 1, target: { id: "plant-1", alive: true },
    distance: 40, incomingHit: true
  });
  assert.equal(early.events.some((event) => event.type === "hurt-start"), true);

  const lateState = createUnifiedCombatState();
  step(lateState, profile);
  advanceUnifiedCombat(lateState, {
    profile, deltaMs: 1000, target: { id: "plant-1", alive: true }, distance: 40
  });
  const late = advanceUnifiedCombat(lateState, {
    profile, deltaMs: 1, target: { id: "plant-1", alive: true },
    distance: 40, incomingHit: true
  });
  assert.equal(late.events.some((event) => event.type === "hurt-start"), false);
  assert.equal(lateState.phase, "attacking");
});

test("priority then remaining cooldown then stable id define attack selection", () => {
  const a = makeAttack({ id: "z", priority: 2, minRange: 0, maxRange: 100 });
  const b = makeAttack({ id: "a", priority: 2, minRange: 0, maxRange: 100 });
  const profile = makeProfile([a, b]);
  const state = createUnifiedCombatState();
  const result = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target: { id: "plant-1", alive: true }, distance: 40
  });
  assert.equal(result.events.find((event) => event.type === "attack-start")?.attackId, "a");
});


test("clip frame rate must match media metadata and source frame offsets remain explicit", () => {
  assert.equal(validateUnifiedClipFps({ fps: 12, actualFps: 12 }), true);
  assert.throws(() => validateUnifiedClipFps({ fps: 12, actualFps: 24 }), {
    code: "UNIFIED_CLIP_FPS_MISMATCH"
  });
  assert.equal(mapUnifiedSourceFrame(18, 0), 18);
  assert.equal(mapUnifiedSourceFrame(18, 24), 42);
});

test("frame timing uses the authored fps and playback rate without rounding", () => {
  const attack = makeAttack({
    playbackRate: 1.25,
    clip: {
      file: "attack.mp4",
      fps: 24,
      startFrame: 18,
      endFrame: 42,
      releaseFrame: 34
    }
  });
  const timing = getUnifiedAttackTiming(attack);
  assert.equal(timing.releaseOffsetMs, (16 / (24 * 1.25)) * 1000);
  assert.equal(timing.durationMs, (25 / (24 * 1.25)) * 1000);
});

test("multi-attack profiles use each attack cooldown independently instead of a shared global cooldown", () => {
  const makeQuick = (id) => makeAttack({
    id,
    cooldownMs: 900,
    clip: { ...makeAttack().clip, startFrame: 1, endFrame: 2, releaseFrame: 1, windupEndFrame: 1 }
  });
  const profile = makeProfile([makeQuick("slot-a"), makeQuick("slot-b")], { globalCooldownMs: 5000 });
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  const first = advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 20 });
  assert.equal(first.events.find((event) => event.type === "attack-start")?.attackId, "slot-a");
  advanceUnifiedCombat(state, { profile, deltaMs: 167, target, distance: 20 });
  assert.equal(state.phase, "idle");
  const second = advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 20 });
  assert.equal(second.events.find((event) => event.type === "attack-start")?.attackId, "slot-b");
});

test("global cooldown prevents a second attack after an attack clip completes", () => {
  const attack = makeAttack({
    id: "quick",
    clip: { ...makeAttack().clip, startFrame: 1, endFrame: 2, releaseFrame: 1, windupEndFrame: 1 }
  });
  const profile = makeProfile([attack], { globalCooldownMs: 500 });
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 20 });
  advanceUnifiedCombat(state, { profile, deltaMs: 200, target, distance: 20 });
  assert.equal(state.phase, "idle");
  const waiting = advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 20 });
  assert.equal(waiting.events.some((event) => event.type === "attack-start"), false);
  assert.equal(waiting.movement, "wait");
});


test("fractional frame deltas accumulate to the same fixed-step timeline", () => {
  const profile = makeProfile();
  const a = createUnifiedCombatState({ fixedStepMs: 1 });
  const b = createUnifiedCombatState({ fixedStepMs: 1 });
  const target = { id: "plant-1", alive: true };
  for (let i = 0; i < 10; i += 1) {
    advanceUnifiedCombat(a, { profile, deltaMs: 0.1, target, distance: 40 });
  }
  advanceUnifiedCombat(b, { profile, deltaMs: 1, target, distance: 40 });
  assert.equal(a.timeMs, 1);
  assert.equal(b.timeMs, 1);
  assert.equal(a.phase, b.phase);
});


test("direct attacks expose the scaled authored hit area separately from range eligibility", () => {
  const hitArea = resolveUnifiedHitAreaBounds({
    frameWidthPx: 200,
    frameHeightPx: 100,
    scaleX: 1.5,
    scaleY: 2,
    hitAreaPct: { x: 50, y: 25, w: 25, h: 50 }
  });
  assert.deepEqual(hitArea, { x: 150, y: 50, widthPx: 75, heightPx: 100 });
  const profile = makeProfile();
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 40 });
  const released = advanceUnifiedCombat(state, { profile, deltaMs: 1400, target, distance: 40 });
  const event = released.events.find((entry) => entry.type === "direct-attack-release");
  assert.deepEqual(event.hitAreaPct, profile.attacks[0].hitAreaPct);
  assert.equal(event.attackConfig, profile.attacks[0]);
  assert.equal(event.targeting, profile.targeting);
});


test("a hit on the projectile release boundary observes the spawned projectile and defers hurt", () => {
  const attack = makeAttack({
    id: "throw",
    means: "projectile",
    interruptible: "always",
    projectile: { id: "seed-shot" },
    clip: {
      file: "throw.mp4",
      fps: 12,
      startFrame: 1,
      endFrame: 60,
      releaseFrame: 10,
      reloadDoneFrame: 30,
      windupEndFrame: undefined
    }
  });
  const profile = makeProfile([attack]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 40 });
  advanceUnifiedCombat(state, { profile, deltaMs: 749, target, distance: 40 });
  const boundary = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 40, incomingHit: true
  });
  assert.equal(boundary.events.some((event) => event.type === "projectile-spawn"), true);
  assert.equal(boundary.events.some((event) => event.type === "hurt-deferred"), true);
  assert.equal(state.phase, "attacking");
});


test("an idle combatant enters its authored hurt clip when hit", () => {
  const profile = makeProfile();
  const state = createUnifiedCombatState();
  const hit = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, incomingHit: true
  });
  assert.equal(state.phase, "hurt");
  assert.equal(hit.events.some((event) => event.type === "hurt-start"), true);
  const completed = advanceUnifiedCombat(state, {
    profile, deltaMs: 1000
  });
  assert.equal(state.phase, "idle");
  assert.equal(completed.events.some((event) => event.type === "hurt-complete"), true);
});


test("attack targeting overrides character targeting and otherwise inherits it", () => {
  const profile = makeProfile();
  const attack = profile.attacks[0];
  assert.equal(resolveUnifiedTargeting(profile, attack), profile.targeting);
  const override = { mode: "lowest-health", laneOnly: false };
  assert.equal(resolveUnifiedTargeting(profile, { ...attack, targeting: override }), override);
});

test("stateSource must reference an attack when base state clips are sourced from an attack", () => {
  const profile = makeProfile();
  assert.equal(validateUnifiedCombatProfile(profile), true);
  assert.throws(() => validateUnifiedCombatProfile({
    ...profile,
    clips: { ...profile.clips, stateSource: "missing-attack" }
  }), /must reference an attack id/);
});


test("profile validation rejects mismatched actual state-video FPS", () => {
  const profile = makeProfile();
  assert.throws(() => validateUnifiedCombatProfile({
    ...profile,
    clips: { ...profile.clips, actualFps: 24 }
  }), /actual state-video frame rate/);
});


test("movement can continue during attacks when the character profile allows it", () => {
  const profile = makeProfile([makeAttack()], {
    movement: { ...makeProfile().movement, stopWhenAttacking: false }
  });
  const state = createUnifiedCombatState();
  const result = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target: { id: "plant-1", alive: true }, distance: 40
  });
  assert.equal(state.phase, "attacking");
  assert.equal(result.movement, "advance");
});

test("resumeAfterTargetLost controls movement after the current attack clip finishes", () => {
  const profile = makeProfile([makeAttack({ cooldownMs: 0 })], {
    movement: { ...makeProfile().movement, resumeAfterTargetLost: false }
  });
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 40 });
  target.alive = false;
  const result = advanceUnifiedCombat(state, { profile, deltaMs: 2100, target, distance: 40 });
  assert.equal(state.phase, "idle");
  assert.equal(result.movement, "hold");
  const reacquired = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target: { id: "plant-2", alive: true }, distance: 40
  });
  assert.equal(reacquired.events.some((event) => event.type === "attack-start"), true);
});


test("range hysteresis retains the previous attack only inside its expanded selection window", () => {
  const close = makeAttack({
    id: "close",
    rangeHysteresis: 1.2,
    cooldownMs: 0
  });
  const profile = makeProfile([close]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  const started = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 64
  });
  assert.equal(started.events.find((event) => event.type === "attack-start")?.attackId, "close");
  advanceUnifiedCombat(state, { profile, deltaMs: 2084, target, distance: 70 });
  const retained = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 70
  });
  assert.equal(retained.events.find((event) => event.type === "attack-start")?.attackId, "close");
  const outside = advanceUnifiedCombat(state, {
    profile, deltaMs: 2100, target, distance: 80
  });
  assert.equal(outside.events.some((event) => event.type === "attack-start"), false);
  assert.equal(outside.movement, "advance");
});


test("hit events received between fixed steps are queued and consumed once", () => {
  const profile = makeProfile();
  const state = createUnifiedCombatState({ fixedStepMs: 1 });
  const queued = advanceUnifiedCombat(state, {
    profile, deltaMs: 0.25, incomingHit: true
  });
  assert.equal(queued.events.length, 0);
  assert.equal(state.phase, "idle");
  const applied = advanceUnifiedCombat(state, {
    profile, deltaMs: 0.75
  });
  assert.equal(applied.events.filter((event) => event.type === "hurt-start").length, 1);
  assert.equal(state.phase, "hurt");
  const next = advanceUnifiedCombat(state, {
    profile, deltaMs: 1
  });
  assert.equal(next.events.some((event) => event.type === "hurt-start"), false);
});

test("death received between fixed steps is queued and cannot be lost", () => {
  const profile = makeProfile();
  const state = createUnifiedCombatState({ fixedStepMs: 1 });
  advanceUnifiedCombat(state, { profile, deltaMs: 0.25, attackerAlive: false });
  assert.equal(state.phase, "idle");
  const death = advanceUnifiedCombat(state, { profile, deltaMs: 0.75, attackerAlive: true });
  assert.equal(state.phase, "dead");
  assert.equal(death.events.some((event) => event.type === "death"), true);
});


test("a lower-priority ready attack is selected instead of waiting for a cooling higher-priority attack", () => {
  const high = makeAttack({ id: "high", priority: 10, cooldownMs: 100 });
  const ready = makeAttack({ id: "ready", priority: 1, cooldownMs: 100 });
  const profile = makeProfile([high, ready]);
  const state = createUnifiedCombatState();
  state.attackReadyAt.high = 1000;
  const result = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target: { id: "plant-1", alive: true }, distance: 40
  });
  assert.equal(result.events.find((event) => event.type === "attack-start")?.attackId, "ready");
});

test("all in-range attacks cooling down produce the authored all-on-cooldown movement", () => {
  const profile = makeProfile([
    makeAttack({ id: "a", priority: 2 }),
    makeAttack({ id: "b", priority: 1, minRange: 0, maxRange: 80 })
  ]);
  const state = createUnifiedCombatState();
  state.attackReadyAt.a = 500;
  state.attackReadyAt.b = 300;
  const result = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target: { id: "plant-1", alive: true }, distance: 40
  });
  assert.equal(result.events.some((event) => event.type === "attack-start"), false);
  assert.equal(result.movement, "wait");
});

test("collision edge distance includes authored horizontal offsets", () => {
  assert.equal(resolveUnifiedEdgeDistance({
    attackerX: 100,
    targetX: 180,
    attackerWidthPx: 40,
    targetWidthPx: 20,
    attackerOffsetXPx: 10,
    targetOffsetXPx: -5
  }), 35);
});

test("attack clip FPS metadata must match its declared FPS", () => {
  const profile = makeProfile([makeAttack({
    clip: { ...makeAttack().clip, actualFps: 24 }
  })]);
  assert.throws(() => validateUnifiedCombatProfile(profile), /actual attack-video frame rate/);
});

test("state clips sourced from an attack must use the same FPS and source file", () => {
  const attack = makeAttack();
  const base = makeProfile([attack]);
  assert.equal(validateUnifiedCombatProfile({
    ...base,
    clips: { ...base.clips, file: attack.clip.file, stateSource: "bite" }
  }), true);
  assert.throws(() => validateUnifiedCombatProfile({
    ...base,
    clips: { ...base.clips, fps: 24, stateSource: "bite" }
  }), /must match the FPS/);
  assert.throws(() => validateUnifiedCombatProfile({
    ...base,
    clips: { ...base.clips, file: "other.mp4", stateSource: "bite" }
  }), /must match the video file/);
});


test("always permits an ordinary hit before projectile release", () => {
  const attack = makeAttack({
    id: "throw",
    means: "projectile",
    interruptible: "always",
    projectile: { id: "seed-shot" },
    clip: {
      file: "throw.mp4",
      fps: 12,
      startFrame: 1,
      endFrame: 60,
      releaseFrame: 10,
      reloadDoneFrame: 30,
      windupEndFrame: 6
    }
  });
  const profile = makeProfile([attack]);
  const state = createUnifiedCombatState();
  advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target: { id: "plant-1", alive: true }, distance: 40
  });
  const result = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target: { id: "plant-1", alive: true },
    distance: 40, incomingHit: true
  });
  assert.equal(result.events.some((event) => event.type === "hurt-start"), true);
  assert.equal(state.ammoLoaded, true);
});

test("never ignores ordinary hit interruption but death still cancels immediately", () => {
  const profile = makeProfile([makeAttack({ interruptible: "never" })]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 40 });
  const hit = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 40, incomingHit: true
  });
  assert.equal(hit.events.some((event) => event.type === "hurt-start"), false);
  assert.equal(state.phase, "attacking");
  const death = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 40, attackerAlive: false
  });
  assert.equal(death.events.some((event) => event.type === "death"), true);
  assert.equal(state.phase, "dead");
});

test("a missed projectile release does not empty the ammo state or delay hurt", () => {
  const attack = makeAttack({
    id: "throw",
    means: "projectile",
    interruptible: "always",
    projectile: { id: "seed-shot" },
    clip: {
      file: "throw.mp4",
      fps: 12,
      startFrame: 1,
      endFrame: 60,
      releaseFrame: 10,
      reloadDoneFrame: 30,
      windupEndFrame: 6
    }
  });
  const profile = makeProfile([attack]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 40 });
  target.alive = false;
  const missed = advanceUnifiedCombat(state, {
    profile, deltaMs: 750, target, distance: 40
  });
  assert.equal(missed.events.some((event) => event.type === "attack-missed"), true);
  assert.equal(state.ammoLoaded, true);
  const hurt = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 40, incomingHit: true
  });
  assert.equal(hurt.events.some((event) => event.type === "hurt-start"), true);
});

test("a mirrored direct attack uses mirrored geometry without changing its damage or timing", () => {
  const attack = makeAttack();
  const mirrored = mirrorUnifiedAttackGeometry(attack);
  const profile = makeProfile([mirrored]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };
  advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 40 });
  const release = advanceUnifiedCombat(state, {
    profile, deltaMs: 1334, target, distance: 40
  });
  const event = release.events.find((entry) => entry.type === "direct-attack-release");
  assert.deepEqual(event.spawnPointPct, { x: 30, y: 50 });
  assert.deepEqual(event.hitAreaPct, { x: 15, y: 30, w: 25, h: 40 });
  assert.equal(event.damage, attack.damage);
  assert.equal(event.attackConfig.clip.releaseFrame, attack.clip.releaseFrame);
});


test("eight melee range stages represent zero through seven empty grid cells", () => {
  assert.equal(resolveUnifiedAttackRangePx(makeAttack({ rangeStage: 1 }), 160), 1);
  assert.equal(resolveUnifiedGridAttackRangeUnits(makeAttack({ rangeStage: 1 })), 0.5, "stage 1 is strict same-cell contact");
  assert.equal(resolveUnifiedGridAttackRangeUnits(makeAttack({ rangeStage: 2 })), 2, "one empty cell is represented by a two-column delta");
  assert.equal(resolveUnifiedGridAttackRangeUnits(makeAttack({ rangeStage: 8 })), 8, "seven empty cells span eight columns");
  assert.equal(resolveUnifiedAttackRangePx(makeAttack({ rangeStage: 2 }), 160), 321, "one empty cell between occupied cells");
  assert.equal(resolveUnifiedAttackRangePx(makeAttack({ rangeStage: 4 }), 160), 641);
  assert.equal(resolveUnifiedAttackRangePx(makeAttack({ rangeStage: 7 }), 160), 1121);
  assert.equal(resolveUnifiedAttackRangePx(makeAttack({ rangeStage: 8 }), 160), 1281, "seven empty cells");
  assert.equal(resolveUnifiedAttackRangePx(makeAttack({ rangeStage: 8, means: "projectile" }), 160), 1281, "projectile attacks use the same seven-empty-cell range");
  assert.equal(resolveUnifiedAttackRangePx(makeAttack(), 160), 65, "legacy pixel ranges remain compatible");
  assert.throws(() => resolveUnifiedAttackRangePx(makeAttack({ rangeStage: 2 }), 0), /INVALID_UNIFIED_ATTACK_RANGE_STAGE/);

  const attack = makeAttack({ rangeStage: 1, maxRange: 1 });
  const profile = makeProfile([attack]);
  const target = { id: "plant-contact", alive: true };
  const boundary = advanceUnifiedCombat(createUnifiedCombatState(), {
    profile, deltaMs: 1, target, distance: 1
  });
  assert.equal(boundary.events.find((event) => event.type === "attack-start")?.target, target,
    "the exact movement stop boundary must also be attack-eligible");
  const outside = advanceUnifiedCombat(createUnifiedCombatState(), {
    profile, deltaMs: 1, target, distance: 1.01
  });
  assert.equal(outside.events.some((event) => event.type === "attack-start"), false,
    "a gap beyond the authored contact tolerance must not trigger a melee attack");
});

test("normalized grid distance enforces each empty-cell stage at its exact column boundary", () => {
  const stageTwo = makeAttack({
    rangeStage: 2,
    maxRange: resolveUnifiedGridAttackRangeUnits(makeAttack({ rangeStage: 2 }))
  });
  const profile = makeProfile([stageTwo]);
  const target = { id: "plant-two-columns-away", alive: true };
  const contact = advanceUnifiedCombat(createUnifiedCombatState(), {
    profile, deltaMs: 1, target,
    distance: resolveUnifiedGridCellDistance({ attackerColumn: 2, targetColumn: 4, cellSizePx: 1 })
  });
  assert.equal(contact.events.some((event) => event.type === "attack-start"), true,
    "stage 2 reaches a target two columns away with one empty column between");
  const beyond = advanceUnifiedCombat(createUnifiedCombatState(), {
    profile, deltaMs: 1, target,
    distance: resolveUnifiedGridCellDistance({ attackerColumn: 2, targetColumn: 5, cellSizePx: 1 })
  });
  assert.equal(beyond.events.some((event) => event.type === "attack-start"), false,
    "stage 2 does not reach beyond its one-empty-cell boundary");
});

test("projectiles use the same eight grid-distance stages as direct attacks", () => {
  assert.doesNotThrow(() => validateUnifiedCombatProfile(makeProfile([makeAttack({ rangeStage: 8 })])));
  assert.doesNotThrow(() => validateUnifiedCombatProfile(makeProfile([makeAttack({ rangeStage: 2, means: "projectile", projectile: { id: "shot" } })])));
  assert.equal(resolveUnifiedAttackRangePx(makeAttack({ rangeStage: 2, means: "projectile" }), 160), 321);
});


test("authored grid-cell contact range never expands through legacy hysteresis", () => {
  const attack = makeAttack({
    rangeStage: 1,
    maxRange: 1,
    rangeHysteresis: 200
  });
  const profile = makeProfile([attack]);
  const target = { id: "plant-one-cell-away", alive: true };
  const state = createUnifiedCombatState();

  const outside = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 160
  });
  assert.equal(outside.events.some((event) => event.type === "attack-start"), false,
    "zero empty cells must not reach across a full 160px grid cell");

  const contact = advanceUnifiedCombat(state, {
    profile, deltaMs: 1, target, distance: 1
  });
  assert.equal(contact.events.some((event) => event.type === "attack-start"), true,
    "the monster may attack at the exact contact boundary");
});

test("authored contact attack is cancelled at release if a full cell gap opens", () => {
  const attack = makeAttack({
    rangeStage: 1,
    maxRange: 1,
    rangeHysteresis: 200
  });
  const profile = makeProfile([attack]);
  const state = createUnifiedCombatState();
  const target = { id: "plant-1", alive: true };

  advanceUnifiedCombat(state, { profile, deltaMs: 1, target, distance: 1 });
  const release = advanceUnifiedCombat(state, {
    profile, deltaMs: 1400, target, distance: 160
  });

  assert.equal(release.events.some((event) => event.type === "direct-attack-release"), false);
  assert.equal(release.events.some((event) => event.type === "attack-missed"), true);
});


test("unified combat target distance uses character bounds instead of visual effects bounds", () => {
  const target = resolveUnifiedTargetBodyBounds({
    characterBounds: { x: 0, y: -80, width: 64, height: 80 },
    centerX: 320,
    scaleX: -1,
    fallbackBounds: { centerX: 320, width: 150, centerY: 210, height: 120 }
  });
  assert.deepEqual(target, { centerX: 320, width: 64, centerY: 210, height: 120 });
  assert.equal(resolveUnifiedEdgeDistance({
    attackerX: 0, targetX: target.centerX,
    attackerWidthPx: 64, targetWidthPx: target.width
  }), 256);
});

test("unified combat target bounds preserve legacy visual fallback when no character bounds exist", () => {
  assert.deepEqual(resolveUnifiedTargetBodyBounds({
    characterBounds: null,
    centerX: 100,
    scaleX: 1,
    fallbackBounds: { centerX: 100, width: 180, centerY: 220, height: 140 }
  }), { centerX: 100, width: 180, centerY: 220, height: 140 });
});


test("zero-cell attack range requires monster and plant to occupy the same board cell", () => {
  assert.equal(resolveUnifiedGridCellDistance({
    attackerColumn: 3, targetColumn: 3, cellSizePx: 160
  }), 0, "same cell is exact contact");
  assert.equal(resolveUnifiedGridCellDistance({
    attackerColumn: 3, targetColumn: 4, cellSizePx: 160
  }), 160, "one adjacent column is not the same cell");
  assert.equal(resolveUnifiedGridCellDistance({
    attackerColumn: 3, targetColumn: 5, cellSizePx: 160
  }), 320, "two columns of separation remain two cell widths");
  assert.throws(() => resolveUnifiedGridCellDistance({
    attackerColumn: 3, targetColumn: 4, cellSizePx: 0
  }), /INVALID_UNIFIED_GRID_CELL_DISTANCE/);
});
