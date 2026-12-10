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

function copyValue(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function frameDuration(reference, animation, position) {
  const duration = Number(reference?.durationMs ?? reference?.duration ?? animation?.frameDurationsMs?.[position]);
  return Number.isFinite(duration) && duration > 0 ? duration : null;
}

export function buildStudioAtlasAnimationTimeline(atlasAnimations) {
  const timeline = [];
  for (const [animationName, animation] of Object.entries(atlasAnimations || {})) {
    if (!Array.isArray(animation?.frames)) continue;
    animation.frames.forEach((reference, sequencePosition) => {
      timeline.push({
        position: timeline.length,
        animationName,
        sequencePosition,
        reference: copyValue(reference),
        frameName: frameReferenceValue(reference),
        durationMs: frameDuration(reference, animation, sequencePosition)
      });
    });
  }
  return timeline;
}

export function buildStudioAtlasAnimationRanges(atlasAnimations) {
  const ranges = {};
  let position = 0;
  for (const [animationName, animation] of Object.entries(atlasAnimations || {})) {
    const count = Array.isArray(animation?.frames) ? animation.frames.length : 0;
    ranges[animationName] = { start: position, end: position + count - 1 };
    position += count;
  }
  return ranges;
}

export function getStudioAtlasTimelineCoverage(ranges, timelineLength) {
  if (!Number.isInteger(timelineLength) || timelineLength < 0) {
    throw new RangeError("Atlas timeline length must be a non-negative integer.");
  }
  const coverage = Array(timelineLength).fill(0);
  for (const range of Object.values(ranges || {})) {
    if (!Number.isInteger(range?.start) || !Number.isInteger(range?.end) || range.end < range.start) continue;
    const start = Math.max(0, range.start);
    const end = Math.min(timelineLength - 1, range.end);
    for (let position = start; position <= end; position += 1) coverage[position] += 1;
  }
  return {
    overlapPositions: coverage.flatMap((count, position) => count > 1 ? [position] : []),
    unassignedPositions: coverage.flatMap((count, position) => count === 0 ? [position] : []),
    assignedPositions: coverage.flatMap((count, position) => count > 0 ? [position] : [])
  };
}

export function normalizeStudioAtlasPreviewScale(value) {
  const scale = Number(value);
  if (!Number.isFinite(scale)) throw new RangeError("Atlas preview scale must be finite.");
  return Math.round(Math.max(0.5, Math.min(2, scale)) * 100) / 100;
}

export function snapStudioAtlasTimelinePosition(clientX, rectLeft, rectWidth, positionCount) {
  if (![clientX, rectLeft, rectWidth, positionCount].every(Number.isFinite) ||
      rectWidth <= 0 || !Number.isInteger(positionCount) || positionCount < 1) {
    throw new RangeError("Atlas timeline pointer bounds are invalid.");
  }
  const ratio = (clientX - rectLeft) / rectWidth;
  return Math.max(0, Math.min(positionCount - 1, Math.floor(ratio * positionCount)));
}

export function setStudioAtlasAnimationBoundary(ranges, animationName, field, position, positionCount) {
  if (field !== "start" && field !== "end") throw new TypeError("Atlas animation boundary must be start or end.");
  if (!Number.isInteger(position) || !Number.isInteger(positionCount) || positionCount < 1) {
    throw new RangeError("Atlas animation boundary position is invalid.");
  }
  const boundedPosition = Math.max(0, Math.min(positionCount - 1, position));
  const current = ranges?.[animationName] || { start: 0, end: -1 };
  const safePosition = current.end >= current.start
    ? field === "start" ? Math.min(boundedPosition, current.end) : Math.max(boundedPosition, current.start)
    : boundedPosition;
  return {
    ...ranges,
    [animationName]: {
      ...current,
      [field]: safePosition
    }
  };
}

export function splitStudioAtlasAnimationRange(ranges, animations, animationName, newAnimationName, position, positionCount) {
  const name = String(newAnimationName || "").trim();
  const range = ranges?.[animationName];
  if (!name || Object.prototype.hasOwnProperty.call(animations || {}, name)) {
    throw new TypeError("A new, unused animation name is required.");
  }
  if (!Number.isInteger(position) || !Number.isInteger(positionCount) || positionCount < 1 ||
      !range || !Number.isInteger(range.start) || !Number.isInteger(range.end) ||
      position <= range.start || position > range.end || range.end >= positionCount) {
    throw new RangeError("The playhead must be after the first frame and inside the selected animation.");
  }
  const inherited = copyValue(animations[animationName]);
  const loopByDefault = ["idle", "walk", "run", "move"].includes(name.toLowerCase());
  return {
    animations: {
      ...animations,
      [name]: { ...inherited, loop: loopByDefault }
    },
    ranges: {
      ...ranges,
      [animationName]: { ...range, end: position - 1 },
      [name]: { start: position, end: range.end }
    }
  };
}

export function removeStudioAtlasAnimationRange(ranges, timeline, animationName) {
  const sourceTimeline = Array.isArray(timeline) ? timeline : [];
  const sourceRanges = ranges && typeof ranges === "object" ? ranges : {};
  const target = sourceRanges[animationName];
  if (!target || !Number.isInteger(target.start) || !Number.isInteger(target.end) || target.end < target.start) {
    const nextRanges = { ...sourceRanges };
    delete nextRanges[animationName];
    return { ranges: nextRanges, timeline: sourceTimeline.slice(), removedPositions: [] };
  }

  const remainingRanges = Object.entries(sourceRanges)
    .filter(([name]) => name !== animationName)
    .map(([, range]) => range);
  const removedPositions = [];
  for (let position = Math.max(0, target.start); position <= Math.min(sourceTimeline.length - 1, target.end); position += 1) {
    const stillReferenced = remainingRanges.some((range) =>
      Number.isInteger(range?.start) && Number.isInteger(range?.end) &&
      range.start <= position && position <= range.end
    );
    if (!stillReferenced) removedPositions.push(position);
  }

  const removed = new Set(removedPositions);
  const nextTimeline = sourceTimeline
    .filter((_, position) => !removed.has(position))
    .map((row, position) => ({ ...row, position }));
  const countRemovedBefore = (position) => removedPositions.filter((removedPosition) => removedPosition < position).length;
  const countRemovedThrough = (position) => removedPositions.filter((removedPosition) => removedPosition <= position).length;
  const nextRanges = {};
  for (const [name, range] of Object.entries(sourceRanges)) {
    if (name === animationName) continue;
    if (!Number.isInteger(range?.start) || !Number.isInteger(range?.end)) {
      nextRanges[name] = { ...range };
      continue;
    }
    nextRanges[name] = {
      ...range,
      start: range.start - countRemovedBefore(range.start),
      end: range.end - countRemovedThrough(range.end)
    };
  }
  return { ranges: nextRanges, timeline: nextTimeline, removedPositions };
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

export function moveStudioAtlasTimelinePosition(position, direction, start, end) {
  const first = Number(start);
  const last = Number(end);
  const current = Number(position);
  if (![first, last, current, Number(direction)].every(Number.isFinite) || last < first) return first;
  const length = last - first + 1;
  return first + (((current - first + Math.trunc(direction)) % length) + length) % length;
}

function referenceWithDuration(reference, durationMs) {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return copyValue(reference);
  if (reference && typeof reference === "object" && !Array.isArray(reference)) {
    return { ...copyValue(reference), durationMs };
  }
  return { frame: copyValue(reference), durationMs };
}

export function rebuildStudioAtlasAnimations(atlasAnimations, ranges, timeline) {
  const animations = {};
  for (const [animationName, animation] of Object.entries(atlasAnimations || {})) {
    const range = ranges?.[animationName];
    const start = Number(range?.start);
    const end = Number(range?.end);
    const rows = Number.isInteger(start) && Number.isInteger(end) && end >= start
      ? timeline.slice(Math.max(0, start), Math.min(timeline.length, end + 1))
      : [];
    const durations = rows.map((row) => row.durationMs);
    const preserveDurationArray = durations.length > 0 && durations.every((duration) => Number.isFinite(duration) && duration > 0);
    const frames = preserveDurationArray
      ? rows.map((row) => copyValue(row.reference))
      : rows.map((row) => referenceWithDuration(row.reference, row.durationMs));
    const rebuilt = { ...copyValue(animation), frames };
    if (preserveDurationArray) rebuilt.frameDurationsMs = durations;
    else delete rebuilt.frameDurationsMs;
    animations[animationName] = rebuilt;
  }
  return animations;
}

export function getUnusedStudioAtlasFrames(atlasFrames, atlasAnimations) {
  const referenced = new Set();
  for (const animation of Object.values(atlasAnimations || {})) {
    for (const reference of animation?.frames || []) {
      const name = frameReferenceValue(reference);
      if (name != null) referenced.add(name);
    }
  }
  return (Array.isArray(atlasFrames) ? atlasFrames : []).filter((frame, index) => {
    const name = String(frame?.name ?? frame?.index ?? index);
    return !referenced.has(name) && !referenced.has(String(frame?.index ?? index));
  });
}

function resolveAnimationFrame(reference, atlasFrames) {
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
  requireHitFrame = false,
  ranges = buildStudioAtlasAnimationRanges(atlasAnimations),
  timeline = buildStudioAtlasAnimationTimeline(atlasAnimations)
} = {}) {
  const warnings = [];
  const rebuilt = rebuildStudioAtlasAnimations(atlasAnimations, ranges, timeline);
  const sequenceFrames = (animationName) => {
    const range = ranges?.[animationName];
    if (!range || range.end < range.start) return [];
    return timeline.slice(range.start, range.end + 1).map((row) => resolveAnimationFrame(row.reference, atlasFrames));
  };

  for (const [animationName, animation] of Object.entries(rebuilt)) {
    if (!Array.isArray(animation.frames) || animation.frames.length === 0) {
      warnings.push({ code: "empty-animation", animationName });
      continue;
    }
    const frames = sequenceFrames(animationName);
    if (framesDifferSignificantly(frames[0], frames[frames.length - 1])) {
      warnings.push({ code: "animation-endpoint-difference", animationName });
    }
  }

  const attack = rebuilt.attack;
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
