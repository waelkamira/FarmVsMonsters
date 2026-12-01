import { createSkeletalRigProfile } from "./skeletalAnimation.mjs";

const EASE = Object.freeze({
  lin: (t) => t,
  out: (t) => 1 - (1 - t) ** 2,
  in: (t) => t * t,
  inout: (t) => t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2
});
const NEUTRAL = Object.freeze({ x: 0, y: 0, r: 0, sx: 1, sy: 1 });
const key = (t, pose = {}, e = "inout") => ({ t, ...pose, e });

export const FX_KIT_ATTACK_PRESETS = Object.freeze({
  lob: { fireAt: 0.40, dur: 900, keys: [key(0), key(.22,{x:-.03,r:-8,sx:.96,sy:1.05}),key(.38,{x:-.05,r:-12,sx:.93,sy:1.08}),key(.46,{x:.03,r:6,sx:1.07,sy:.93},"out"),key(.60,{x:-.04,r:-4,sx:.97,sy:1.03}),key(.82,{x:.01,r:1}),key(1)] },
  shoot: { fireAt: 0.30, dur: 700, keys: [key(0),key(.20,{x:-.025,r:-6,sx:.96,sy:1.04}),key(.30,{x:.02,r:4,sx:1.06,sy:.94},"out"),key(.46,{x:-.06,r:-7,sx:.95,sy:1.05}),key(.75,{x:.01,r:1}),key(1)] },
  thrust: { fireAt: 0.40, dur: 750, keys: [key(0),key(.25,{x:-.04,r:-5}),key(.40,{x:.09,r:4,sx:1.04,sy:.97},"out"),key(.60,{x:.05,r:2}),key(1)] },
  whip: { fireAt: 0.45, dur: 800, keys: [key(0),key(.30,{x:-.03,r:-10}),key(.45,{x:.05,r:14,sx:1.08,sy:.95},"out"),key(.70,{x:.01,r:2}),key(1)] },
  swing: { fireAt: 0.40, dur: 700, keys: [key(0),key(.25,{x:-.03,r:-9}),key(.40,{x:.05,r:12,sx:1.05,sy:.96},"out"),key(.65,{x:.02,r:3}),key(1)] },
  smash: { fireAt: 0.50, dur: 1100, keys: [key(0),key(.35,{x:-.02,y:-.025,r:-7,sx:.97,sy:1.04}),key(.50,{x:.03,y:.01,r:8,sx:1.06,sy:.93},"in"),key(.65,{x:.02,r:3}),key(1)] },
  ram: { fireAt: 0.45, dur: 1000, keys: [key(0),key(.25,{x:-.06,r:-2,sx:.97}),key(.45,{x:.30,r:2,sx:1.03},"in"),key(.58,{x:.28}),key(1)] }
});
const HIT_KEYS = [key(0), key(.25,{x:-.04,r:-4,sx:.95,sy:1.05},"out"), key(1)];
const DEATH_KEYS = [key(0), key(1,{x:-.05,y:.08,r:80,sy:.9},"in")];

function finite(value, fallback, min, max, field) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number) || number < min || number > max) throw new RangeError(field + " must be between " + min + " and " + max + ".");
  return number;
}
function sampleKeys(keys, progress) {
  const t = Math.max(0, Math.min(1, progress));
  if (t <= keys[0].t) return { ...NEUTRAL, ...keys[0] };
  for (let index = 1; index < keys.length; index += 1) {
    const from = keys[index - 1], to = keys[index];
    if (t <= to.t) {
      const amount = (EASE[to.e] || EASE.inout)((t - from.t) / (to.t - from.t || 1));
      const a = { ...NEUTRAL, ...from }, b = { ...NEUTRAL, ...to };
      return Object.fromEntries(["x","y","r","sx","sy"].map((field) => [field, a[field] + (b[field] - a[field]) * amount]));
    }
  }
  return { ...NEUTRAL, ...keys[keys.length - 1] };
}
function rootKeyframe(pose, timeMs, height) {
  return { timeMs, x: pose.x * height, y: pose.y * height, rotation: pose.r, scaleX: pose.sx, scaleY: pose.sy };
}
// The shake multipliers MUST be integers: phase runs 0..2π, so only whole cycles make the
// last keyframe equal the first and keep the loop seamless when shake > 0.
const SHAKE_X_CYCLES = 12;
const SHAKE_Y_CYCLES = 13;
function sampleLoop(move, phase, amplitude) {
  const sin = Math.sin(phase), double = Math.sin(phase * 2), abs = Math.abs(sin);
  const jitter = (move.shake || 0) * .01 * amplitude;
  return {
    x: Math.sin(phase * SHAKE_X_CYCLES) * jitter,
    y: -abs * move.bob * amplitude + Math.cos(phase * SHAKE_Y_CYCLES) * jitter,
    r: (move.lean || 0) * Math.min(1, amplitude * 1.5) + sin * move.tilt * amplitude,
    sx: 1 + double * move.squash * amplitude - (move.stretch || 0) * .5 * abs * amplitude,
    sy: 1 - double * move.squash * amplitude + (move.stretch || 0) * abs * amplitude
  };
}

/** Adapt FX Studio whole-sprite motion to the game's native Phaser 3.90 skeletal-rig format. */
export function convertFxKitProfileToSkeletalRig({ partAssetId, canvas, frame = 0, pivot = null, profile = {}, attackPreset = null, fps = 24, muzzle = null }) {
  if (typeof partAssetId !== "string" || !/^[a-z0-9][a-z0-9._:-]{0,63}$/.test(partAssetId)) throw new TypeError("partAssetId must be a stable Studio asset ID different from the rig owner asset.");
  const width = finite(canvas?.width, 256, 1, 4096, "canvas.width");
  const height = finite(canvas?.height, 256, 1, 4096, "canvas.height");
  if (!Number.isInteger(width) || !Number.isInteger(height)) throw new RangeError("Canvas dimensions must be integers.");
  const frameIndex = finite(frame, 0, 0, 10000, "frame");
  if (!Number.isInteger(frameIndex)) throw new RangeError("frame must be an integer.");
  const rate = finite(fps, 24, 1, 60, "fps");
  if (!Number.isInteger(rate)) throw new RangeError("fps must be an integer.");

  const move = profile.move || {};
  const speed = finite(move.speed, 9, .2, 60, "move.speed");
  const moveDuration = Math.max(100, Math.round((Math.PI * 2 / speed) * 1000));
  const idleAmplitude = finite(move.idleAmp, .25, 0, 1, "move.idleAmp");
  const motion = {
    bob: finite(move.bob, .018, 0, .2, "move.bob"),
    tilt: finite(move.tilt, 3.5, 0, 45, "move.tilt"),
    squash: finite(move.squash, .03, 0, .3, "move.squash"),
    stretch: finite(move.stretch, 0, 0, .3, "move.stretch"),
    lean: finite(move.lean, 2, -45, 45, "move.lean"),
    shake: finite(move.shake, 0, 0, 10, "move.shake")
  };
  const sampleCount = Math.max(2, Math.min(120, Math.ceil(moveDuration * rate / 1000)));
  const loopKeys = (amplitude) => Array.from({ length: sampleCount + 1 }, (_, index) => {
    const timeMs = index === sampleCount ? moveDuration : Math.round(index * moveDuration / sampleCount);
    return rootKeyframe(sampleLoop(motion, (index / sampleCount) * Math.PI * 2, amplitude), timeMs, height);
  });

  const selectedAttack = attackPreset || profile.attack?.preset || "shoot";
  const attack = FX_KIT_ATTACK_PRESETS[selectedAttack];
  if (!attack) throw new RangeError("Unsupported FX Studio attack preset: " + selectedAttack + ".");
  const power = finite(profile.attack?.power, 1, 0, 3, "attack.power");
  const durationScale = finite(profile.attack?.durScale, 1, .1, 4, "attack.durScale");
  const fireAt = finite(attack.fireAt, .4, .05, 1, "attack.fireAt");
  const attackDuration = Math.round(attack.dur * fireAt * durationScale);
  const attackTimeline = attack.keys.filter((entry) => entry.t < fireAt);
  attackTimeline.push({ t: fireAt, ...sampleKeys(attack.keys, fireAt), e: "out" });
  const attackKeys = attackTimeline.map((entry) => {
    const pose = sampleKeys(attack.keys, entry.t);
    return rootKeyframe({
      x: pose.x * power, y: pose.y * power, r: pose.r * power,
      sx: 1 + (pose.sx - 1) * power, sy: 1 + (pose.sy - 1) * power
    }, Math.round((entry.t / fireAt) * attackDuration), height);
  });
  const makeClip = (id, durationMs, loop, keyframes) => ({ id, name: id, durationMs, fps: rate, loop, tracks: [{ boneId: "root", keyframes }] });
  // A launch point may legitimately sit slightly outside the sprite (long weapons), so allow a
  // generous margin instead of throwing; only absurd values are rejected.
  const attachments = muzzle ? [{
    id: "muzzle", name: "Projectile launch point", boneId: "root",
    x: finite(muzzle.x, width * .75, -width, width * 2, "muzzle.x"),
    y: finite(muzzle.y, height * .4, -height, height * 2, "muzzle.y"),
    rotation: 0, scaleX: 1, scaleY: 1
  }] : [];
  return createSkeletalRigProfile({
    version: 1,
    canvas: { width: Math.round(width), height: Math.round(height) },
    bones: [{
      id: "root", name: "Whole sprite", parentId: null,
      x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1,
      pivot: pivot || { x: width / 2, y: height },
      part: { assetId: partAssetId, frame: frameIndex }
    }],
    attachments, hitboxes: [],
    clips: [
      makeClip("idle", moveDuration, true, loopKeys(idleAmplitude)),
      makeClip("move", moveDuration, true, loopKeys(1)),
      makeClip("attack", attackDuration, false, attackKeys),
      makeClip("hit", 260, false, HIT_KEYS.map((entry) => rootKeyframe(sampleKeys(HIT_KEYS, entry.t), Math.round(entry.t * 260), height))),
      makeClip("death", 650, false, DEATH_KEYS.map((entry) => rootKeyframe(sampleKeys(DEATH_KEYS, entry.t), Math.round(entry.t * 650), height)))
    ]
  });
}
