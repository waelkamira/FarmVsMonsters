import { isCompatiblePhaserVersion } from "./phaserSemverCompatibility.mjs";
import { createMonsterStatusEffectProfile } from "./monsterStatusEffects.mjs";
import { assertCutoutPackageFields, assertDeclaredCapability } from "./legacyPackageFields.mjs";

const TAU = Math.PI * 2;
const MAX_PARTS = 64;
const MAX_TRACKS = 512;
const MAX_CURVE_DEPTH = 8;
export const CUTOUT_CURVE_FUNCTIONS = Object.freeze(["const", "sin", "bounce", "pulse", "sum", "keyframes"]);
export const CUTOUT_RIG_PART_TYPES = Object.freeze(["sprite-part", "wheel", "helical-cone"]);
export const CUTOUT_EASING_FUNCTIONS = Object.freeze(["linear", "in", "out", "inout", "stepped"]);
const EASE = Object.freeze({
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  inout: (t) => t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t),
  stepped: () => 0
});
const finite = (value, label, min = -100000, max = 100000) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new TypeError(label + " must be a finite number in range.");
  return n;
};
const point = (value, label) => {
  if (!Array.isArray(value) || value.length !== 2) throw new TypeError(label + " must be [x,y].");
  return [finite(value[0], label + ".x"), finite(value[1], label + ".y")];
};
const object = (value, label) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(label + " must be an object.");
  return value;
};

export function evaluateCutoutCurve(descriptor, depth = 0, loop = true) {
  if (depth > MAX_CURVE_DEPTH) throw new TypeError("Curve nesting is too deep.");
  if (typeof descriptor === "number") return finite(descriptor, "curve");
  const d = object(descriptor, "curve");
  const fn = d.fn;
  assertDeclaredCapability("cutout.curve", fn, "rig.animations.curve.fn", "pvz-rig.json");
  const a = finite(d.a ?? 1, "curve.a", -10000, 10000);
  const f = finite(d.f ?? 1, "curve.f", -1000, 1000);
  const p = finite(d.p ?? 0, "curve.p", -10000, 10000);
  const o = finite(d.o ?? 0, "curve.o", -10000, 10000);
  switch (fn) {
    case "const": return finite(d.value, "curve.value");
    case "sin": return (c) => o + a * Math.sin(TAU * (f * c + p));
    case "bounce": return (c) => o + a * Math.abs(Math.sin(Math.PI * (f * c + p)));
    case "pulse": return (c) => o + a * Math.max(0, Math.sin(TAU * (f * c + p)));
    case "sum": {
      if (!Array.isArray(d.terms) || d.terms.length < 1 || d.terms.length > 32) throw new TypeError("sum curve requires 1..32 terms.");
      const terms = d.terms.map((term) => evaluateCutoutCurve(term, depth + 1, loop));
      return (c) => terms.reduce((sum, term) => sum + (typeof term === "function" ? term(c) : term), 0);
    }
    case "keyframes": {
      if (!Array.isArray(d.points) || d.points.length < 2 || d.points.length > 256) throw new TypeError("keyframes curve requires 2..256 points.");
      const points = d.points.map((entry, index) => {
        object(entry, "keyframes[" + index + "]");
        return { t: finite(entry.t, "keyframe.t", 0, 1), v: finite(entry.v, "keyframe.v") };
      }).sort((x, y) => x.t - y.t);
      if (points[0].t !== 0 || points[points.length - 1].t !== 1) throw new TypeError("keyframes must start at 0 and end at 1.");
      for (let i = 1; i < points.length; i++) if (points[i].t <= points[i - 1].t) throw new TypeError("keyframe times must be unique.");
      const easing = d.easing || "linear";
      assertDeclaredCapability("cutout.easing", easing, "rig.animations.curve.easing", "pvz-rig.json");
      const ease = EASE[easing];
      if (!ease) throw new TypeError("Unsupported keyframe easing.");
      return (c) => {
        const numeric = Number(c);
        const progress = Number.isFinite(numeric) ? numeric : 0;
        const t = loop
          ? ((progress % 1) + 1) % 1
          : Math.max(0, Math.min(1, progress));
        let i = 0;
        while (i < points.length - 2 && t >= points[i + 1].t) i++;
        const left = points[i], right = points[i + 1];
        const local = Math.max(0, Math.min(1, (t - left.t) / (right.t - left.t)));
        return left.v + (right.v - left.v) * ease(local);
      };
    }
    default: throw new TypeError("Unsupported curve function: " + String(fn));
  }
}

function validateRig(rig, animationId) {
  object(rig, "pvz-rig.json");
  if (rig.version !== 1 || rig.rigType !== "cutout-procedural") throw new TypeError("Unsupported cutout rig version or type.");
  const width = finite(rig.source?.width, "rig.source.width", 1, 4096);
  const height = finite(rig.source?.height, "rig.source.height", 1, 4096);
  if (!Array.isArray(rig.parts) || rig.parts.length > MAX_PARTS) throw new TypeError("Rig parts must be an array of at most 64 items.");
  object(rig.root, "rig.root");
  point(rig.root.pivot && [rig.root.pivot.x, rig.root.pivot.y], "root.pivot");
  const ids = new Set(["root"]);
  const partsById = new Map(rig.parts.map((part) => [part?.id, part]));
  for (const part of rig.parts) {
    object(part, "rig part");
    if (typeof part.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(part.id) || ids.has(part.id)) throw new TypeError("Rig part IDs must be unique safe identifiers.");
    ids.add(part.id);
    if (part.parent && part.parent !== "root" && !rig.parts.some((candidate) => candidate.id === part.parent)) throw new TypeError("Missing parent for part " + part.id);
    if (!CUTOUT_RIG_PART_TYPES.includes(part.type)) throw new TypeError("Unsupported rig part type: " + String(part.type));
    if (part.type === "sprite-part") {
      point([part.pivot?.x, part.pivot?.y], part.id + ".pivot");
      if (!Array.isArray(part.mask?.polygon) || part.mask.polygon.length < 3 || part.mask.polygon.length > 256) throw new TypeError("Invalid polygon mask for " + part.id);
      part.mask.polygon.forEach((p, i) => { const q = point(p, part.id + ".mask[" + i + "]"); if (q[0] < 0 || q[0] > width || q[1] < 0 || q[1] > height) throw new TypeError("Mask point outside source image."); });
    } else if (part.type === "wheel") {
      const center = point([part.center?.x, part.center?.y], part.id + ".center");
      if (center[0] < 0 || center[0] > width || center[1] < 0 || center[1] > height) throw new TypeError("Wheel center outside source image.");
      finite(part.geometry?.radiusX, part.id + ".radiusX", 0.1, Math.max(width, height));
      finite(part.geometry?.radiusY, part.id + ".radiusY", 0.1, Math.max(width, height));
      finite(part.geometry?.tilt ?? 0, part.id + ".tilt", -360, 360);
    } else if (part.type === "helical-cone") {
      point([part.pivot?.x, part.pivot?.y], part.id + ".pivot");
      const axisStart = point([part.axis?.start?.x, part.axis?.start?.y], part.id + ".axis.start");
      const axisEnd = point([part.axis?.end?.x, part.axis?.end?.y], part.id + ".axis.end");
      for (const [x, y] of [axisStart, axisEnd]) if (x < 0 || x > width || y < 0 || y > height) throw new TypeError("Drill axis outside source image.");
      const g = object(part.geometry, part.id + ".geometry");
      if (!Array.isArray(g.knots) || g.knots.length < 3 || g.knots.length > 128) throw new TypeError("Invalid drill knots.");
      g.knots.forEach((v, index) => { finite(v, "drill knot", -4096, 4096); if (index && v <= g.knots[index - 1]) throw new TypeError("Drill knots must increase strictly."); });
      if (!Array.isArray(g.profile) || g.profile.length < 2 || g.profile.length > 128) throw new TypeError("Invalid drill profile.");
      g.profile.forEach((v, index) => { if (!Array.isArray(v) || v.length !== 2) throw new TypeError("Invalid drill profile point."); finite(v[0], "profile.u", -4096, 4096); finite(v[1], "profile.radius", 0, 2048); if (index && v[0] <= g.profile[index - 1][0]) throw new TypeError("Drill profile positions must increase strictly."); });
      if (!Array.isArray(g.window) || g.window.length < 3 || g.window.length > 256) throw new TypeError("Invalid drill window.");
      g.window.forEach((v) => { const [x, y] = point(v, "drill window point"); if (x < 0 || x > width || y < 0 || y > height) throw new TypeError("Drill window outside source image."); });
    } else throw new TypeError("Unsupported rig part type: " + String(part.type));
  }
  for (const part of rig.parts) {
    const visited = new Set([part.id]);
    let parent = part.parent || "root";
    while (parent !== "root") {
      if (visited.has(parent)) throw new TypeError("Rig part parent cycle detected at " + part.id + ".");
      visited.add(parent);
      parent = partsById.get(parent)?.parent || "root";
    }
  }
  const animation = rig.animations?.[animationId];
  object(animation, "animation " + animationId);
  finite(animation.durationMs, "animation.durationMs", 1, 120000);
  if (animation.loop != null && typeof animation.loop !== "boolean") throw new TypeError("animation.loop must be a boolean when provided.");
  if (!Array.isArray(animation.tracks) || animation.tracks.length > MAX_TRACKS) throw new TypeError("Animation tracks exceed limit.");
  for (const track of animation.tracks) {
    object(track, "animation track");
    if (!ids.has(track.target)) throw new TypeError("Track targets missing part: " + String(track.target));
    if (!["x", "y", "rot", "sx", "sy", "turnsPerCycle"].includes(track.property)) throw new TypeError("Unsupported track property: " + String(track.property));
    evaluateCutoutCurve(track.curve, 0, animation.loop !== false);
  }
  return { width, height, animation };
}

export function createCutoutRigDefinition(rig, animationId = "walk", monsterDef = {}) {
  const { animation } = validateRig(rig, animationId);
  const tracks = Object.create(null);
  for (const track of animation.tracks || []) {
    (tracks[track.target] ||= Object.create(null))[track.property] = evaluateCutoutCurve(track.curve, 0, animation.loop !== false);
  }
  const ids = new Set(["root", ...rig.parts.map((part) => part.id)]);
  const channel = (id) => {
    const source = tracks[id] || {};
    const result = {};
    for (const key of ["x", "y", "rot", "sx", "sy"]) if (source[key] != null) result[key] = source[key];
    return result;
  };
  const parts = rig.parts.map((part) => {
    const base = { id: part.id, parent: part.parent || "root", ...channel(part.id) };
    const track = tracks[part.id] || {};
    const direction = finite(part.geometry?.rotationDirection ?? 1, part.id + ".rotationDirection", -1, 1) || 1;
    if (part.type === "sprite-part") return { ...base, pivot: [part.pivot.x, part.pivot.y], poly: part.mask.polygon, cut: part.cutFromBody === true };
    const turnsPerCycle = typeof track.turnsPerCycle === "function"
      ? track.turnsPerCycle(1)
      : finite(track.turnsPerCycle ?? 0, part.id + ".turnsPerCycle", -1000, 1000);
    if (part.type === "wheel") return { ...base, type: "wheel", c: [part.center.x, part.center.y], rx: part.geometry.radiusX, ry: part.geometry.radiusY, tilt: part.geometry.tilt || 0, turns: turnsPerCycle * direction };
    const geometry = part.geometry;
    return { ...base, type: "screw", pivot: [part.pivot.x, part.pivot.y], axis: [[part.axis.start.x, part.axis.start.y], [part.axis.end.x, part.axis.end.y]], knots: geometry.knots, profile: geometry.profile, win: geometry.window, rate: turnsPerCycle, dir: direction };
  });
  const rootPivot = rig.root.pivot;
  return {
    stateId: animationId,
    durationMs: animation.durationMs,
    loop: animation.loop !== false,
    freq: 1000 / animation.durationMs,
    stride: finite(monsterDef.locomotion?.stridePx ?? 34, "locomotion.stridePx", 0, 10000),
    pad: finite(rig.pad ?? 8, "rig.pad", 0, 256),
    root: { pivot: [rootPivot.x, rootPivot.y], ...channel("root") },
    parts
  };
}

export function validateCutoutCharacterPackage(files) {
  assertCutoutPackageFields(files);
  object(files, "package files");
  const manifest = object(files.manifest, "manifest.json");
  const definition = object(files.definition, "monster-def.json");
  const rig = object(files.rig, "pvz-rig.json");
  const effects = object(files.effects, "pvz-effects.json");
  const phaserCompatibility = isCompatiblePhaserVersion(manifest.engineVersion);
  if (manifest.packageVersion !== 1 || manifest.schemaVersion !== 1 || manifest.engine !== "phaser" || !phaserCompatibility.compatible) throw new TypeError("Unsupported package or Phaser version: " + (phaserCompatibility.reason || "invalid package metadata") + ".");
  if (manifest.assetType !== "monster" || definition.assetType !== "monster") throw new TypeError("This importer currently accepts monster packages only.");
  const externalId = String(manifest.assetId || definition.externalId || "");
  if (!/^[A-Z][A-Z0-9]{2,15}$/.test(externalId) || definition.externalId !== externalId) throw new TypeError("Invalid or mismatched external asset ID.");
  if (manifest.files?.preview !== "preview.png" || manifest.files?.definition !== "monster-def.json" || manifest.files?.effects !== "pvz-effects.json" || manifest.files?.rig !== "pvz-rig.json") throw new TypeError("Package file map does not match the supported layout.");
  if (definition.sourceImage?.file !== "preview.png" || definition.sourceImage?.canvasWidth !== 512 || definition.sourceImage?.canvasHeight !== 512 || definition.sourceImage?.fit !== "native-centered") throw new TypeError("Unsupported source preview layout.");
  const width = finite(definition.sourceImage.width, "sourceImage.width", 1, 4096);
  const height = finite(definition.sourceImage.height, "sourceImage.height", 1, 4096);
  const offsetX = finite(definition.sourceImage.offsetX, "sourceImage.offsetX", 0, 511);
  const offsetY = finite(definition.sourceImage.offsetY, "sourceImage.offsetY", 0, 511);
  if (offsetX + width > 512 || offsetY + height > 512 || rig.source?.width !== width || rig.source?.height !== height) throw new TypeError("Preview crop and rig source dimensions do not match.");
  if (definition.rig !== "pvz-rig.json" || definition.effects !== "pvz-effects.json") throw new TypeError("Definition file references are invalid.");
  const animationMap = object(definition.animations, "definition.animations");
  if (!rig.animations || typeof rig.animations !== "object" || Array.isArray(rig.animations)) throw new TypeError("Rig animations must be an object.");
  const availableAnimations = Object.keys(rig.animations);
  for (const animationId of availableAnimations) {
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(animationId)) throw new TypeError("Rig animation IDs must be safe identifiers.");
  }
  const reviewedAnimations = [];
  const needsReview = new Set();
  for (const [animationId, source] of Object.entries(animationMap)) {
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(animationId)) throw new TypeError("Animation state IDs must be safe identifiers.");
    if (source === "rig") {
      if (!rig.animations[animationId]) throw new TypeError("Animation " + animationId + " is declared as rig-backed but is missing from pvz-rig.json.");
      reviewedAnimations.push(animationId);
    } else if (source === "needs-review") {
      needsReview.add(animationId);
    } else {
      throw new TypeError("Unsupported animation source for " + animationId + ".");
    }
  }
  for (const animationId of availableAnimations) if (!Object.prototype.hasOwnProperty.call(animationMap, animationId)) needsReview.add(animationId);
  if (!reviewedAnimations.includes("walk")) throw new TypeError("A reviewed walk rig animation is required for the current runtime.");
  for (const animationId of availableAnimations) createCutoutRigDefinition(rig, animationId, definition);
  if (!Array.isArray(definition.spriteSheets) || definition.spriteSheets.length !== 0) throw new TypeError("Only explicitly declared sprite sheets are supported; this package declares none.");
  if (!effects.effects || typeof effects.effects !== "object" || Array.isArray(effects.effects)) throw new TypeError("Invalid effects catalog.");
  const safeId = externalId.toLowerCase();
  const statusEffects = createMonsterStatusEffectProfile({});
  const rigDefinition = createCutoutRigDefinition(rig, "walk", definition);
  return {
    externalId,
    id: safeId,
    type: "monster",
    name: String(definition.name || externalId).slice(0, 80),
    preview: { file: "preview.png", width: 512, height: 512, sourceWidth: width, sourceHeight: height, offsetX, offsetY },
    rig: rigDefinition,
    availableAnimations,
    reviewedAnimations,
    needsReview: [...needsReview],
    statusEffects,
    source: { packageVersion: manifest.packageVersion, rigType: rig.rigType }
  };
}

const CUTOUT_STATE_FALLBACKS = Object.freeze({
  idle: ["idle", "walk", "run"],
  walk: ["walk", "run", "idle"],
  run: ["run", "walk", "idle"],
  attack: ["attack", "idle", "walk"],
  hit: ["hit", "idle", "walk"],
  death: ["death", "idle", "walk"],
  spawn: ["spawn", "idle", "walk"]
});

export function resolveCutoutAnimationState(requestedState, availableStates = []) {
  const available = new Set(availableStates instanceof Set ? availableStates : Array.isArray(availableStates) ? availableStates : []);
  const candidates = Object.prototype.hasOwnProperty.call(CUTOUT_STATE_FALLBACKS, requestedState)
    ? CUTOUT_STATE_FALLBACKS[requestedState] : ["idle", "walk", "run"];
  return candidates.find(state => available.has(state)) || null;
}

export function cropCutoutPreviewToSource(image, definition) {
  if (typeof document === "undefined" || !image) throw new TypeError("A browser image is required to crop the preview.");
  const source = definition.sourceImage;
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create source crop canvas.");
  context.drawImage(image, source.offsetX, source.offsetY, source.width, source.height, 0, 0, source.width, source.height);
  return canvas;
}
