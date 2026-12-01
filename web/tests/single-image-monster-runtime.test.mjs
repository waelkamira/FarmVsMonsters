import test from "node:test";
import assert from "node:assert/strict";
import {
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
