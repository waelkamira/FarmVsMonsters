import test from "node:test";
import assert from "node:assert/strict";
import {
  isSingleImageMonsterJumpEnabled,
  resolveSingleImageMonsterJumpRandomRanges,
  resolveSingleImageMonsterAuthoredMotion,
  resolveSingleImageMonsterMotionState,
  resolveSingleImageMonsterStatus,
  resolveSingleImageMonsterVisualState
} from "../game/studio/singleImageMonsterRuntime.mjs";

test("maps supported incoming plant effect IDs to single-image status slots", () => {
  assert.equal(resolveSingleImageMonsterStatus(["fire"]), "burn");
  assert.equal(resolveSingleImageMonsterStatus(["ice"]), "freeze");
  assert.equal(resolveSingleImageMonsterStatus(["shock"]), "electric-shock");
  assert.equal(resolveSingleImageMonsterStatus(["toxin"]), "poison");
  assert.equal(resolveSingleImageMonsterStatus(["blast"]), "explosion");
  assert.equal(resolveSingleImageMonsterStatus(["stun-stars"]), "stun-stars");
  assert.equal(resolveSingleImageMonsterStatus(["slow"]), null);
});

test("death overrides lingering freeze, status and hit timers", () => {
  assert.equal(resolveSingleImageMonsterVisualState({
    alive: false, freezeStage: 2, status: "burn", statusUntil: 9000,
    hitUntil: 9000, now: 1000, isEating: true, movementState: "run"
  }), "death");
});

test("freeze and active status take precedence over hit and movement", () => {
  assert.equal(resolveSingleImageMonsterVisualState({
    freezeStage: 1, status: "burn", statusUntil: 9000, hitUntil: 9000,
    now: 1000, movementState: "run"
  }), "freeze");
  assert.equal(resolveSingleImageMonsterVisualState({
    status: "poison", statusUntil: 9000, hitUntil: 9000, now: 1000,
    movementState: "walk"
  }), "poison");
});

test("expired status returns to hit, attack, jump or locomotion state", () => {
  const base = { status: "burn", statusUntil: 900, now: 1000 };
  assert.equal(resolveSingleImageMonsterVisualState({ ...base, hitUntil: 1200 }), "hit");
  assert.equal(resolveSingleImageMonsterVisualState({ ...base, isEating: true }), "attack");
  assert.equal(resolveSingleImageMonsterVisualState({ ...base, isJumping: true }), "jump");
  assert.equal(resolveSingleImageMonsterVisualState({ ...base, movementState: "run" }), "run");
  assert.equal(resolveSingleImageMonsterVisualState({ ...base, movementState: "unknown" }), "idle");
});

test("jump cycle starts, lifts, lands and returns to grounded movement", async () => {
  const { resolveSingleImageMonsterJumpStep } = await import("../game/studio/singleImageMonsterRuntime.mjs");
  const started = resolveSingleImageMonsterJumpStep({
    isJumping: false, cooldownMs: 20, elapsedMs: 0, durationMs: 500,
    deltaMs: 40, speedMultiplier: 1.12, visualHeight: 34, visualScale: 0.8,
    nextDurationMs: 500, nextCooldownMs: 2400
  });
  assert.equal(started.jumpStarted, true);
  assert.equal(started.isJumping, true);
  assert.ok(started.jumpOffset < 0);
  assert.equal(started.movementMultiplier, 1.12);
  const landed = resolveSingleImageMonsterJumpStep({
    isJumping: true, cooldownMs: 800, elapsedMs: 480, durationMs: 500,
    deltaMs: 40, speedMultiplier: 1.12, visualHeight: 34, visualScale: 0.8,
    nextDurationMs: null, nextCooldownMs: 2400
  });
  assert.equal(landed.jumpLanded, true);
  assert.equal(landed.isJumping, false);
  assert.equal(landed.jumpOffset, 0);
  assert.equal(landed.cooldownMs, 2400);
});

test("disabled jump stays grounded and does not alter movement speed", async () => {
  const { resolveSingleImageMonsterJumpStep } = await import("../game/studio/singleImageMonsterRuntime.mjs");
  const result = resolveSingleImageMonsterJumpStep({
    isJumping: true, cooldownMs: 800, elapsedMs: 150, durationMs: 500,
    deltaMs: 30, enabled: false
  });
  assert.equal(result.isJumping, false);
  assert.equal(result.elapsedMs, 0);
  assert.equal(result.jumpOffset, 0);
  assert.equal(result.movementMultiplier, 1);
});


test("monster jump random ranges fall back safely when combat profiles omit timing fields", () => {
  assert.deepEqual(resolveSingleImageMonsterJumpRandomRanges({}), {
    durationMinMs: 480, durationMaxMs: 640,
    cooldownMinMs: 1800, cooldownMaxMs: 3000
  });
});

test("monster jump random ranges preserve valid authored bounds and repair invalid bounds", () => {
  assert.deepEqual(resolveSingleImageMonsterJumpRandomRanges({
    jumpDurationMinMs: 520, jumpDurationMaxMs: 720,
    jumpResetCooldownMinMs: 2100, jumpResetCooldownMaxMs: 3300
  }), {
    durationMinMs: 520, durationMaxMs: 720,
    cooldownMinMs: 2100, cooldownMaxMs: 3300
  });
  assert.deepEqual(resolveSingleImageMonsterJumpRandomRanges({
    jumpDurationMinMs: 700, jumpDurationMaxMs: 500,
    jumpResetCooldownMinMs: undefined, jumpResetCooldownMaxMs: 2800
  }), {
    durationMinMs: 480, durationMaxMs: 640,
    cooldownMinMs: 1800, cooldownMaxMs: 3000
  });
});


test("routes each visual status to its dedicated full-sprite motion state", () => {
  for (const state of ["burn", "freeze", "electric-shock", "poison", "stun-stars", "explosion", "land", "death", "spawn", "attack", "walk", "run", "jump"]) {
    assert.equal(resolveSingleImageMonsterMotionState(state), state);
  }
  assert.equal(resolveSingleImageMonsterMotionState("hit"), "hurt");
});


test("status event timelines can apply their own matching motion overrides without masking higher-priority states", () => {
  const burnMotion = { state: "burn", override: { sway: 18 }, until: 2000 };
  assert.equal(resolveSingleImageMonsterAuthoredMotion({
    eventMotion: burnMotion, resolvedVisualState: "burn", statusHasPriority: true, alive: true, now: 1000
  }), burnMotion);
  const hurtMotion = { state: "hurt", until: 2000 };
  assert.equal(resolveSingleImageMonsterAuthoredMotion({
    eventMotion: hurtMotion, resolvedVisualState: "hit", statusHasPriority: true, alive: true, now: 1000
  }), hurtMotion);
  assert.equal(resolveSingleImageMonsterAuthoredMotion({
    eventMotion: { state: "hurt", until: 2000 }, resolvedVisualState: "freeze", statusHasPriority: true, alive: true, now: 1000
  }), null);
  assert.equal(resolveSingleImageMonsterAuthoredMotion({
    eventMotion: burnMotion, resolvedVisualState: "burn", statusHasPriority: true, alive: true, now: 2000
  }), null);
  const deathMotion = { state: "death", until: 3000 };
  assert.equal(resolveSingleImageMonsterAuthoredMotion({
    eventMotion: deathMotion, resolvedVisualState: "death", statusHasPriority: true, alive: false, now: 1000
  }), deathMotion);
  assert.equal(resolveSingleImageMonsterAuthoredMotion({
    eventMotion: burnMotion, resolvedVisualState: "death", statusHasPriority: true, alive: false, now: 1000
  }), null);
});


test("disabled jump toggle rejects stale authored jump motion", () => {
  const staleJump = { state: "jump", until: 2000 };
  assert.equal(resolveSingleImageMonsterAuthoredMotion({
    eventMotion: staleJump, resolvedVisualState: "walk", alive: true, now: 1000, jumpEnabled: false
  }), null);
  assert.equal(resolveSingleImageMonsterAuthoredMotion({
    eventMotion: staleJump, resolvedVisualState: "walk", alive: true, now: 1000, jumpEnabled: true
  }), staleJump);
});

test("monster jump is opt-in for every runtime type and never defaults on", () => {
  assert.equal(isSingleImageMonsterJumpEnabled(undefined), false);
  assert.equal(isSingleImageMonsterJumpEnabled(null), false);
  assert.equal(isSingleImageMonsterJumpEnabled({}), false);
  assert.equal(isSingleImageMonsterJumpEnabled({ enabled: true, jump: false }), false);
  assert.equal(isSingleImageMonsterJumpEnabled({ enabled: true, jump: true }), true);
});

test("single-image jump toggle cannot be bypassed by an authored jump event", () => {
  assert.equal(isSingleImageMonsterJumpEnabled({ enabled: true, jump: false }), false);
  assert.equal(isSingleImageMonsterJumpEnabled({ enabled: true, jump: false, states: { jump: true } }), false);
  assert.equal(isSingleImageMonsterJumpEnabled({ enabled: true, jump: true, states: { jump: false } }), false);
  assert.equal(isSingleImageMonsterJumpEnabled({ enabled: false, jump: true }), false);
  assert.equal(isSingleImageMonsterJumpEnabled({ enabled: true, jump: true }), true);
});
