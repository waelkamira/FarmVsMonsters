import test from "node:test";
import assert from "node:assert/strict";
import {
  RIG_PRESETS, addBone, addClip, addCutPart, addEvent, applyPreset, createEmptyDraft, deleteKeyframe, getDrawOrder,
  getSetupWorld, moveBoneOrder, moveKeyframe, pickBoneAt, removeBone, removeClip, removeEvent, sampleBoneLocal,
  setAttachment, setBoneParent, setPivotKeepImage, worldToBoneLocal, setHitbox, setKeyframeEase, toProfile, updateBone, updateClip, upsertKeyframe, uniqueId, slugifyId
} from "../game/studio/rigEditorModel.mjs";
import { evaluateSkeletalClip } from "../game/studio/skeletalAnimation.mjs";

function twoPartRig() {
  let draft = createEmptyDraft({ width: 200, height: 300 });
  draft = addCutPart(draft, { assetId: "p-body", name: "body", rect: { x: 50, y: 100, width: 100, height: 200 }, source: { width: 200, height: 300 } }).draft;
  draft = addCutPart(draft, { assetId: "p-head", name: "head", rect: { x: 70, y: 20, width: 60, height: 80 }, source: { width: 200, height: 300 }, parentId: "body", pivot: { x: 30, y: 80 } }).draft;
  return draft;
}

test("empty draft is a valid rig; ids are made safe and unique", () => {
  assert.doesNotThrow(() => toProfile(createEmptyDraft()));
  assert.equal(slugifyId("رأس"), "item");
  assert.equal(uniqueId("body", ["body", "body-2"]), "body-3");
});
test("cut parts keep the assembled rig identical to the source image layout", () => {
  const draft = twoPartRig();
  const world = getSetupWorld(draft);
  // body pivot (50,100) inside rect => source point (100,200); root origin = bottom-centre (100,300)
  assert.deepEqual([world.get("body").x, world.get("body").y], [0, -100]);
  assert.equal(world.get("head").x, 0);
  assert.ok(Math.abs(world.get("head").y - (-200)) < 1e-9, "head pivot (30,80) is at source (100,100) => -200 from root");
  assert.doesNotThrow(() => toProfile(draft));
});
test("reparenting keeps the bone where it is on screen and clears its tracks", () => {
  let draft = twoPartRig();
  draft = updateBone(draft, "body", { rotation: 30 });
  const before = getSetupWorld(draft).get("head");
  draft = upsertKeyframe(draft, "idle", "head", 0, { rotation: 5 });
  draft = setBoneParent(draft, "head", "root");
  const after = getSetupWorld(draft).get("head");
  assert.ok(Math.abs(before.x - after.x) < 0.01 && Math.abs(before.y - after.y) < 0.01 && Math.abs(before.rotation - after.rotation) < 0.01);
  assert.equal(draft.clips[0].tracks.length, 0);
  assert.throws(() => setBoneParent(twoPartRig(), "body", "head"), /حلقة|غير صالح/);
});
test("removing a bone re-parents children and drops its animation, attachments and hitboxes", () => {
  let draft = twoPartRig();
  draft = setAttachment(draft, { boneId: "body", x: 10, y: 10 });
  draft = setHitbox(draft, { boneId: "body", width: 30, height: 50 });
  draft = upsertKeyframe(draft, "idle", "body", 0, { rotation: 3 });
  draft = removeBone(draft, "body");
  assert.equal(draft.bones.find((bone) => bone.id === "head").parentId, "root");
  assert.equal(draft.attachments.length + draft.hitboxes.length + draft.clips[0].tracks.length, 0);
  assert.throws(() => removeBone(draft, "root"), /الجذر/);
  assert.doesNotThrow(() => toProfile(draft));
});
test("draw order follows the runtime (parent image, then children) and can be reordered", () => {
  let draft = twoPartRig();
  draft = addCutPart(draft, { assetId: "p-arm", name: "arm", rect: { x: 0, y: 0, width: 10, height: 10 }, source: { width: 200, height: 300 } }).draft;
  assert.deepEqual(getDrawOrder(draft), ["root", "body", "head", "arm"]);
  draft = moveBoneOrder(draft, "arm", -1);
  assert.deepEqual(getDrawOrder(draft), ["root", "arm", "body", "head"]);
});
test("keyframes snap to frames, inherit current values, can be eased, moved and deleted", () => {
  let draft = twoPartRig();
  draft = updateClip(draft, "idle", { durationMs: 1000, fps: 24 });
  draft = upsertKeyframe(draft, "idle", "head", 45, { rotation: 20 }, { ease: "out" });
  const key = draft.clips[0].tracks[0].keyframes[0];
  assert.equal(key.timeMs, 42);
  assert.equal(key.rotation, 20);
  assert.equal(key.ease, "out");
  draft = upsertKeyframe(draft, "idle", "head", 42, { x: 7 });
  assert.equal(draft.clips[0].tracks[0].keyframes.length, 1);
  assert.equal(draft.clips[0].tracks[0].keyframes[0].ease, "out", "ease survives value edits");
  draft = upsertKeyframe(draft, "idle", "head", 1000, { rotation: -10 });
  draft = moveKeyframe(draft, "idle", "head", 42, 500);
  assert.deepEqual(draft.clips[0].tracks[0].keyframes.map((entry) => entry.timeMs), [500, 1000]);
  draft = setKeyframeEase(draft, "idle", "head", 500, "linear");
  assert.equal(draft.clips[0].tracks[0].keyframes[0].ease, undefined);
  draft = deleteKeyframe(draft, "idle", "head", 500);
  draft = deleteKeyframe(draft, "idle", "head", 1000);
  assert.equal(draft.clips[0].tracks.length, 0);
  assert.doesNotThrow(() => toProfile(draft));
});
test("shrinking a clip clamps keys and events so the draft stays valid", () => {
  let draft = twoPartRig();
  draft = upsertKeyframe(draft, "idle", "head", 0, { rotation: 1 });
  draft = upsertKeyframe(draft, "idle", "head", 1200, { rotation: 9 });
  draft = addEvent(draft, "idle", { type: "fire", timeMs: 1200 }).draft;
  draft = updateClip(draft, "idle", { durationMs: 500 });
  const keys = draft.clips[0].tracks[0].keyframes;
  assert.equal(keys.at(-1).timeMs, 500);
  assert.equal(draft.clips[0].events[0].timeMs, 500);
  assert.doesNotThrow(() => toProfile(draft));
});
test("events can be added (frame-snapped), removed, and the last clip cannot be deleted", () => {
  let draft = twoPartRig();
  const added = addEvent(draft, "idle", { type: "hit", timeMs: 333 });
  draft = added.draft;
  assert.equal(draft.clips[0].events[0].timeMs, 333);
  draft = removeEvent(draft, "idle", added.eventId);
  assert.equal(draft.clips[0].events, undefined);
  assert.throws(() => removeClip(draft, "idle"), /واحدة/);
  const two = addClip(draft, { name: "attack" });
  assert.equal(removeClip(two.draft, "idle").clips[0].id, "attack");
});
test("every preset produces a valid rig; loop presets are seamless; strike adds a fire event", () => {
  for (const preset of RIG_PRESETS) {
    let draft = twoPartRig();
    draft = applyPreset(draft, "idle", preset.id, ["head"], { amplitude: 1.5 });
    const profile = toProfile(draft);
    const clip = profile.clips[0];
    assert.equal(clip.loop, preset.loop);
    const keys = clip.tracks[0].keyframes;
    assert.ok(keys.length >= 2, preset.id);
    if (preset.loop) for (const field of ["x", "y", "rotation", "scaleX", "scaleY"]) assert.ok(Math.abs(keys[0][field] - keys.at(-1)[field]) < 1e-6, preset.id + "." + field);
    if (preset.id === "strike") assert.ok(clip.events.some((event) => event.type === "fire"));
    if (preset.id === "fall") assert.ok(clip.events.some((event) => event.type === "death"));
    assert.doesNotThrow(() => evaluateSkeletalClip(profile, "idle", 100));
  }
});
test("applying a preset twice does not duplicate events", () => {
  let draft = twoPartRig();
  draft = applyPreset(draft, "idle", "strike", ["head"]);
  draft = applyPreset(draft, "idle", "strike", ["head"]);
  assert.equal(draft.clips[0].events.filter((event) => event.type === "fire").length, 1);
});
test("hit-testing returns the top-most part under the cursor and honours rotation", () => {
  const draft = twoPartRig();
  const profile = toProfile(draft);
  const pose = evaluateSkeletalClip(profile, "idle", 0);
  const sizes = { body: { width: 100, height: 200 }, head: { width: 60, height: 80 } };
  assert.equal(pickBoneAt(draft, pose.bones, sizes, 0, -250), "head");
  assert.equal(pickBoneAt(draft, pose.bones, sizes, 0, -50), "body");
  assert.equal(pickBoneAt(draft, pose.bones, sizes, 500, 500), null);
  const rotated = toProfile(updateBone(draft, "body", { rotation: 90 }));
  const rotatedPose = evaluateSkeletalClip(rotated, "idle", 0);
  assert.equal(pickBoneAt(draft, rotatedPose.bones, sizes, 0, -50), "body");
});
test("sampling returns setup pose when a bone has no keys", () => {
  const draft = updateBone(twoPartRig(), "head", { x: 4 });
  assert.equal(sampleBoneLocal(draft, "idle", "head", 0).x, 4);
});
test("limits are enforced with readable errors", () => {
  let draft = createEmptyDraft();
  for (let index = 0; index < 63; index += 1) draft = addBone(draft, { name: "b" }).draft;
  assert.throws(() => addBone(draft, { name: "extra" }), /64/);
  assert.throws(() => addBone(createEmptyDraft(), { name: "x", parentId: "nope" }), /الأم/);
});

test("moving the pivot keeps the picture exactly where it was (also when rotated and nested)", () => {
  let draft = twoPartRig();
  draft = updateBone(draft, "body", { rotation: 25, scaleX: 1.2 });
  draft = updateBone(draft, "head", { rotation: -10 });
  const topLeft = (d, id) => {
    const bone = d.bones.find((b) => b.id === id); const w = getSetupWorld(d).get(id); const r = w.rotation * Math.PI / 180;
    const x = -bone.pivot.x * w.scaleX, y = -bone.pivot.y * w.scaleY;
    return { x: w.x + x * Math.cos(r) - y * Math.sin(r), y: w.y + x * Math.sin(r) + y * Math.cos(r) };
  };
  const before = topLeft(draft, "head");
  const moved = setPivotKeepImage(draft, "head", { x: 5, y: 70 });
  const after = topLeft(moved, "head");
  assert.ok(Math.abs(before.x - after.x) < 0.05 && Math.abs(before.y - after.y) < 0.05, JSON.stringify([before, after]));
  assert.doesNotThrow(() => toProfile(moved));
});
test("worldToBoneLocal inverts the attachment transform", () => {
  const t = { x: 10, y: 20, rotation: 30, scaleX: 2, scaleY: 1.5 };
  const local = { x: 7, y: -4 };
  const r = t.rotation * Math.PI / 180;
  const world = { x: t.x + local.x * t.scaleX * Math.cos(r) - local.y * t.scaleY * Math.sin(r), y: t.y + local.x * t.scaleX * Math.sin(r) + local.y * t.scaleY * Math.cos(r) };
  const back = worldToBoneLocal(t, world);
  assert.ok(Math.abs(back.x - 7) < 0.01 && Math.abs(back.y + 4) < 0.01);
});
