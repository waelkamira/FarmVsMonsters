import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { convertFxKitProfileToSkeletalRig, FX_KIT_ATTACK_PRESETS } from "../game/studio/fxKitAdapter.mjs";
const base = { partAssetId: "plant-part-001", canvas: { width: 240, height: 300 }, profile: {} };

test("converts FX Studio motion into the native skeletal rig contract", () => {
  const rig = convertFxKitProfileToSkeletalRig(base);
  assert.deepEqual(rig.bones.map((bone) => bone.id), ["root"]);
  assert.deepEqual(rig.bones[0].part, { assetId: "plant-part-001", frame: 0 });
  assert.deepEqual(rig.clips.map((clip) => clip.id), ["idle", "move", "attack", "hit", "death"]);
  assert.equal(rig.clips.find((clip) => clip.id === "idle").loop, true);
  assert.equal(rig.clips.find((clip) => clip.id === "attack").loop, false);
  assert.ok(rig.clips.every((clip) => clip.tracks[0].keyframes.length >= 2));
  assert.deepEqual(rig.attachments, []);
});
test("supports all supplied attack presets and scales the attack duration", () => {
  for (const preset of Object.keys(FX_KIT_ATTACK_PRESETS)) {
    const rig = convertFxKitProfileToSkeletalRig({ ...base, attackPreset: preset, profile: { attack: { power: 1.5, durScale: 1.2 } } });
    const attackClip = rig.clips.find((clip) => clip.id === "attack");
    assert.equal(attackClip.durationMs, Math.round(FX_KIT_ATTACK_PRESETS[preset].dur * FX_KIT_ATTACK_PRESETS[preset].fireAt * 1.2));
    assert.equal(attackClip.tracks[0].keyframes.at(-1).timeMs, attackClip.durationMs);
  }
});
test("samples idle and move loops in normalized sprite space", () => {
  const rig = convertFxKitProfileToSkeletalRig({ ...base, profile: { move: { bob: .04, tilt: 5, idleAmp: .2 } } });
  const idle = rig.clips.find((clip) => clip.id === "idle").tracks[0].keyframes;
  const move = rig.clips.find((clip) => clip.id === "move").tracks[0].keyframes;
  assert.ok(Math.max(...move.map((frame) => Math.abs(frame.y))) > Math.max(...idle.map((frame) => Math.abs(frame.y))));
  for (const field of ["x","y","rotation","scaleX","scaleY"]) assert.ok(Math.abs(idle[0][field] - idle.at(-1)[field]) < 1e-8);
});
test("rejects unsafe IDs, dimensions, frames, rates and attack presets", () => {
  assert.throws(() => convertFxKitProfileToSkeletalRig({ ...base, partAssetId: "../bad" }), /partAssetId/);
  assert.throws(() => convertFxKitProfileToSkeletalRig({ ...base, canvas: { width: 0, height: 100 } }), /canvas.width/);
  assert.throws(() => convertFxKitProfileToSkeletalRig({ ...base, frame: 1.5 }), /frame/);
  assert.throws(() => convertFxKitProfileToSkeletalRig({ ...base, fps: 90 }), /fps/);
  assert.throws(() => convertFxKitProfileToSkeletalRig({ ...base, attackPreset: "teleport" }), /Unsupported/);
});

test("adds the muzzle attachment required by projectile plants", () => {
  const rig = convertFxKitProfileToSkeletalRig({ ...base, muzzle: { x: 180, y: 90 } });
  assert.equal(rig.attachments[0].id, "muzzle");
  assert.equal(rig.attachments[0].boneId, "root");
  assert.equal(rig.attachments[0].x, 180);
  assert.equal(rig.attachments[0].y, 90);
});

test("Studio asset details expose the importer and persist through the existing registry API", () => {
  const page = fs.readFileSync("app/studio/assets/[id]/page.js", "utf8");
  const importer = fs.readFileSync("app/studio/FxKitProfileImporter.jsx", "utf8");
  assert.match(page, /FxKitProfileImporter/);
  assert.match(importer, /convertFxKitProfileToSkeletalRig/);
  assert.match(importer, /form\.set\("rigProfile"/);
  assert.match(importer, /fetch\("\/api\/studio\/assets"/);
});

test("Studio importer validates profile objects and exposes a conversion preview before save", () => {
  const importer = fs.readFileSync("app/studio/FxKitProfileImporter.jsx", "utf8");
  assert.match(importer, /Object\.values\(parsed\.profiles\)\.some/);
  assert.match(importer, /const preview = useMemo/);
  assert.match(importer, /معاينة التحويل/);
  assert.match(importer, /!preview\.rig/);
});

test("FX Studio importer provides a live Phaser skeletal preview before save", () => {
  const importer = fs.readFileSync("app/studio/FxKitProfileImporter.jsx", "utf8");
  const preview = fs.readFileSync("app/studio/FxKitLivePreview.jsx", "utf8");
  assert.match(importer, /FxKitLivePreview/);
  assert.match(preview, /createPhaserSkeletalRig/);
  assert.match(preview, /setPlayback/);
  assert.match(preview, /تحديد إطار الحركة/);
  assert.match(preview, /معاينة غير محفوظة/);
});
