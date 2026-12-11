import test from "node:test";
import assert from "node:assert/strict";
import {
  copyStudioAtlasAnimationFrame,
  createStudioAtlasAnimation,
  deleteStudioAtlasAnimation,
  getStudioAtlasFrameUsage,
  getUnassignedStudioAtlasFrames,
  insertStudioAtlasAnimationFrame,
  moveStudioAtlasAnimationFrame,
  removeStudioAtlasAnimationFrame,
  renameStudioAtlasAnimation,
  reorderStudioAtlasAnimationFrame,
  updateStudioAtlasAnimationFrameDuration,
  updateStudioAtlasAnimationSettings,
  recordStudioAtlasAnimationHistory,
  undoStudioAtlasAnimationHistory,
  redoStudioAtlasAnimationHistory,
  validateStudioAtlasAnimationEditor,
  getStudioAtlasAnimationSuggestions,
  inspectStudioAtlasAnimationReadiness,
  stepStudioAtlasAnimationPosition,
  setStudioAtlasAnimationFrameRange
} from "../game/studio/atlasAnimationEditor.mjs";

const frames = [{ name: "idle-0" }, { name: "hit-0" }, { name: "tail-0" }, { name: "unused-0" }];
const source = {
  idle: { frames: [{ frame: "idle-0" }], fps: 8, loop: true, vendorMeta: { keep: "yes" } },
  attack: { frames: [{ frame: "hit-0", durationMs: 90 }, { frame: "tail-0" }, { frame: "hit-0" }], frameDurationsMs: [90, 120, 80], fps: 12, loop: false },
  hurt: { frames: [{ frame: "idle-0" }], fps: 10, loop: false }
};

test("create, rename and delete animation cards without mutating unrelated clips", () => {
  const created = createStudioAtlasAnimation(source, "victory", { frames: [{ frame: "tail-0" }], fps: 10, loop: false });
  assert.deepEqual(created.victory.frames, [{ frame: "tail-0" }]);
  assert.deepEqual(created.idle, source.idle);
  const renamed = renameStudioAtlasAnimation(created, "victory", "celebrate");
  assert.ok(Object.hasOwn(renamed, "celebrate"));
  assert.deepEqual(renamed.idle, source.idle);
  const deleted = deleteStudioAtlasAnimation(renamed, "attack");
  assert.deepEqual(deleted.idle, source.idle);
  assert.deepEqual(deleted.hurt, source.hurt);
  assert.equal(Object.hasOwn(deleted, "attack"), false);
  assert.equal(source.attack.frames.length, 3);
});

test("insert, remove and reorder operate on the selected clip and keep frame durations aligned", () => {
  const inserted = insertStudioAtlasAnimationFrame(source, "attack", { frame: "idle-0", durationMs: 70 }, 1);
  assert.deepEqual(inserted.attack.frames.map((entry) => entry.frame), ["hit-0", "idle-0", "tail-0", "hit-0"]);
  assert.deepEqual(inserted.attack.frameDurationsMs, [90, 70, 120, 80]);
  const reordered = reorderStudioAtlasAnimationFrame(inserted, "attack", 0, 3);
  assert.deepEqual(reordered.attack.frames.map((entry) => entry.frame), ["idle-0", "tail-0", "hit-0", "hit-0"]);
  assert.deepEqual(reordered.attack.frameDurationsMs, [70, 120, 80, 90]);
  const removed = removeStudioAtlasAnimationFrame(reordered, "attack", 0);
  assert.deepEqual(removed.attack.frameDurationsMs, [120, 80, 90]);
  assert.deepEqual(source.attack.frames.map((entry) => entry.frame), ["hit-0", "tail-0", "hit-0"]);
  assert.deepEqual(source.attack.frameDurationsMs, [90, 120, 80]);
});

test("copy and move preserve cross-clip references and do not remove the atlas frame record", () => {
  const copied = copyStudioAtlasAnimationFrame(source, "attack", 0, "idle", 1);
  assert.deepEqual(copied.idle.frames.map((entry) => entry.frame), ["idle-0", "hit-0"]);
  assert.deepEqual(copied.attack, source.attack);
  const moved = moveStudioAtlasAnimationFrame(copied, "attack", 1, "hurt", 1);
  assert.deepEqual(moved.attack.frames.map((entry) => entry.frame), ["hit-0", "hit-0"]);
  assert.deepEqual(moved.hurt.frames.map((entry) => entry.frame), ["idle-0", "tail-0"]);
  assert.equal(moved.hurt.frames[1].durationMs, 120);
  assert.equal(frames.some((frame) => frame.name === "tail-0"), true);
});

test("manual Atlas start/end range replaces only the selected clip and preserves matching frame durations", () => {
  const atlasFrames = [
    { name: "idle-0", index: 0 },
    { name: "idle-1", index: 1 },
    { name: "hit-0", index: 2 },
    { name: "hit-1", index: 3 },
    { name: "tail-0", index: 4 }
  ];
  const ranged = setStudioAtlasAnimationFrameRange(source, "attack", atlasFrames, 2, 4);
  assert.deepEqual(ranged.attack.frames, [
    { frame: "hit-0" },
    { frame: "hit-1" },
    { frame: "tail-0" }
  ]);
  assert.deepEqual(ranged.attack.frameDurationsMs, [90, 83, 120]);
  assert.deepEqual(ranged.idle, source.idle);
  assert.deepEqual(source.attack.frames.map((entry) => entry.frame), ["hit-0", "tail-0", "hit-0"]);
});

test("manual range keeps an explicit per-reference duration ahead of the clip duration array", () => {
  const timed = {
    attack: {
      frames: [{ frame: "hit-0", durationMs: 155 }],
      frameDurationsMs: [100],
      fps: 10,
      loop: false
    }
  };
  const ranged = setStudioAtlasAnimationFrameRange(timed, "attack", [{ name: "hit-0", index: 0 }], 0, 0);
  assert.deepEqual(ranged.attack.frames, [{ frame: "hit-0" }]);
  assert.deepEqual(ranged.attack.frameDurationsMs, [155]);
  assert.deepEqual(timed.attack.frameDurationsMs, [100]);
});

test("manual Atlas ranges validate inclusive bounds and allow shared frames across animation states", () => {
  const atlasFrames = [
    { name: "idle-0", index: 0 },
    { name: "walk-0", index: 1 },
    { name: "walk-1", index: 2 }
  ];
  const ranged = setStudioAtlasAnimationFrameRange(source, "idle", atlasFrames, 1, 2);
  assert.deepEqual(ranged.idle.frames, [{ frame: "walk-0" }, { frame: "walk-1" }]);
  assert.throws(() => setStudioAtlasAnimationFrameRange(source, "idle", atlasFrames, 2, 1), /نطاق الإطارات/);
  assert.throws(() => setStudioAtlasAnimationFrameRange(source, "idle", atlasFrames, 0, 9), /إطارات موجودة في الأطلس/);
  assert.deepEqual(source.idle.frames, [{ frame: "idle-0" }]);
});

test("unassigned library excludes references used by any clip but keeps shared frame records", () => {
  assert.deepEqual(getUnassignedStudioAtlasFrames(frames, source), [{ name: "unused-0" }]);
  const afterDelete = deleteStudioAtlasAnimation(source, "idle");
  assert.deepEqual(getUnassignedStudioAtlasFrames(frames, afterDelete), [{ name: "unused-0" }]);
});

test("frame usage indexes all Atlas frames and reports shared references without treating them as errors", () => {
  const usage = getStudioAtlasFrameUsage(frames, source);
  assert.deepEqual(usage["idle-0"], ["idle", "hurt"]);
  assert.deepEqual(usage["hit-0"], ["attack"]);
  assert.deepEqual(usage["unused-0"], []);
});

test("undo and redo restore immutable animation snapshots and clear redo after a new edit", () => {
  const first = { idle: { frames: [{ frame: "idle-0" }], fps: 8, loop: true } };
  const second = { ...first, attack: { frames: [{ frame: "hit-0" }], fps: 12, loop: false } };
  const third = { ...second, hurt: { frames: [{ frame: "tail-0" }], fps: 10, loop: false } };
  const recorded = recordStudioAtlasAnimationHistory({ past: [], future: [] }, first);
  const undone = undoStudioAtlasAnimationHistory(recorded, second);
  assert.deepEqual(undone.animations, first);
  const redone = redoStudioAtlasAnimationHistory(undone.history, first);
  assert.deepEqual(redone.animations, second);
  const newEdit = recordStudioAtlasAnimationHistory(undone.history, first);
  assert.deepEqual(newEdit.future, []);
  assert.deepEqual(redoStudioAtlasAnimationHistory(newEdit, third).animations, third);
});

test("editor validation rejects empty/missing references but permits duplicate and shared references", () => {
  const valid = validateStudioAtlasAnimationEditor(frames, source);
  assert.equal(valid.valid, true);
  const invalid = validateStudioAtlasAnimationEditor(frames, {
    empty: { frames: [], fps: 10, loop: false },
    broken: { frames: [{ frame: "absent" }], fps: 10, loop: false }
  });
  assert.equal(invalid.valid, false);
  assert.deepEqual(invalid.errors.map((error) => error.code), ["empty-animation", "missing-frame"]);
});

test("per-frame duration editing updates the runtime timing array without mutating the source clip", () => {
  const updated = updateStudioAtlasAnimationFrameDuration(source, "attack", 1, 160);
  assert.deepEqual(updated.attack.frameDurationsMs, [90, 160, 80]);
  assert.equal(updated.attack.frames[1].durationMs, 160);
  assert.deepEqual(source.attack.frameDurationsMs, [90, 120, 80]);
  assert.throws(() => updateStudioAtlasAnimationFrameDuration(source, "attack", 1, 10), /16 و2000/);
});

test("editor preserves omitted loop fields accepted by the existing Atlas validator", () => {
  const legacyClip = { idle: { frames: [{ frame: "idle-0" }], fps: 10 } };
  assert.equal(validateStudioAtlasAnimationEditor([{ name: "idle-0" }], legacyClip).valid, true);
});

test("editor accepts the positive FPS range supported by Custom Trimmed Atlas data", () => {
  const slow = createStudioAtlasAnimation({}, "slow", { frames: [{ frame: "idle-0" }], fps: 0.5, loop: false });
  assert.equal(slow.slow.fps, 0.5);
  assert.equal(validateStudioAtlasAnimationEditor([{ name: "idle-0" }], slow).valid, true);
});

test("animation settings update without discarding opaque clip metadata", () => {
  const updated = updateStudioAtlasAnimationSettings(source, "idle", { fps: 14, loop: false });
  assert.equal(updated.idle.fps, 14);
  assert.equal(updated.idle.loop, false);
  assert.deepEqual(updated.idle.vendorMeta, { keep: "yes" });
  assert.deepEqual(updated.attack, source.attack);
});

test("animation suggestions prioritize existing metadata and group only explicit trailing-number frame-name patterns", () => {
  const atlasFrames = [
    { name: "hero_walk_10" }, { name: "hero_walk_2" }, { name: "hero_walk_1" },
    { name: "hero_attack_02" }, { name: "hero_attack_01" },
    { name: "stand-alone" }, { name: "spark" }
  ];
  const animations = { walk: { frames: [{ frame: "hero_walk_1" }], fps: 10, loop: true } };
  const suggestions = getStudioAtlasAnimationSuggestions(atlasFrames, animations);
  assert.deepEqual(suggestions.map((entry) => entry.name), ["attack"]);
  assert.deepEqual(suggestions[0].frames.map((entry) => entry.frame), ["hero_attack_01", "hero_attack_02"]);
  assert.equal(suggestions[0].source, "frame-name-pattern");
  assert.match(suggestions[0].explanation, /لم يُستخدم ترتيب الإطارات/);
});

test("animation suggestions never use physical atlas adjacency as evidence and ignore single unmatched frames", () => {
  const suggestions = getStudioAtlasAnimationSuggestions([
    { name: "walk_01" }, { name: "unrelated" }, { name: "walk_02" }, { name: "single_01" }
  ], {});
  assert.deepEqual(suggestions.map((entry) => entry.frames.map((frame) => frame.frame)), [
    ["walk_01", "walk_02"]
  ]);
});

test("readiness separates blocking errors from non-blocking unassigned-frame and source warnings", () => {
  const report = inspectStudioAtlasAnimationReadiness(
    [{ name: "idle_01" }, { name: "idle_02" }, { name: "unused" }],
    { idle: { frames: [{ frame: "idle_01" }, { frame: "idle_02" }], fps: 10, loop: true } },
    { sourceWarnings: ["Original metadata contains unsupported optional fields."] }
  );
  assert.equal(report.ready, true);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings.map((warning) => warning.code), ["unassigned-frames", "source-warning"]);
  assert.equal(report.counts.unassignedFrames, 1);
  const blocked = inspectStudioAtlasAnimationReadiness(
    [{ name: "idle_01" }],
    { idle: { frames: [{ frame: "missing" }], fps: 10, loop: true } }
  );
  assert.equal(blocked.ready, false);
  assert.deepEqual(blocked.errors.map((error) => error.code), ["missing-frame"]);
});

test("frame library usage resolves legacy numeric references before suggesting unassigned frames", () => {
  const atlasFrames = [{ name: "walk_01" }, { name: "walk_02" }, { name: "attack_01" }, { name: "attack_02" }];
  const animations = { walk: { frames: [0, { index: 1 }], fps: 10 } };
  const suggestions = getStudioAtlasAnimationSuggestions(atlasFrames, animations);
  assert.deepEqual(suggestions.map((entry) => entry.name), ["attack"]);
});

test("editor readiness accepts legacy numeric and indexed frame references resolved through Atlas order", () => {
  const report = inspectStudioAtlasAnimationReadiness(
    [{ name: "idle_01" }, { name: "idle_02" }],
    { idle: { frames: [0, { index: 1 }], fps: 10 } }
  );
  assert.equal(report.ready, true);
  assert.deepEqual(report.errors, []);
  assert.equal(report.counts.unassignedFrames, 0);
});

test("clip-local frame stepping wraps within the selected animation and never uses a global offset", () => {
  assert.equal(stepStudioAtlasAnimationPosition(0, -1, 3), 2);
  assert.equal(stepStudioAtlasAnimationPosition(2, 1, 3), 0);
  assert.equal(stepStudioAtlasAnimationPosition(1, 1, 3), 2);
  assert.equal(stepStudioAtlasAnimationPosition(99, -1, 3), 2);
  assert.equal(stepStudioAtlasAnimationPosition(4, 1, 0), 0);
});
