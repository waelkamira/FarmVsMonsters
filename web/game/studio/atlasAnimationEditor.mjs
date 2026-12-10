function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function animationName(value) {
  const name = String(value ?? "").trim();
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new TypeError("اسم الحركة يجب أن يكون بين 1 و80 حرفاً دون محارف تحكم.");
  }
  return name;
}

function referenceName(reference, atlasFrames = []) {
  const raw = isRecord(reference)
    ? (reference.frame ?? reference.name ?? reference.index)
    : reference;
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isInteger(raw) && atlasFrames[raw]) {
    return frameName(atlasFrames[raw], raw);
  }
  return String(raw);
}

function frameName(frame, index) {
  return String(frame?.name ?? frame?.index ?? index);
}

function cloneClip(clip) {
  if (!isRecord(clip)) throw new TypeError("تعريف الحركة غير صالح.");
  return {
    ...clip,
    frames: Array.isArray(clip.frames) ? [...clip.frames] : [],
    ...(Array.isArray(clip.frameDurationsMs) ? { frameDurationsMs: [...clip.frameDurationsMs] } : {})
  };
}

function requireClip(animations, name) {
  if (!isRecord(animations) || !Object.hasOwn(animations, name)) {
    throw new TypeError('الحركة "' + name + '" غير موجودة.');
  }
  return cloneClip(animations[name]);
}

function assertInsertionIndex(index, length) {
  if (!Number.isInteger(index) || index < 0 || index > length) {
    throw new RangeError("موضع إدراج الإطار خارج تسلسل الحركة.");
  }
}

export function createStudioAtlasAnimation(animations, name, options = {}) {
  const key = animationName(name);
  if (!isRecord(animations)) throw new TypeError("قائمة الحركات غير صالحة.");
  if (Object.hasOwn(animations, key)) throw new TypeError('الحركة "' + key + '" موجودة مسبقاً.');
  if (!Array.isArray(options.frames) || options.frames.length < 1) {
    throw new TypeError("يجب اختيار إطار واحد على الأقل لإنشاء الحركة.");
  }
  const fps = Number(options.fps ?? 10);
  if (!Number.isFinite(fps) || fps <= 0 || fps > 60) throw new TypeError("FPS يجب أن يكون أكبر من 0 ولا يتجاوز 60.");
  const clip = {
    frames: [...options.frames],
    fps,
    loop: options.loop === true
  };
  if (Array.isArray(options.frameDurationsMs)) {
    if (options.frameDurationsMs.length !== clip.frames.length) {
      throw new TypeError("عدد مدد الإطارات يجب أن يطابق عدد الإطارات.");
    }
    clip.frameDurationsMs = [...options.frameDurationsMs];
  }
  return { ...animations, [key]: clip };
}

export function renameStudioAtlasAnimation(animations, currentName, nextName) {
  const current = animationName(currentName);
  const next = animationName(nextName);
  if (!isRecord(animations) || !Object.hasOwn(animations, current)) {
    throw new TypeError('الحركة "' + current + '" غير موجودة.');
  }
  if (current === next) return animations;
  if (Object.hasOwn(animations, next)) throw new TypeError('الحركة "' + next + '" موجودة مسبقاً.');
  const result = {};
  for (const [name, clip] of Object.entries(animations)) {
    Object.defineProperty(result, name === current ? next : name, {
      value: name === current ? clip : clip,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return result;
}

export function deleteStudioAtlasAnimation(animations, name) {
  const key = animationName(name);
  if (!isRecord(animations) || !Object.hasOwn(animations, key)) return animations;
  const result = { ...animations };
  delete result[key];
  return result;
}

export function insertStudioAtlasAnimationFrame(animations, name, reference, index) {
  const key = animationName(name);
  const clip = requireClip(animations, key);
  assertInsertionIndex(index, clip.frames.length);
  if (referenceName(reference) == null) throw new TypeError("مرجع إطار Atlas غير صالح.");
  clip.frames.splice(index, 0, reference);
  if (Array.isArray(clip.frameDurationsMs)) {
    const duration = isRecord(reference) && Number.isFinite(reference.durationMs)
      ? reference.durationMs
      : Math.min(2000, Math.max(16, Math.round(1000 / (Number(clip.fps) || 10))));
    clip.frameDurationsMs.splice(index, 0, duration);
  }
  return { ...animations, [key]: clip };
}

export function removeStudioAtlasAnimationFrame(animations, name, index) {
  const key = animationName(name);
  const clip = requireClip(animations, key);
  if (!Number.isInteger(index) || index < 0 || index >= clip.frames.length) {
    throw new RangeError("موضع الإطار المراد حذفه خارج تسلسل الحركة.");
  }
  clip.frames.splice(index, 1);
  if (Array.isArray(clip.frameDurationsMs)) clip.frameDurationsMs.splice(index, 1);
  return { ...animations, [key]: clip };
}

export function reorderStudioAtlasAnimationFrame(animations, name, fromIndex, toIndex) {
  const key = animationName(name);
  const clip = requireClip(animations, key);
  if (![fromIndex, toIndex].every(Number.isInteger) ||
      fromIndex < 0 || fromIndex >= clip.frames.length ||
      toIndex < 0 || toIndex >= clip.frames.length) {
    throw new RangeError("موضع إعادة ترتيب الإطار خارج تسلسل الحركة.");
  }
  if (fromIndex === toIndex) return animations;
  const [reference] = clip.frames.splice(fromIndex, 1);
  clip.frames.splice(toIndex, 0, reference);
  if (Array.isArray(clip.frameDurationsMs)) {
    const [duration] = clip.frameDurationsMs.splice(fromIndex, 1);
    clip.frameDurationsMs.splice(toIndex, 0, duration);
  }
  return { ...animations, [key]: clip };
}

function getClipFrameReference(clip, index) {
  const reference = clip.frames[index];
  if (reference === undefined) return undefined;
  const duration = clip.frameDurationsMs?.[index];
  if (duration == null || (isRecord(reference) && reference.durationMs != null)) return reference;
  return isRecord(reference)
    ? { ...reference, durationMs: duration }
    : { frame: reference, durationMs: duration };
}

export function copyStudioAtlasAnimationFrame(animations, sourceName, sourceIndex, targetName, targetIndex) {
  const source = requireClip(animations, animationName(sourceName));
  const reference = getClipFrameReference(source, sourceIndex);
  if (reference === undefined) throw new RangeError("موضع الإطار المصدر غير موجود.");
  return insertStudioAtlasAnimationFrame(animations, targetName, reference, targetIndex);
}

export function moveStudioAtlasAnimationFrame(animations, sourceName, sourceIndex, targetName, targetIndex) {
  const sourceKey = animationName(sourceName);
  const targetKey = animationName(targetName);
  if (sourceKey === targetKey) return reorderStudioAtlasAnimationFrame(animations, sourceKey, sourceIndex, targetIndex);
  const source = requireClip(animations, sourceKey);
  const reference = getClipFrameReference(source, sourceIndex);
  if (reference === undefined) throw new RangeError("موضع الإطار المصدر غير موجود.");
  let result = removeStudioAtlasAnimationFrame(animations, sourceKey, sourceIndex);
  const adjustedTarget = requireClip(result, targetKey);
  assertInsertionIndex(targetIndex, adjustedTarget.frames.length);
  result = insertStudioAtlasAnimationFrame(result, targetKey, reference, targetIndex);
  return result;
}

export function updateStudioAtlasAnimationFrameDuration(animations, name, index, durationMs) {
  const key = animationName(name);
  const clip = requireClip(animations, key);
  if (!Number.isInteger(index) || index < 0 || index >= clip.frames.length) {
    throw new RangeError("موضع الإطار المراد تعديل مدته خارج تسلسل الحركة.");
  }
  const duration = Number(durationMs);
  if (!Number.isFinite(duration) || duration < 16 || duration > 2000) {
    throw new TypeError("مدة الإطار يجب أن تكون بين 16 و2000 مللي ثانية.");
  }
  const defaultDuration = Math.min(2000, Math.max(16, Math.round(1000 / (Number(clip.fps) || 10))));
  const durations = Array.isArray(clip.frameDurationsMs)
    ? [...clip.frameDurationsMs]
    : clip.frames.map((reference) => {
      const existing = isRecord(reference) ? Number(reference.durationMs ?? reference.duration) : Number.NaN;
      return Number.isFinite(existing) ? existing : defaultDuration;
    });
  durations[index] = duration;
  clip.frameDurationsMs = durations;
  const reference = clip.frames[index];
  if (isRecord(reference)) {
    clip.frames[index] = { ...reference, durationMs: duration };
  }
  return { ...animations, [key]: clip };
}

export function updateStudioAtlasAnimationSettings(animations, name, updates) {
  const key = animationName(name);
  const clip = requireClip(animations, key);
  if (!isRecord(updates)) throw new TypeError("إعدادات الحركة غير صالحة.");
  const next = { ...clip, ...updates, frames: clip.frames };
  if (updates.fps != null && (!Number.isFinite(Number(updates.fps)) || Number(updates.fps) <= 0 || Number(updates.fps) > 60)) {
    throw new TypeError("FPS يجب أن يكون أكبر من 0 ولا يتجاوز 60.");
  }
  if (updates.loop != null && typeof updates.loop !== "boolean") {
    throw new TypeError("قيمة loop يجب أن تكون منطقية.");
  }
  return { ...animations, [key]: next };
}

export function setStudioAtlasAnimationFrameRange(animations, name, atlasFrames, startFrame, endFrame) {
  const key = animationName(name);
  const clip = requireClip(animations, key);
  if (!Array.isArray(atlasFrames) || atlasFrames.length === 0) {
    throw new TypeError("لا توجد إطارات Atlas لتحديد نطاق الحركة.");
  }
  const start = Number(startFrame);
  const end = Number(endFrame);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) {
    throw new RangeError("نطاق الإطارات غير صالح؛ يجب أن تكون البداية والنهاية رقمين صحيحين وأن تكون البداية قبل النهاية.");
  }

  const indexedFrames = atlasFrames.map((frame, position) => ({
    frame,
    index: Number(frame?.index ?? position),
    position
  }));
  if (indexedFrames.some((entry) => !Number.isInteger(entry.index) || entry.index < 0)) {
    throw new TypeError("تحتوي مكتبة Atlas على رقم إطار غير صالح.");
  }
  const selected = indexedFrames
    .filter((entry) => entry.index >= start && entry.index <= end)
    .sort((left, right) => left.index - right.index);
  if (!selected.length || selected[0].index !== start || selected[selected.length - 1].index !== end) {
    throw new RangeError("رقما البداية والنهاية يجب أن يطابقا إطارات موجودة في الأطلس.");
  }
  if (new Set(selected.map((entry) => entry.index)).size !== selected.length) {
    throw new TypeError("أرقام الإطارات داخل النطاق غير فريدة؛ لا يمكن تحديدها دون التباس.");
  }

  const previousDurations = new Map();
  clip.frames.forEach((reference, index) => {
    const frameKey = referenceName(reference, atlasFrames);
    if (frameKey == null) return;
    const duration = (isRecord(reference) ? reference.durationMs : undefined) ??
      clip.frameDurationsMs?.[index] ??
      (isRecord(reference) ? reference.duration : undefined);
    const queue = previousDurations.get(frameKey) || [];
    queue.push(duration);
    previousDurations.set(frameKey, queue);
  });

  const defaultDuration = Math.min(2000, Math.max(16, Math.round(1000 / (Number(clip.fps) || 10))));
  const nextFrames = [];
  const nextDurations = [];
  for (const entry of selected) {
    const frameKey = frameName(entry.frame, entry.position);
    const queue = previousDurations.get(frameKey);
    const previousDuration = queue?.length ? queue.shift() : undefined;
    const reference = { frame: frameKey };
    if (Array.isArray(clip.frameDurationsMs)) {
      nextDurations.push(previousDuration != null && Number.isFinite(Number(previousDuration))
        ? Number(previousDuration) : defaultDuration);
    } else if (previousDuration != null && Number.isFinite(Number(previousDuration))) {
      reference.durationMs = Number(previousDuration);
    }
    nextFrames.push(reference);
  }

  clip.frames = nextFrames;
  if (Array.isArray(clip.frameDurationsMs)) clip.frameDurationsMs = nextDurations;
  return { ...animations, [key]: clip };
}

export function getUnassignedStudioAtlasFrames(atlasFrames, animations) {
  const used = new Set();
  for (const clip of Object.values(animations || {})) {
    for (const reference of clip?.frames || []) {
      const name = referenceName(reference, atlasFrames);
      if (name != null) used.add(name);
    }
  }
  return (Array.isArray(atlasFrames) ? atlasFrames : [])
    .filter((frame, index) => !used.has(frameName(frame, index)));
}

export function getStudioAtlasFrameUsage(atlasFrames, animations) {
  const usage = Object.create(null);
  (Array.isArray(atlasFrames) ? atlasFrames : []).forEach((frame, index) => {
    usage[frameName(frame, index)] = [];
  });
  for (const [animationName, clip] of Object.entries(animations || {})) {
    for (const reference of clip?.frames || []) {
      const name = referenceName(reference, atlasFrames);
      if (name == null) continue;
      if (!Object.hasOwn(usage, name)) usage[name] = [];
      if (!usage[name].includes(animationName)) usage[name].push(animationName);
    }
  }
  return usage;
}

export function recordStudioAtlasAnimationHistory(history, snapshot, limit = 30) {
  const past = Array.isArray(history?.past) ? history.past : [];
  return { past: [...past, snapshot].slice(-Math.max(1, limit)), future: [] };
}

export function undoStudioAtlasAnimationHistory(history, current) {
  const past = Array.isArray(history?.past) ? history.past : [];
  const future = Array.isArray(history?.future) ? history.future : [];
  if (past.length === 0) return { animations: current, history: { past, future } };
  return {
    animations: past[past.length - 1],
    history: { past: past.slice(0, -1), future: [current, ...future] }
  };
}

export function redoStudioAtlasAnimationHistory(history, current) {
  const past = Array.isArray(history?.past) ? history.past : [];
  const future = Array.isArray(history?.future) ? history.future : [];
  if (future.length === 0) return { animations: current, history: { past, future } };
  return {
    animations: future[0],
    history: { past: [...past, current], future: future.slice(1) }
  };
}

export function validateStudioAtlasAnimationEditor(atlasFrames, animations) {
  const frames = Array.isArray(atlasFrames) ? atlasFrames : [];
  const names = new Set(frames.map(frameName));
  const errors = [];
  for (const [name, clip] of Object.entries(animations || {})) {
    if (!Array.isArray(clip?.frames) || clip.frames.length === 0) {
      errors.push({ code: "empty-animation", animationName: name });
      continue;
    }
    clip.frames.forEach((reference, index) => {
      const frame = referenceName(reference, frames);
      if (frame == null || !names.has(frame)) {
        errors.push({ code: "missing-frame", animationName: name, position: index, frame });
      }
    });
    if (!Number.isFinite(Number(clip.fps)) || Number(clip.fps) <= 0 || Number(clip.fps) > 60) {
      errors.push({ code: "invalid-fps", animationName: name });
    }
    if (Object.hasOwn(clip, "loop") && typeof clip.loop !== "boolean") errors.push({ code: "invalid-loop", animationName: name });
  }
  return { valid: errors.length === 0, errors };
}

function splitFrameAnimationName(value) {
  const name = String(value ?? "").trim();
  const match = name.match(/(?:^|[._\-\s])([A-Za-z][A-Za-z0-9-]*)[._\-\s]+(\d+)$/);
  if (!match) return null;
  const number = Number(match[2]);
  if (!Number.isSafeInteger(number)) return null;
  return { animationName: match[1], number };
}

/**
 * Suggests clips only from explicit frame-name suffix patterns.
 * Existing animation metadata is already authoritative and is never replaced.
 */
export function getStudioAtlasAnimationSuggestions(atlasFrames, animations) {
  const existing = new Set(Object.keys(animations || {}).map((name) => name.toLowerCase()));
  const usage = getStudioAtlasFrameUsage(atlasFrames, animations);
  const groups = new Map();
  (Array.isArray(atlasFrames) ? atlasFrames : []).forEach((frame, index) => {
    const name = frameName(frame, index);
    if ((usage[name] || []).length > 0) return;
    const parsed = splitFrameAnimationName(name);
    if (!parsed) return;
    const key = parsed.animationName.toLowerCase();
    if (existing.has(key)) return;
    const group = groups.get(key) || { name: parsed.animationName, entries: [] };
    group.entries.push({ name, number: parsed.number, atlasIndex: index });
    groups.set(key, group);
  });
  return [...groups.values()]
    .filter((group) => group.entries.length >= 2)
    .map((group) => ({
      name: group.name,
      frames: group.entries
        .sort((a, b) => a.number - b.number || a.atlasIndex - b.atlasIndex)
        .map((entry) => ({ frame: entry.name })),
      source: "frame-name-pattern",
      confidence: "explicit-suffix",
      explanation: "اقتراح مبني على اسم الإطار ورقمه الختامي؛ لم يُستخدم ترتيب الإطارات داخل صورة Atlas كدليل."
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function inspectStudioAtlasAnimationReadiness(atlasFrames, animations, options = {}) {
  const validation = validateStudioAtlasAnimationEditor(atlasFrames, animations);
  const usage = getStudioAtlasFrameUsage(atlasFrames, animations);
  const unassigned = (Array.isArray(atlasFrames) ? atlasFrames : [])
    .filter((frame, index) => (usage[frameName(frame, index)] || []).length === 0);
  const warnings = [];
  if (Object.keys(animations || {}).length === 0) {
    warnings.push({ code: "no-animations" });
  }
  if (unassigned.length > 0) {
    warnings.push({ code: "unassigned-frames", count: unassigned.length });
  }
  for (const warning of Array.isArray(options.sourceWarnings) ? options.sourceWarnings : []) {
    warnings.push({ code: "source-warning", message: String(warning) });
  }
  return {
    ready: validation.valid,
    valid: validation.valid,
    errors: validation.errors,
    warnings,
    counts: {
      animations: Object.keys(animations || {}).length,
      frames: Array.isArray(atlasFrames) ? atlasFrames.length : 0,
      unassignedFrames: unassigned.length
    }
  };
}

export function stepStudioAtlasAnimationPosition(position, direction, length) {
  if (!Number.isInteger(length) || length < 1) return 0;
  const current = Number.isFinite(Number(position)) ? Math.trunc(Number(position)) : 0;
  const delta = Number.isFinite(Number(direction)) ? Math.trunc(Number(direction)) : 0;
  return ((current + delta) % length + length) % length;
}
