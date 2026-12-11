const PREVIEW_ANIMATION_ORDER = ["idle", "walk", "run"];
const STATE_ALIASES = Object.freeze({
  idle: ["idle", "walk", "run"],
  move: ["move", "walk", "run"],
  walk: ["walk", "move", "run"],
  run: ["run", "walk", "move"],
  attack: ["attack"],
  hit: ["hit", "hurt"],
  hurt: ["hurt", "hit"],
  death: ["death"],
  spawn: ["spawn"],
  victory: ["victory"]
});

function frameReferenceValue(reference) {
  if (typeof reference === "string" || typeof reference === "number") return String(reference);
  if (reference) {
    const value = reference.frame ?? reference.name ?? reference.index;
    if (typeof value === "string" || typeof value === "number") return String(value);
  }
  return null;
}

function frameDuration(reference, animation, position) {
  const duration = Number(reference?.durationMs ?? reference?.duration ?? animation?.frameDurationsMs?.[position]);
  return Number.isFinite(duration) && duration > 0 ? duration : null;
}

export function normalizeStudioAtlasPreviewScale(value) {
  const scale = Number(value);
  if (!Number.isFinite(scale)) throw new RangeError("Atlas preview scale must be finite.");
  return Math.round(Math.max(0.5, Math.min(4, scale)) * 100) / 100;
}

export function getStudioAtlasPositionTimeMs(animation, position, fps = 10) {
  if (!Number.isInteger(position) || position < 0 || !Array.isArray(animation?.frames) ||
      position >= animation.frames.length || !Number.isFinite(Number(fps)) || Number(fps) <= 0) return null;
  let timeMs = 0;
  for (let index = 0; index < position; index += 1) {
    timeMs += frameDuration(animation.frames[index], animation, index) ?? 1000 / Number(fps);
  }
  return timeMs;
}

function resolveAnimationFrame(reference, atlasFrames) {
  const raw = reference && typeof reference === "object"
    ? (reference.frame ?? reference.name ?? reference.index)
    : reference;
  if (typeof raw === "number" && Number.isInteger(raw)) return atlasFrames?.[raw] || null;
  const name = frameReferenceValue(reference);
  if (name == null) return null;
  return (atlasFrames || []).find((frame, index) =>
    String(frame?.name ?? index) === name || String(frame?.index ?? index) === name
  ) || null;
}

function frameOffset(frame, axis) {
  const spriteSourceSize = frame?.spriteSourceSize || {};
  return Number(frame?.["offset" + axis] ?? spriteSourceSize[axis.toLowerCase()] ?? 0);
}

function framesDifferSignificantly(first, last) {
  if (!first || !last) return false;
  const firstWidth = Number(first.width);
  const lastWidth = Number(last.width);
  const widthRatio = firstWidth > 0 && lastWidth > 0 ? Math.max(firstWidth / lastWidth, lastWidth / firstWidth) : 1;
  const firstHeight = Number(first.height);
  const lastHeight = Number(last.height);
  const heightRatio = firstHeight > 0 && lastHeight > 0 ? Math.max(firstHeight / lastHeight, lastHeight / firstHeight) : 1;
  return widthRatio >= 1.5 || heightRatio >= 1.5 ||
    Math.abs(frameOffset(first, "X") - frameOffset(last, "X")) >= 8 ||
    Math.abs(frameOffset(first, "Y") - frameOffset(last, "Y")) >= 8;
}

export function getStudioAtlasAnimationWarnings({
  atlasFrames = [],
  atlasAnimations = {},
  atlasCombat = null,
  requireHitFrame = false
} = {}) {
  const warnings = [];
  const sequenceFrames = (animationName) =>
    (atlasAnimations?.[animationName]?.frames || []).map((reference) => resolveAnimationFrame(reference, atlasFrames));

  for (const [animationName, animation] of Object.entries(atlasAnimations || {})) {
    if (!Array.isArray(animation?.frames) || animation.frames.length === 0) {
      warnings.push({ code: "empty-animation", animationName });
      continue;
    }
    const frames = sequenceFrames(animationName);
    if (framesDifferSignificantly(frames[0], frames[frames.length - 1])) {
      warnings.push({ code: "animation-endpoint-difference", animationName });
    }
  }

  const attack = atlasAnimations?.attack;
  const attackLength = attack?.frames?.length || 0;
  const hasValidHitFrame = Number.isInteger(atlasCombat?.hitFrame) &&
    atlasCombat.hitFrame >= 0 && atlasCombat.hitFrame < attackLength;
  if ((requireHitFrame && !hasValidHitFrame) || (atlasCombat && !hasValidHitFrame)) {
    warnings.push({
      code: atlasCombat?.hitFrame == null ? "attack-without-hit-frame" : "hit-frame-out-of-range",
      animationName: "attack",
      hitFrame: atlasCombat?.hitFrame ?? null,
      frameCount: attackLength
    });
  }

  const walkFirst = sequenceFrames("walk")[0];
  for (const animationName of ["attack", "hurt"]) {
    const sequence = sequenceFrames(animationName);
    const last = sequence[sequence.length - 1];
    if (framesDifferSignificantly(last, walkFirst)) {
      warnings.push({ code: "transition-to-walk-difference", animationName, targetAnimationName: "walk" });
    }
  }
  return warnings;
}

export function getStudioAtlasPreviewFrame(asset) {
  const frames = Array.isArray(asset?.atlasFrames) ? asset.atlasFrames : [];
  if (!frames.length) return null;

  const animations = asset?.atlasAnimations && typeof asset.atlasAnimations === "object"
    ? asset.atlasAnimations
    : {};
  const preferred = [
    ...PREVIEW_ANIMATION_ORDER.filter((name) => animations[name]),
    ...Object.keys(animations).filter((name) => !PREVIEW_ANIMATION_ORDER.includes(name))
  ];

  for (const name of preferred) {
    const reference = animations[name]?.frames?.[0];
    const frame = resolveAnimationFrame(reference, frames);
    if (frame) return frame;
  }

  return frames[0];
}

export function getStudioAtlasPreviewAnimation(asset, requestedState) {
  const animations = asset?.atlasAnimations && typeof asset.atlasAnimations === "object"
    ? asset.atlasAnimations
    : {};
  const names = STATE_ALIASES[requestedState] || [requestedState];
  const name = names.find((candidate) => Array.isArray(animations[candidate]?.frames) && animations[candidate].frames.length);
  if (!name) return null;

  const animation = animations[name];
  const sequence = animation.frames.map((reference, position) => {
    const frame = resolveAnimationFrame(reference, asset.atlasFrames || []);
    if (!frame) return null;
    const durationMs = Number(reference?.durationMs ?? reference?.duration ?? animation.frameDurationsMs?.[position]);
    return {
      frame,
      ...(Number.isFinite(durationMs) && durationMs > 0 ? { durationMs } : {})
    };
  });
  if (sequence.some((entry) => !entry)) return null;

  const fps = Number(animation.fps ?? asset.atlasFrameConfig?.fps);
  return {
    name,
    frames: sequence,
    fps: Number.isFinite(fps) && fps > 0 ? fps : 10,
    loop: typeof animation.loop === "boolean" ? animation.loop : null
  };
}

export function drawStudioAtlasPreviewFrame(context, image, frame, canvasSize = null) {
  if (!context || !image || !frame) return false;
  const source = frame.spriteSourceSize || {};
  const logical = frame.sourceSize || {};
  const logicalWidth = Number(frame.logicalWidth ?? logical.w ?? frame.width);
  const logicalHeight = Number(frame.logicalHeight ?? logical.h ?? frame.height);
  const x = Number(frame.x);
  const y = Number(frame.y);
  const width = Number(frame.width);
  const height = Number(frame.height);
  const offsetX = Number(frame.offsetX ?? source.x ?? 0);
  const offsetY = Number(frame.offsetY ?? source.y ?? 0);

  if (![logicalWidth, logicalHeight, x, y, width, height, offsetX, offsetY].every(Number.isFinite) ||
      logicalWidth <= 0 || logicalHeight <= 0 || x < 0 || y < 0 || width <= 0 || height <= 0 ||
      offsetX < 0 || offsetY < 0 || x + width > image.naturalWidth || y + height > image.naturalHeight ||
      offsetX + width > logicalWidth || offsetY + height > logicalHeight) {
    return false;
  }

  const canvasWidth = Number(canvasSize?.width) || logicalWidth;
  const canvasHeight = Number(canvasSize?.height) || logicalHeight;
  if (canvasWidth < logicalWidth || canvasHeight < logicalHeight) return false;
  const alignedOffsetX = offsetX + (canvasWidth - logicalWidth) / 2;
  const alignedOffsetY = offsetY + canvasHeight - logicalHeight;

  context.canvas.width = canvasWidth;
  context.canvas.height = canvasHeight;
  context.clearRect(0, 0, canvasWidth, canvasHeight);
  context.drawImage(image, x, y, width, height, alignedOffsetX, alignedOffsetY, width, height);
  return true;
}

/** Draw the first packed Atlas frame into a thumbnail canvas, restoring rotation and trim offsets. */
export function drawStudioAtlasThumbnailFrame(context, image, frame, canvasSize = { width: 96, height: 96 }) {
  if (!context || !image || !frame) return false;
  const rect = frame.frame && typeof frame.frame === "object" ? frame.frame : frame;
  const source = frame.spriteSourceSize || {};
  const logical = frame.sourceSize || {};
  const x = Number(rect.x ?? frame.x);
  const y = Number(rect.y ?? frame.y);
  const packedWidth = Number(rect.w ?? rect.width ?? frame.width);
  const packedHeight = Number(rect.h ?? rect.height ?? frame.height);
  const rotated = frame.rotated === true;
  const sourceWidth = rotated ? packedHeight : packedWidth;
  const sourceHeight = rotated ? packedWidth : packedHeight;
  const logicalWidth = Number(frame.logicalWidth ?? logical.w ?? logical.width) || sourceWidth;
  const logicalHeight = Number(frame.logicalHeight ?? logical.h ?? logical.height) || sourceHeight;
  const offsetX = Number(frame.offsetX ?? source.x ?? 0);
  const offsetY = Number(frame.offsetY ?? source.y ?? 0);
  const imageWidth = Number(image.naturalWidth || image.width);
  const imageHeight = Number(image.naturalHeight || image.height);
  const canvasWidth = Math.max(1, Math.round(Number(canvasSize.width) || 96));
  const canvasHeight = Math.max(1, Math.round(Number(canvasSize.height) || 96));
  if (![x, y, packedWidth, packedHeight, logicalWidth, logicalHeight, offsetX, offsetY].every(Number.isFinite) ||
      x < 0 || y < 0 || packedWidth < 1 || packedHeight < 1 || logicalWidth < 1 || logicalHeight < 1 ||
      offsetX < 0 || offsetY < 0 || offsetX + sourceWidth > logicalWidth || offsetY + sourceHeight > logicalHeight ||
      x + packedWidth > imageWidth || y + packedHeight > imageHeight) return false;
  const scale = Math.min(canvasWidth / logicalWidth, canvasHeight / logicalHeight) * 0.88;
  const targetX = (canvasWidth - logicalWidth * scale) / 2 + offsetX * scale;
  const targetY = (canvasHeight - logicalHeight * scale) / 2 + offsetY * scale;
  context.canvas.width = canvasWidth;
  context.canvas.height = canvasHeight;
  context.clearRect(0, 0, canvasWidth, canvasHeight);
  context.imageSmoothingEnabled = false;
  context.save();
  if (rotated) {
    context.translate(targetX, targetY + sourceHeight * scale);
    context.rotate(-Math.PI / 2);
    context.drawImage(image, x, y, packedWidth, packedHeight, 0, 0, sourceHeight * scale, sourceWidth * scale);
  } else {
    context.drawImage(image, x, y, packedWidth, packedHeight, targetX, targetY, sourceWidth * scale, sourceHeight * scale);
  }
  context.restore();
  return true;
}
