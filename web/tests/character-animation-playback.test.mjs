import test from "node:test";
import assert from "node:assert/strict";
import { shouldPlayCharacterAnimation } from "../game/studio/characterAnimationPlayback.mjs";
import { resolveCharacterAnimationState } from "../game/studio/characterAnimationStateRuntime.mjs";

const completedAttack = {
  currentState: "attack",
  resolvedState: "attack",
  currentAnimationKey: "studio-monster-test-state-attack",
  animationKey: "studio-monster-test-state-attack",
  currentPlaying: false,
  currentLoop: false
};

test("completed one-shot animation remains on its final frame", () => {
  assert.equal(shouldPlayCharacterAnimation(completedAttack), false);
});

test("a new gameplay event can explicitly restart the same one-shot animation", () => {
  assert.equal(shouldPlayCharacterAnimation({ ...completedAttack, forceRestart: true }), true);
});

test("changing from a completed one-shot to another state starts the new animation", () => {
  assert.equal(shouldPlayCharacterAnimation({
    ...completedAttack,
    currentState: "death",
    resolvedState: "idle",
    currentAnimationKey: "studio-monster-test-state-death",
    animationKey: "studio-monster-test-state-idle"
  }), true);
});

test("a stopped looping animation restarts instead of being mistaken for a held one-shot", () => {
  assert.equal(shouldPlayCharacterAnimation({ ...completedAttack, currentLoop: true }), true);
});

test("an animation that is already playing is not restarted on every update", () => {
  assert.equal(shouldPlayCharacterAnimation({ ...completedAttack, currentPlaying: true }), false);
});

test("repeated death-state resolution does not restart a completed death one-shot", () => {
  const resolvedState = resolveCharacterAnimationState({
    requestedState: "death",
    availableStates: ["idle", "death"],
    currentState: "death",
    currentPlaying: false,
    currentLoop: false,
    alive: false
  });
  assert.equal(resolvedState, "death");
  assert.equal(shouldPlayCharacterAnimation({
    currentState: "death",
    resolvedState,
    currentAnimationKey: "studio-monster-test-state-death",
    animationKey: "studio-monster-test-state-death",
    currentPlaying: false,
    currentLoop: false
  }), false);
});

test("repeated attack-state polling holds a completed one-shot until a new event restarts it", () => {
  const resolvedState = resolveCharacterAnimationState({
    requestedState: "attack",
    availableStates: ["idle", "attack"],
    currentState: "attack",
    currentPlaying: false,
    currentLoop: false,
    attacking: true
  });
  assert.equal(resolvedState, "attack");
  const playback = {
    currentState: "attack",
    resolvedState,
    currentAnimationKey: "studio-monster-test-state-attack",
    animationKey: "studio-monster-test-state-attack",
    currentPlaying: false,
    currentLoop: false
  };
  assert.equal(shouldPlayCharacterAnimation(playback), false);
  assert.equal(shouldPlayCharacterAnimation({ ...playback, forceRestart: true }), true);
});
