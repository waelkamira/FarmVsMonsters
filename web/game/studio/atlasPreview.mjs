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
  if (reference && (typeof reference.frame === "string" || typeof reference.frame === "number")) {
    return String(reference.frame);
  }
  return null;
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
    const value = frameReferenceValue(reference);
    if (value == null) continue;
    const frame = frames.find((entry, index) => String(entry?.name ?? index) === value || String(entry?.index ?? index) === value);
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
  const frames = (asset.atlasFrames || []).map((frame, index) => ({ frame, index }));
  const sequence = animation.frames.map((reference, position) => {
    const value = frameReferenceValue(reference);
    const match = frames.find(({ frame, index }) => String(frame?.name ?? index) === value || String(frame?.index ?? index) === value);
    if (!match) return null;
    const durationMs = Number(reference?.durationMs ?? reference?.duration ?? animation.frameDurationsMs?.[position]);
    return {
      frame: match.frame,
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
