import test from "node:test";
import assert from "node:assert/strict";
import { resolveCharacterAnimationState } from "../game/studio/characterAnimationStateRuntime.mjs";

const all = ["idle", "walk", "run", "jump", "attack", "hit", "death"];

test("death always wins and remains locked", () => {
  assert.equal(resolveCharacterAnimationState({
    requestedState: "walk", availableStates: all, currentState: "death",
    currentPlaying: false, alive: true
  }), "death");
  assert.equal(resolveCharacterAnimationState({
    requestedState: "death", availableStates: all, alive: false
  }), "death");
});

test("hit outranks attack and locomotion until its hold expires", () => {
  assert.equal(resolveCharacterAnimationState({
    requestedState: "walk", availableStates: all, hitUntil: 500, now: 300,
    attacking: true
  }), "hit");
  assert.equal(resolveCharacterAnimationState({
    requestedState: "walk", availableStates: all, currentState: "hit",
    currentPlaying: true, currentLoop: false, now: 900, hitUntil: 0
  }), "hit");
});

test("attack is selected while biting and a one-shot attack can finish", () => {
  assert.equal(resolveCharacterAnimationState({
    requestedState: "walk", availableStates: all, attacking: true
  }), "attack");
  assert.equal(resolveCharacterAnimationState({
    requestedState: "walk", availableStates: all, currentState: "attack",
    currentPlaying: true, currentLoop: false, moving: true
  }), "attack");
});

test("jump is selected during airborne movement and falls back when absent", () => {
  assert.equal(resolveCharacterAnimationState({
    requestedState: "jump", availableStates: all, moving: true
  }), "jump");
  assert.equal(resolveCharacterAnimationState({
    requestedState: "jump", availableStates: ["idle", "walk"], moving: true
  }), "walk");
});

test("movement falls back safely when run or walk is not authored", () => {
  assert.equal(resolveCharacterAnimationState({
    requestedState: "run", availableStates: ["idle", "walk"], moving: true
  }), "walk");
  assert.equal(resolveCharacterAnimationState({
    requestedState: "walk", availableStates: ["idle"], moving: true
  }), "idle");
});

test("a single available pose remains usable and missing states return null", () => {
  assert.equal(resolveCharacterAnimationState({
    requestedState: "attack", availableStates: ["idle"]
  }), "idle");
  assert.equal(resolveCharacterAnimationState({
    requestedState: "death", availableStates: ["idle"], alive: false
  }), null);
});

test("monster movement chooses walk at normal speed and run above the speed threshold", async () => {
  const { resolveCharacterMovementState } = await import("../game/studio/characterAnimationStateRuntime.mjs");
  const availableStates = ["idle", "walk", "run"];
  assert.equal(resolveCharacterMovementState({ speed: 8, runThreshold: 18, availableStates }), "walk");
  assert.equal(resolveCharacterMovementState({ speed: 22, runThreshold: 18, availableStates }), "run");
  assert.equal(resolveCharacterMovementState({ speed: 22, runThreshold: 18, availableStates: ["idle", "walk"] }), "walk");
  assert.equal(resolveCharacterMovementState({ speed: 8, runThreshold: 18, availableStates: ["idle", "run"] }), "run");
});
