import test from "node:test";
import assert from "node:assert/strict";
import { collectSkeletalClipEvents, createSkeletalRigProfile, evaluateSkeletalClip } from "../game/studio/skeletalAnimation.mjs";
import { createSkeletalAnimationController } from "../game/studio/animationStateMachine.mjs";

const rig = (clipOverrides = {}, keyOverrides = {}) => ({
  version: 1,
  bones: [{ id: "root", parentId: null }],
  clips: [{ id: "a", durationMs: 1000, loop: false,
    tracks: [{ boneId: "root", keyframes: [{ timeMs: 0, x: 0, ...keyOverrides }, { timeMs: 1000, x: 100 }] }], ...clipOverrides }]
});

test("keyframes without ease behave exactly like before (linear) and do not gain an ease field", () => {
  const profile = createSkeletalRigProfile(rig());
  assert.equal(profile.clips[0].tracks[0].keyframes[0].ease, undefined);
  assert.equal(evaluateSkeletalClip(profile, "a", 500).bones.root.x, 50);
});
test("ease in/out/inout/stepped reshape the segment that starts at the key", () => {
  const at = (ease) => evaluateSkeletalClip(createSkeletalRigProfile(rig({}, { ease })), "a", 500).bones.root.x;
  assert.equal(at("in"), 25);
  assert.equal(at("out"), 75);
  assert.equal(at("inout"), 50);
  assert.equal(at("stepped"), 0);
  assert.equal(at("linear"), 50);
});
test("unknown ease values are rejected", () => {
  assert.throws(() => createSkeletalRigProfile(rig({}, { ease: "bounce" })), /ease/);
});
test("clip events are validated, sorted and capped", () => {
  const profile = createSkeletalRigProfile(rig({ events: [{ type: "hit", timeMs: 800 }, { id: "f", type: "fire", timeMs: 300, data: "pea" }] }));
  assert.deepEqual(profile.clips[0].events.map((event) => event.type), ["fire", "hit"]);
  assert.equal(profile.clips[0].events[0].data, "pea");
  assert.throws(() => createSkeletalRigProfile(rig({ events: [{ type: "fire", timeMs: 5000 }] })), /timeMs/);
  assert.throws(() => createSkeletalRigProfile(rig({ events: [{ type: "bad type!", timeMs: 1 }] })), /type/);
  assert.throws(() => createSkeletalRigProfile(rig({ events: Array.from({ length: 33 }, (_, i) => ({ id: "e" + i, type: "x", timeMs: 1 })) })), /at most 32/);
  assert.equal(createSkeletalRigProfile(rig()).clips[0].events, undefined);
});
test("events fire once when crossed; looping clips fire every cycle", () => {
  const once = { durationMs: 1000, loop: false, events: [{ id: "f", type: "fire", timeMs: 400 }] };
  assert.equal(collectSkeletalClipEvents(once, -1, 300).length, 0);
  assert.equal(collectSkeletalClipEvents(once, 300, 400).length, 1);
  assert.equal(collectSkeletalClipEvents(once, 400, 900).length, 0);
  assert.equal(collectSkeletalClipEvents(once, 900, 5000).length, 0);
  const loop = { ...once, loop: true };
  assert.equal(collectSkeletalClipEvents(loop, 900, 1500).length, 1);
  assert.equal(collectSkeletalClipEvents(loop, 0, 2500).length, 3);
  const start = { durationMs: 1000, loop: false, events: [{ id: "s", type: "spawn", timeMs: 0 }] };
  assert.equal(collectSkeletalClipEvents(start, -1, 16).length, 1);
});
test("animation controller invokes onEvent exactly once per authored event", () => {
  const seen = [];
  const controller = createSkeletalAnimationController(rig({ events: [{ id: "f", type: "fire", timeMs: 300 }] }), "a", { onEvent: (event, clip) => seen.push([event.type, clip]) });
  for (let i = 0; i < 100; i += 1) controller.update(16);
  assert.deepEqual(seen, [["fire", "a"]]);
  controller.restart();
  for (let i = 0; i < 40; i += 1) controller.update(16);
  assert.equal(seen.length, 2);
});
test("controller without onEvent keeps the old behaviour", () => {
  const controller = createSkeletalAnimationController(rig({ events: [{ id: "f", type: "fire", timeMs: 300 }] }), "a");
  assert.doesNotThrow(() => controller.update(500));
});
