import {
  SKELETAL_EASES,
  createSkeletalRigProfile,
  evaluateSkeletalClip,
  snapSkeletalKeyframeTime
} from "./skeletalAnimation.mjs";

/**
 * Pure editing operations for the visual skeletal rig editor.
 * Every function takes a plain "draft" (the JSON shape of a rig profile) and returns a NEW draft,
 * so the React editor can keep history for undo/redo. Drafts are always kept valid by construction;
 * `toProfile` runs the real schema validator before anything is saved.
 */

const round3 = (value) => Math.round(value * 1000) / 1000;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const NEUTRAL = Object.freeze({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 });
const FIELDS = ["x", "y", "rotation", "scaleX", "scaleY"];
const ID_SAFE = /[^a-zA-Z0-9._:-]+/g;

export function cloneDraft(profile) {
  return JSON.parse(JSON.stringify(profile));
}

export function slugifyId(text, fallback = "item") {
  const slug = String(text || "").normalize("NFKD").replace(ID_SAFE, "-").replace(/^[^a-zA-Z0-9]+|-+$/g, "").slice(0, 40);
  return slug || fallback;
}

export function uniqueId(base, existing) {
  const taken = new Set(existing);
  const root = slugifyId(base);
  if (!taken.has(root)) return root;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = (root + "-" + index).slice(0, 64);
    if (!taken.has(candidate)) return candidate;
  }
  throw new RangeError("Could not generate a unique ID for " + base + ".");
}

function normalizeTransform(input, fallback = NEUTRAL) {
  const pick = (name, min, max) => round3(clamp(Number.isFinite(Number(input?.[name])) ? Number(input[name]) : fallback[name], min, max));
  return { x: pick("x", -8192, 8192), y: pick("y", -8192, 8192), rotation: pick("rotation", -36000, 36000), scaleX: pick("scaleX", 0.01, 20), scaleY: pick("scaleY", 0.01, 20) };
}

/** Starter rig: a root bone at the character's feet and one empty "idle" clip. */
export function createEmptyDraft({ width = 256, height = 256 } = {}) {
  return {
    version: 1,
    canvas: { width: Math.round(clamp(width, 1, 4096)), height: Math.round(clamp(height, 1, 4096)) },
    bones: [{ id: "root", name: "الجذر", parentId: null, ...NEUTRAL, pivot: { x: 0, y: 0 }, part: null }],
    attachments: [],
    hitboxes: [],
    clips: [{ id: "idle", name: "idle", durationMs: 1200, fps: 24, loop: true, tracks: [] }]
  };
}

export function getBone(draft, boneId) {
  return draft.bones.find((bone) => bone.id === boneId) || null;
}

export function getChildren(draft, boneId) {
  return draft.bones.filter((bone) => bone.parentId === boneId);
}

function descendantIds(draft, boneId) {
  const result = new Set();
  const visit = (id) => getChildren(draft, id).forEach((child) => { result.add(child.id); visit(child.id); });
  visit(boneId);
  return result;
}

/** Draw order identical to the Phaser runtime: a bone's own image first, then its children in array order. */
export function getDrawOrder(draft) {
  const order = [];
  const visit = (id) => {
    order.push(id);
    getChildren(draft, id).forEach((child) => visit(child.id));
  };
  const root = draft.bones.find((bone) => bone.parentId === null);
  if (root) visit(root.id);
  return order;
}

export function addBone(draft, { id, name, parentId = "root", part = null, pivot = { x: 0, y: 0 }, x = 0, y = 0, rotation = 0 } = {}) {
  if (draft.bones.length >= 64) throw new RangeError("الحد الأقصى 64 عظمة.");
  const parent = getBone(draft, parentId);
  if (!parent) throw new RangeError("العظمة الأم غير موجودة: " + parentId);
  const next = cloneDraft(draft);
  const boneId = uniqueId(id || name || "bone", next.bones.map((bone) => bone.id));
  next.bones.push({
    id: boneId, name: String(name || boneId).slice(0, 80), parentId,
    ...normalizeTransform({ x, y, rotation }), pivot: { x: round3(pivot.x), y: round3(pivot.y) },
    part: part ? { assetId: part.assetId, frame: Math.max(0, Math.round(part.frame || 0)) } : null
  });
  return { draft: next, boneId };
}

/**
 * Adds a part cut from the character's source image. The bone is positioned so the assembled rig
 * looks exactly like the original image (root origin = bottom-centre of the source frame).
 */
export function addCutPart(draft, { assetId, name, rect, source, parentId = "root", pivot = null }) {
  const pivotPoint = pivot || { x: rect.width / 2, y: rect.height / 2 };
  // Position is first computed in root space (root origin = bottom-centre of the source frame).
  const rootSpace = {
    x: rect.x + pivotPoint.x - source.width / 2,
    y: rect.y + pivotPoint.y - source.height
  };
  const added = addBone(draft, { id: name || assetId, name, parentId: "root", part: { assetId, frame: 0 }, pivot: pivotPoint, x: rootSpace.x, y: rootSpace.y });
  // A non-root parent needs the position expressed in the parent's space; reparenting keeps it in place.
  if (parentId !== "root") return { draft: setBoneParent(added.draft, added.boneId, parentId), boneId: added.boneId };
  return added;
}

export function updateBone(draft, boneId, patch) {
  const next = cloneDraft(draft);
  const bone = getBone(next, boneId);
  if (!bone) throw new RangeError("Unknown bone " + boneId);
  if (patch.name != null) bone.name = String(patch.name).slice(0, 80);
  Object.assign(bone, normalizeTransform({ ...bone, ...patch }, bone));
  if (patch.pivot) bone.pivot = { x: round3(clamp(patch.pivot.x, -4096, 4096)), y: round3(clamp(patch.pivot.y, -4096, 4096)) };
  if (patch.part !== undefined) bone.part = patch.part ? { assetId: patch.part.assetId, frame: Math.max(0, Math.round(patch.part.frame || 0)) } : null;
  return next;
}

/** Removes a bone; its children move up to its parent. Tracks, attachments and hitboxes on it are dropped. */
export function removeBone(draft, boneId) {
  const bone = getBone(draft, boneId);
  if (!bone) return draft;
  if (bone.parentId === null) throw new RangeError("لا يمكن حذف عظمة الجذر.");
  const next = cloneDraft(draft);
  next.bones.forEach((entry) => { if (entry.parentId === boneId) entry.parentId = bone.parentId; });
  next.bones = next.bones.filter((entry) => entry.id !== boneId);
  next.attachments = next.attachments.filter((entry) => entry.boneId !== boneId);
  next.hitboxes = next.hitboxes.filter((entry) => entry.boneId !== boneId);
  next.clips.forEach((clip) => { clip.tracks = clip.tracks.filter((track) => track.boneId !== boneId); });
  return next;
}

/** World transform of every bone in the SETUP pose (no animation). */
export function getSetupWorld(draft) {
  const bones = new Map(draft.bones.map((bone) => [bone.id, bone]));
  const world = new Map();
  const resolve = (id) => {
    if (world.has(id)) return world.get(id);
    const bone = bones.get(id);
    const local = { x: bone.x, y: bone.y, rotation: bone.rotation, scaleX: bone.scaleX, scaleY: bone.scaleY };
    let result = local;
    if (bone.parentId !== null) {
      const parent = resolve(bone.parentId);
      const radians = parent.rotation * Math.PI / 180;
      const sx = local.x * parent.scaleX, sy = local.y * parent.scaleY;
      result = {
        x: parent.x + sx * Math.cos(radians) - sy * Math.sin(radians),
        y: parent.y + sx * Math.sin(radians) + sy * Math.cos(radians),
        rotation: parent.rotation + local.rotation,
        scaleX: parent.scaleX * local.scaleX,
        scaleY: parent.scaleY * local.scaleY
      };
    }
    world.set(id, result);
    return result;
  };
  draft.bones.forEach((bone) => resolve(bone.id));
  return world;
}

/**
 * Changes a bone's parent while keeping its setup position on screen.
 * Existing animation tracks of that bone are removed because they were authored in the old parent space.
 */
export function setBoneParent(draft, boneId, newParentId) {
  const bone = getBone(draft, boneId);
  if (!bone || bone.parentId === null) throw new RangeError("لا يمكن تغيير أب عظمة الجذر.");
  if (newParentId === boneId || descendantIds(draft, boneId).has(newParentId) || !getBone(draft, newParentId)) {
    throw new RangeError("أب غير صالح (يسبب حلقة أو غير موجود).");
  }
  const worlds = getSetupWorld(draft);
  const world = worlds.get(boneId), parent = worlds.get(newParentId);
  const radians = -parent.rotation * Math.PI / 180;
  const dx = world.x - parent.x, dy = world.y - parent.y;
  const local = {
    x: (dx * Math.cos(radians) - dy * Math.sin(radians)) / parent.scaleX,
    y: (dx * Math.sin(radians) + dy * Math.cos(radians)) / parent.scaleY,
    rotation: world.rotation - parent.rotation,
    scaleX: clamp(world.scaleX / parent.scaleX, 0.01, 20),
    scaleY: clamp(world.scaleY / parent.scaleY, 0.01, 20)
  };
  const next = cloneDraft(draft);
  const target = getBone(next, boneId);
  target.parentId = newParentId;
  Object.assign(target, normalizeTransform(local));
  next.clips.forEach((clip) => { clip.tracks = clip.tracks.filter((track) => track.boneId !== boneId); });
  return next;
}

/** Moves a bone earlier/later among its siblings (changes drawing order: later = on top). */
export function moveBoneOrder(draft, boneId, delta) {
  const bone = getBone(draft, boneId);
  if (!bone || bone.parentId === null) return draft;
  const siblings = draft.bones.filter((entry) => entry.parentId === bone.parentId);
  const index = siblings.findIndex((entry) => entry.id === boneId);
  const swapWith = siblings[index + delta];
  if (!swapWith) return draft;
  const next = cloneDraft(draft);
  const a = next.bones.findIndex((entry) => entry.id === boneId);
  const b = next.bones.findIndex((entry) => entry.id === swapWith.id);
  [next.bones[a], next.bones[b]] = [next.bones[b], next.bones[a]];
  return next;
}

export function getClip(draft, clipId) {
  return draft.clips.find((clip) => clip.id === clipId) || null;
}

export function addClip(draft, { id, name, durationMs = 1000, fps = 24, loop = false } = {}) {
  if (draft.clips.length >= 16) throw new RangeError("الحد الأقصى 16 حركة.");
  const next = cloneDraft(draft);
  const clipId = uniqueId(id || name || "clip", next.clips.map((clip) => clip.id));
  next.clips.push({ id: clipId, name: String(name || clipId).slice(0, 80), durationMs: Math.round(clamp(durationMs, 100, 60000)), fps: Math.round(clamp(fps, 1, 60)), loop: Boolean(loop), tracks: [] });
  return { draft: next, clipId };
}

export function duplicateClip(draft, clipId) {
  const source = getClip(draft, clipId);
  if (!source) throw new RangeError("Unknown clip " + clipId);
  if (draft.clips.length >= 16) throw new RangeError("الحد الأقصى 16 حركة.");
  const next = cloneDraft(draft);
  const copy = cloneDraft(source);
  copy.id = uniqueId(source.id + "-copy", next.clips.map((clip) => clip.id));
  copy.name = source.name + " (نسخة)";
  next.clips.push(copy);
  return { draft: next, clipId: copy.id };
}

export function removeClip(draft, clipId) {
  if (draft.clips.length <= 1) throw new RangeError("يجب أن تبقى حركة واحدة على الأقل.");
  const next = cloneDraft(draft);
  next.clips = next.clips.filter((clip) => clip.id !== clipId);
  return next;
}

/** Updates name/fps/loop/duration. Shrinking the duration clamps keyframes and events to the new end. */
export function updateClip(draft, clipId, patch) {
  const next = cloneDraft(draft);
  const clip = getClip(next, clipId);
  if (!clip) throw new RangeError("Unknown clip " + clipId);
  if (patch.name != null) clip.name = String(patch.name).slice(0, 80);
  if (patch.fps != null) clip.fps = Math.round(clamp(patch.fps, 1, 60));
  if (patch.loop != null) clip.loop = Boolean(patch.loop);
  if (patch.durationMs != null) {
    clip.durationMs = Math.round(clamp(patch.durationMs, 100, 60000));
    clip.tracks.forEach((track) => {
      const kept = [];
      track.keyframes.forEach((key) => {
        const timeMs = Math.min(key.timeMs, clip.durationMs);
        if (kept.length && kept[kept.length - 1].timeMs === timeMs) kept[kept.length - 1] = { ...key, timeMs };
        else kept.push({ ...key, timeMs });
      });
      track.keyframes = kept;
    });
    (clip.events || []).forEach((event) => { event.timeMs = Math.min(event.timeMs, clip.durationMs); });
  }
  return next;
}

/** Current local transform of a bone in a clip (animated if keyed, otherwise its setup pose). */
export function sampleBoneLocal(draft, clipId, boneId, timeMs) {
  const profile = createSkeletalRigProfile(draft);
  const pose = evaluateSkeletalClip(profile, clipId, timeMs);
  const local = pose.localBones[boneId];
  return normalizeTransform(local);
}

export function getTrack(draft, clipId, boneId) {
  return getClip(draft, clipId)?.tracks.find((track) => track.boneId === boneId) || null;
}

/** Sets (or creates) a keyframe at the frame-snapped time. Unspecified fields keep their current animated value. */
export function upsertKeyframe(draft, clipId, boneId, timeMs, patch = {}, { ease } = {}) {
  const base = getClip(draft, clipId);
  if (!base || !getBone(draft, boneId)) throw new RangeError("Unknown clip or bone.");
  const snapped = snapSkeletalKeyframeTime(base, timeMs);
  const current = sampleBoneLocal(draft, clipId, boneId, snapped);
  const values = normalizeTransform({ ...current, ...patch }, current);
  const next = cloneDraft(draft);
  const clip = getClip(next, clipId);
  let track = clip.tracks.find((entry) => entry.boneId === boneId);
  if (!track) { track = { boneId, keyframes: [] }; clip.tracks.push(track); }
  if (track.keyframes.length >= 256) throw new RangeError("الحد الأقصى 256 مفتاحاً لكل عظمة.");
  const existing = track.keyframes.find((key) => key.timeMs === snapped);
  const keepEase = ease !== undefined ? ease : existing?.ease;
  const key = { timeMs: snapped, ...values };
  if (keepEase && keepEase !== "linear" && SKELETAL_EASES.includes(keepEase)) key.ease = keepEase;
  if (existing) Object.keys(existing).forEach((field) => delete existing[field]), Object.assign(existing, key);
  else { track.keyframes.push(key); track.keyframes.sort((a, b) => a.timeMs - b.timeMs); }
  return next;
}

export function deleteKeyframe(draft, clipId, boneId, timeMs) {
  const next = cloneDraft(draft);
  const clip = getClip(next, clipId);
  const track = clip?.tracks.find((entry) => entry.boneId === boneId);
  if (!track) return draft;
  track.keyframes = track.keyframes.filter((key) => key.timeMs !== timeMs);
  if (!track.keyframes.length) clip.tracks = clip.tracks.filter((entry) => entry !== track);
  return next;
}

export function moveKeyframe(draft, clipId, boneId, fromMs, toMs) {
  const clip = getClip(draft, clipId);
  const track = clip?.tracks.find((entry) => entry.boneId === boneId);
  const key = track?.keyframes.find((entry) => entry.timeMs === fromMs);
  if (!key) return draft;
  const snapped = snapSkeletalKeyframeTime(clip, toMs);
  if (snapped === fromMs) return draft;
  const next = cloneDraft(draft);
  const nextTrack = getTrack(next, clipId, boneId);
  nextTrack.keyframes = nextTrack.keyframes.filter((entry) => entry.timeMs !== snapped && entry.timeMs !== fromMs);
  nextTrack.keyframes.push({ ...key, timeMs: snapped });
  nextTrack.keyframes.sort((a, b) => a.timeMs - b.timeMs);
  return next;
}

export function setKeyframeEase(draft, clipId, boneId, timeMs, ease) {
  if (!SKELETAL_EASES.includes(ease)) throw new RangeError("Unsupported ease " + ease);
  const next = cloneDraft(draft);
  const key = getTrack(next, clipId, boneId)?.keyframes.find((entry) => entry.timeMs === timeMs);
  if (!key) return draft;
  if (ease === "linear") delete key.ease; else key.ease = ease;
  return next;
}

export function addEvent(draft, clipId, { type = "fire", timeMs = 0, data = "" } = {}) {
  const next = cloneDraft(draft);
  const clip = getClip(next, clipId);
  if (!clip) throw new RangeError("Unknown clip " + clipId);
  clip.events = clip.events || [];
  if (clip.events.length >= 32) throw new RangeError("الحد الأقصى 32 حدثاً لكل حركة.");
  const id = uniqueId(type, clip.events.map((event) => event.id));
  const event = { id, type: slugifyId(type, "event"), timeMs: snapSkeletalKeyframeTime(clip, timeMs) };
  if (data) event.data = String(data).slice(0, 64);
  clip.events.push(event);
  clip.events.sort((a, b) => a.timeMs - b.timeMs);
  return { draft: next, eventId: id };
}

export function moveEvent(draft, clipId, eventId, timeMs) {
  const next = cloneDraft(draft);
  const clip = getClip(next, clipId);
  const event = clip?.events?.find((entry) => entry.id === eventId);
  if (!event) return draft;
  event.timeMs = snapSkeletalKeyframeTime(clip, timeMs);
  clip.events.sort((a, b) => a.timeMs - b.timeMs);
  return next;
}

export function removeEvent(draft, clipId, eventId) {
  const next = cloneDraft(draft);
  const clip = getClip(next, clipId);
  if (!clip?.events) return draft;
  clip.events = clip.events.filter((event) => event.id !== eventId);
  if (!clip.events.length) delete clip.events;
  return next;
}

/** Creates or updates a named attachment point (e.g. "muzzle" where projectiles spawn). */
export function setAttachment(draft, { id = "muzzle", boneId, x = 0, y = 0 }) {
  if (!getBone(draft, boneId)) throw new RangeError("Unknown bone " + boneId);
  const next = cloneDraft(draft);
  const entry = next.attachments.find((item) => item.id === id);
  const values = { id, name: id, boneId, x: round3(clamp(x, -8192, 8192)), y: round3(clamp(y, -8192, 8192)), rotation: 0, scaleX: 1, scaleY: 1 };
  if (entry) Object.assign(entry, values); else next.attachments.push(values);
  return next;
}

export function removeAttachment(draft, id) {
  const next = cloneDraft(draft);
  next.attachments = next.attachments.filter((item) => item.id !== id);
  return next;
}

export function setHitbox(draft, { id = "body", boneId, x = 0, y = 0, width = 40, height = 40, kind = "hurt" }) {
  if (!getBone(draft, boneId)) throw new RangeError("Unknown bone " + boneId);
  const next = cloneDraft(draft);
  const values = { id, name: id, boneId, x: round3(x), y: round3(y), rotation: 0, scaleX: 1, scaleY: 1, width: Math.max(1, round3(width)), height: Math.max(1, round3(height)), kind: kind === "attack" ? "attack" : "hurt" };
  const entry = next.hitboxes.find((item) => item.id === id);
  if (entry) Object.assign(entry, values); else next.hitboxes.push(values);
  return next;
}

export const RIG_PRESETS = Object.freeze([
  { id: "breathe", label: "تنفّس", loop: true, durationMs: 1400, hint: "تمدد رأسي خفيف، مناسب للخمول." },
  { id: "sway", label: "تمايل", loop: true, durationMs: 1800, hint: "دوران لطيف يميناً ويساراً (أوراق، رأس)." },
  { id: "bob", label: "قفز خفيف", loop: true, durationMs: 800, hint: "حركة صعود وهبوط، مناسب للمشي." },
  { id: "strike", label: "هجوم (تجهيز ثم ضربة)", loop: false, durationMs: 700, hint: "يرجع للخلف ثم يندفع، ويضيف حدث fire وقت الضربة." },
  { id: "flinch", label: "إصابة", loop: false, durationMs: 320, hint: "ارتداد سريع ثم عودة." },
  { id: "fall", label: "موت (سقوط)", loop: false, durationMs: 800, hint: "ميل وسقوط وتصغير، مع حدث death في النهاية." }
]);

function presetKeys(presetId, base, a, duration) {
  const t = (fraction) => Math.round(duration * fraction);
  switch (presetId) {
    case "breathe":
      return [
        { timeMs: 0, ...base },
        { timeMs: t(0.5), ...base, scaleY: base.scaleY * (1 + 0.04 * a), scaleX: base.scaleX * (1 - 0.02 * a), ease: "inout" },
        { timeMs: duration, ...base }
      ].map((key, index) => (index === 0 ? { ...key, ease: "inout" } : key));
    case "sway":
      return [
        { timeMs: 0, ...base, rotation: base.rotation - 4 * a, ease: "inout" },
        { timeMs: t(0.5), ...base, rotation: base.rotation + 4 * a, ease: "inout" },
        { timeMs: duration, ...base, rotation: base.rotation - 4 * a }
      ];
    case "bob":
      return [
        { timeMs: 0, ...base, ease: "out" },
        { timeMs: t(0.5), ...base, y: base.y - 6 * a, ease: "in" },
        { timeMs: duration, ...base }
      ];
    case "strike":
      return [
        { timeMs: 0, ...base, ease: "out" },
        { timeMs: t(0.4), ...base, x: base.x - 7 * a, rotation: base.rotation - 14 * a, scaleX: base.scaleX * (1 - 0.04 * a), scaleY: base.scaleY * (1 + 0.05 * a), ease: "in" },
        { timeMs: t(0.5), ...base, x: base.x + 16 * a, rotation: base.rotation + 18 * a, scaleX: base.scaleX * (1 + 0.07 * a), scaleY: base.scaleY * (1 - 0.06 * a), ease: "out" },
        { timeMs: duration, ...base }
      ];
    case "flinch":
      return [
        { timeMs: 0, ...base, ease: "out" },
        { timeMs: t(0.25), ...base, x: base.x - 5 * a, rotation: base.rotation - 10 * a, scaleX: base.scaleX * (1 - 0.05 * a), scaleY: base.scaleY * (1 + 0.05 * a), ease: "out" },
        { timeMs: duration, ...base }
      ];
    case "fall":
      return [
        { timeMs: 0, ...base, ease: "in" },
        { timeMs: duration, ...base, x: base.x - 6 * a, y: base.y + 22 * a, rotation: base.rotation + 80 * Math.min(a, 1.5), scaleY: base.scaleY * 0.88 }
      ];
    default:
      throw new RangeError("Unknown preset " + presetId);
  }
}

/**
 * One-click animation: writes eased keyframes for each given bone into a clip, replacing their old tracks.
 * Looping presets guarantee first key == last key so the loop is seamless.
 */
export function applyPreset(draft, clipId, presetId, boneIds, { amplitude = 1, adjustClip = true } = {}) {
  const preset = RIG_PRESETS.find((entry) => entry.id === presetId);
  if (!preset) throw new RangeError("Unknown preset " + presetId);
  let next = adjustClip ? updateClip(draft, clipId, { durationMs: preset.durationMs, loop: preset.loop }) : cloneDraft(draft);
  const clip = getClip(next, clipId);
  const a = clamp(Number(amplitude) || 1, 0.1, 3);
  for (const boneId of boneIds) {
    const bone = getBone(next, boneId);
    if (!bone) continue;
    const base = { x: bone.x, y: bone.y, rotation: bone.rotation, scaleX: bone.scaleX, scaleY: bone.scaleY };
    const keys = presetKeys(presetId, base, a, clip.durationMs).map((key) => {
      const values = normalizeTransform(key, base);
      return { timeMs: snapSkeletalKeyframeTime(clip, key.timeMs), ...values, ...(key.ease && key.ease !== "linear" ? { ease: key.ease } : {}) };
    });
    const unique = [];
    keys.forEach((key) => { if (!unique.length || unique[unique.length - 1].timeMs < key.timeMs) unique.push(key); });
    clip.tracks = clip.tracks.filter((track) => track.boneId !== boneId);
    clip.tracks.push({ boneId, keyframes: unique });
  }
  if (presetId === "strike" && !(clip.events || []).some((event) => event.type === "fire")) {
    next = addEvent(next, clipId, { type: "fire", timeMs: clip.durationMs * 0.5 }).draft;
  }
  if (presetId === "fall" && !(getClip(next, clipId).events || []).some((event) => event.type === "death")) {
    next = addEvent(next, clipId, { type: "death", timeMs: clip.durationMs }).draft;
  }
  return next;
}

/**
 * Finds the top-most bone whose part contains the point (rig/world coordinates).
 * partSizes maps boneId -> { width, height } of the drawn frame.
 */
export function pickBoneAt(draft, worldPose, partSizes, x, y) {
  const order = getDrawOrder(draft);
  for (let index = order.length - 1; index >= 0; index -= 1) {
    const boneId = order[index];
    const bone = getBone(draft, boneId);
    const size = partSizes[boneId];
    const transform = worldPose[boneId];
    if (!bone?.part || !size || !transform) continue;
    const radians = -transform.rotation * Math.PI / 180;
    const dx = x - transform.x, dy = y - transform.y;
    const localX = (dx * Math.cos(radians) - dy * Math.sin(radians)) / transform.scaleX + bone.pivot.x;
    const localY = (dx * Math.sin(radians) + dy * Math.cos(radians)) / transform.scaleY + bone.pivot.y;
    if (localX >= 0 && localY >= 0 && localX <= size.width && localY <= size.height) return boneId;
  }
  return null;
}


/** Converts a world/rig-space point into a bone's local space (inverse of how attachments are resolved). */
export function worldToBoneLocal(transform, point) {
  const radians = -transform.rotation * Math.PI / 180;
  const dx = point.x - transform.x, dy = point.y - transform.y;
  return {
    x: round3((dx * Math.cos(radians) - dy * Math.sin(radians)) / transform.scaleX),
    y: round3((dx * Math.sin(radians) + dy * Math.cos(radians)) / transform.scaleY)
  };
}

/**
 * Moves a bone's pivot (rotation centre) WITHOUT moving the picture: the bone position is shifted to compensate.
 * Animation tracks of that bone are dropped because their absolute positions were authored for the old pivot.
 */
export function setPivotKeepImage(draft, boneId, pivot) {
  const bone = getBone(draft, boneId);
  if (!bone) throw new RangeError("Unknown bone " + boneId);
  const worlds = getSetupWorld(draft);
  const world = worlds.get(boneId);
  const shift = { x: pivot.x - bone.pivot.x, y: pivot.y - bone.pivot.y };
  const radians = world.rotation * Math.PI / 180;
  const worldShiftX = (shift.x * world.scaleX) * Math.cos(radians) - (shift.y * world.scaleY) * Math.sin(radians);
  const worldShiftY = (shift.x * world.scaleX) * Math.sin(radians) + (shift.y * world.scaleY) * Math.cos(radians);
  const target = { ...world, x: world.x + worldShiftX, y: world.y + worldShiftY };
  const parent = bone.parentId === null ? null : worlds.get(bone.parentId);
  const local = parent ? worldToBoneLocal(parent, target) : { x: target.x, y: target.y };
  const next = cloneDraft(draft);
  const entry = getBone(next, boneId);
  entry.pivot = { x: round3(pivot.x), y: round3(pivot.y) };
  entry.x = round3(clamp(local.x, -8192, 8192));
  entry.y = round3(clamp(local.y, -8192, 8192));
  next.clips.forEach((clip) => { clip.tracks = clip.tracks.filter((track) => track.boneId !== boneId); });
  return next;
}

/** Validates through the real schema; throws a readable error when the draft cannot be saved. */
export function toProfile(draft) {
  return createSkeletalRigProfile(draft);
}

export { FIELDS as RIG_TRANSFORM_FIELDS };
