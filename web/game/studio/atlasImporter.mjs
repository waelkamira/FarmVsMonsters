import { validateAtlasCombat } from "./atlasCombatRuntime.mjs";

const MAX_ATLAS_FRAMES = 100;
const MAX_FRAME_DURATION_MS = 2000;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function positiveInteger(value, label) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new TypeError(label + " must be a positive integer.");
  return number;
}

function atlasError(code, message, details = {}) {
  const error = new TypeError(message);
  error.name = "AtlasImportError";
  error.code = code;
  Object.assign(error, details);
  return error;
}

function own(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function readImageDimensions(type, bytes) {
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  if (type === "image/png" && data.length >= 24 &&
      data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  if (type !== "image/webp" || data.length < 20 ||
      data.toString("ascii", 0, 4) !== "RIFF" || data.toString("ascii", 8, 12) !== "WEBP") return null;

  let offset = 12;
  while (offset + 8 <= data.length) {
    const tag = data.toString("ascii", offset, offset + 4);
    const length = data.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + length > data.length) return null;
    if (tag === "VP8X" && length >= 10) {
      return {
        width: 1 + data[start + 4] + (data[start + 5] << 8) + (data[start + 6] << 16),
        height: 1 + data[start + 7] + (data[start + 8] << 8) + (data[start + 9] << 16)
      };
    }
    if (tag === "VP8L" && length >= 5 && data[start] === 0x2f) {
      return {
        width: 1 + data[start + 1] + ((data[start + 2] & 0x3f) << 8),
        height: 1 + (data[start + 2] >> 6) + (data[start + 3] << 2) + ((data[start + 4] & 0x0f) << 10)
      };
    }
    if (tag === "VP8 " && length >= 10 &&
        data[start + 3] === 0x9d && data[start + 4] === 0x01 && data[start + 5] === 0x2a) {
      return {
        width: data.readUInt16LE(start + 6) & 0x3fff,
        height: data.readUInt16LE(start + 8) & 0x3fff
      };
    }
    offset = start + length + (length & 1);
  }
  return null;
}

export async function validateAtlasImageBytes(type, bytes) {
  if (!["image/png", "image/webp"].includes(type)) {
    throw atlasError("INVALID_IMAGE_DATA", "Atlas images must be PNG or WebP.");
  }
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  try {
    const { default: sharp } = await import("sharp");
    const options = { failOn: "error", limitInputPixels: 64_000_000 };
    const metadata = await sharp(data, options).metadata();
    const expectedFormat = type === "image/png" ? "png" : "webp";
    if (metadata.format !== expectedFormat || !Number.isInteger(metadata.width) ||
        !Number.isInteger(metadata.height) || metadata.width < 1 || metadata.height < 1) {
      throw new Error("Image format or dimensions do not match the uploaded file.");
    }
    const pages = Math.max(1, Number(metadata.pages) || 1);
    if (pages !== 1) throw new Error("Atlas images must be static; animation belongs in Atlas frame metadata.");
    if (metadata.width * metadata.height > 64_000_000) {
      throw new Error("Decoded Atlas image exceeds the 64-megapixel safety limit.");
    }
    const { data: decoded, info } = await sharp(data, options)
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (!decoded.length || !Number.isInteger(info.width) || !Number.isInteger(info.height) ||
        info.width !== metadata.width || info.height !== metadata.height) {
      throw new Error("Image pixel data could not be decoded completely.");
    }
    return { width: metadata.width, height: metadata.height, pages };
  } catch (error) {
    throw atlasError("INVALID_IMAGE_DATA",
      "Atlas image is damaged or cannot be fully decoded. Re-export the PNG or WebP image and try again.",
      { cause: error?.message || String(error) });
  }
}

function animationSources(document, extra) {
  const sources = [];
  if (isRecord(document?.animations) || Array.isArray(document?.animations)) sources.push(document.animations);
  if (isRecord(extra?.animations) || Array.isArray(extra?.animations)) sources.push(extra.animations);
  else if (isRecord(extra)) sources.push(extra);
  return sources;
}

function frameReference(value, frames, name) {
  const raw = isRecord(value) ? (value.name ?? value.frame ?? value.index) : value;
  const frame = typeof raw === "number" ? frames[raw] : frames.find((entry) => entry.name === String(raw));
  if (!frame) throw new TypeError('Animation "' + name + '" references missing frame "' + String(raw) + '".');
  const duration = isRecord(value) ? (value.durationMs ?? value.duration) : undefined;
  return { frame: frame.name, ...(duration == null ? {} : { durationMs: Number(duration) }) };
}

function collectAnimations(sources, frames, frameTags = [], defaultFps = 10) {
  const animations = Object.create(null);
  const add = (name, definition) => {
    if (typeof name !== "string" || !name.trim()) throw new TypeError("Animation names must be non-empty strings.");
    if (Object.hasOwn(animations, name)) throw new TypeError('Duplicate animation name "' + name + '".');
    const config = Array.isArray(definition) ? { frames: definition } : definition;
    if (!isRecord(config) || !Array.isArray(config.frames) || !config.frames.length) {
      throw new TypeError('Animation "' + name + '" must contain an ordered, non-empty frames array.');
    }
    const sequence = config.frames.map((value) => frameReference(value, frames, name));
    const suppliedDurations = config.frameDurationsMs ?? config.durations ?? config.frameDurations;
    if (suppliedDurations != null) {
      if (!Array.isArray(suppliedDurations) || suppliedDurations.length !== sequence.length) {
        throw new TypeError('Animation "' + name + '" must define one frame duration per frame.');
      }
      sequence.forEach((frame, index) => {
        if (frame.durationMs == null) frame.durationMs = Number(suppliedDurations[index]);
      });
    }
    for (const [index, frame] of sequence.entries()) {
      if (frame.durationMs != null && (!Number.isFinite(frame.durationMs) || frame.durationMs < 16 || frame.durationMs > MAX_FRAME_DURATION_MS)) {
        throw new TypeError('Animation "' + name + '" frame duration ' + index + " must be between 16 and 2000 milliseconds.");
      }
      if (frame.durationMs != null) frame.durationMs = Math.round(frame.durationMs);
    }
    const fps = Number(config.fps ?? config.frameRate ?? defaultFps);
    if (!Number.isFinite(fps) || fps < 1 || fps > 60) throw new TypeError('Animation "' + name + '" FPS must be between 1 and 60.');
    animations[name] = {
      name,
      frames: sequence,
      fps,
      loop: config.loop ?? ["idle", "move", "walk", "run"].includes(name.toLowerCase()),
      ...(config.frameDurationsMs != null || config.durations != null || config.frameDurations != null
        ? { frameDurationsMs: sequence.map((frame) => frame.durationMs) }
        : {})
    };
  };

  for (const source of sources) {
    const entries = Array.isArray(source)
      ? source.map((definition) => [definition?.name, definition])
      : Object.entries(source);
    for (const [name, definition] of entries) add(name, definition);
  }
  for (const tag of frameTags) {
    if (!tag || typeof tag.name !== "string" || Object.hasOwn(animations, tag.name) ||
        !Number.isInteger(tag.from) || !Number.isInteger(tag.to) ||
        tag.from < 0 || tag.to < tag.from || tag.to >= frames.length) continue;
    const sequence = Array.from({ length: tag.to - tag.from + 1 }, (_, index) => frames[tag.from + index].name);
    add(tag.name, { frames: tag.direction === "reverse" ? sequence.reverse() : sequence, fps: tag.fps, loop: tag.loop });
  }
  return animations;
}

function detectAtlas(document) {
  if (!isRecord(document)) throw atlasError("INVALID_STRUCTURE", "Atlas metadata must be a JSON object.");
  const trimmedMetadataKeys = ["frame_width", "frame_height", "atlas_width", "atlas_height", "fps", "states"];
  const trimmedMetadataMarkerCount = trimmedMetadataKeys.filter((key) => own(document, key)).length;
  const hasTrimmedFrameOffsets = Array.isArray(document.frames) && document.frames.some((frame) =>
    isRecord(frame) && (own(frame, "ox") || own(frame, "oy"))
  );
  const hasTrimmedStructure = Array.isArray(document.frames) && trimmedMetadataMarkerCount >= 3 &&
    (own(document, "states") || hasTrimmedFrameOffsets);
  if (hasTrimmedStructure) return { format: "custom-trimmed-atlas-json", source: document };
  if (Number(document.frameWidth) > 0 && Number(document.frameHeight) > 0) return { format: "sprite-sheet-json", source: document };
  if (isRecord(document.frameConfig) && Number(document.frameConfig.frameWidth) > 0 && Number(document.frameConfig.frameHeight) > 0) {
    return { format: "sprite-sheet-json", source: { ...document, ...document.frameConfig } };
  }
  const texture = Array.isArray(document.textures) && document.textures.length === 1 ? document.textures[0] : null;
  const source = texture || document;
  if (!Array.isArray(source.frames) && !isRecord(source.frames)) {
    throw atlasError("UNSUPPORTED_FORMAT", "Unsupported Atlas JSON format. Expected TexturePacker/Phaser frames, explicit frameWidth/frameHeight, or custom trimmed Atlas fields.");
  }
  const app = String(source.meta?.app || document.meta?.app || "").toLowerCase();
  const format = String(document.format || source.format || "").toLowerCase();
  if (app.includes("texturepacker") || app.includes("codeandweb") || format.includes("texturepacker")) {
    return { format: "texturepacker-" + (Array.isArray(source.frames) ? "array" : "hash"), source };
  }
  if (app.includes("phaser") || app.includes("phaser editor") || texture ||
      (source.meta?.image && (source.meta?.size || source.meta?.textures))) {
    return { format: "phaser-atlas-" + (Array.isArray(source.frames) ? "array" : "hash"), source };
  }
  throw atlasError("UNSUPPORTED_FORMAT", "Atlas JSON format is ambiguous. Include TexturePacker or Phaser metadata, or use explicit frameWidth/frameHeight.");
}

const CUSTOM_ROOT_FIELDS = new Set(["file", "fps", "frame_width", "frame_height", "atlas_width", "atlas_height", "frames", "states", "combat"]);
const CUSTOM_FRAME_FIELDS = new Set(["x", "y", "w", "h", "ox", "oy"]);
const CUSTOM_STATE_FIELDS = new Set(["count", "sequence", "loop"]);

function unknownFieldWarnings(metadata) {
  const fields = [];
  for (const key of Object.keys(metadata)) {
    if (!CUSTOM_ROOT_FIELDS.has(key)) fields.push(key);
  }
  for (const [index, frame] of metadata.frames.entries()) {
    for (const key of Object.keys(frame)) {
      if (!CUSTOM_FRAME_FIELDS.has(key)) fields.push("frames[" + index + "]." + key);
    }
  }
  for (const [name, state] of Object.entries(metadata.states)) {
    for (const key of Object.keys(state)) {
      if (!CUSTOM_STATE_FIELDS.has(key)) fields.push("states." + name + "." + key);
    }
  }
  if (isRecord(metadata.combat)) {
    for (const key of Object.keys(metadata.combat)) {
      if (!["facing", "walkSpeed", "range", "damage", "hitFrame", "cooldownMs", "hurtImmunityMs"].includes(key)) {
        fields.push("combat." + key);
      }
    }
  }
  if (!fields.length) return [];
  const shown = fields.slice(0, 20);
  const suffix = fields.length > shown.length ? " (and " + (fields.length - shown.length) + " more)" : "";
  return ["Uninterpreted fields are retained in the original JSON source: " + shown.join(", ") + suffix + "."];
}

function atlasReferenceIndex(reference, frames, indicesByName, animationName, position) {
  const raw = isRecord(reference) ? (reference.frame ?? reference.name ?? reference.index) : reference;
  const index = typeof raw === "number"
    ? (Number.isInteger(raw) ? raw : -1)
    : indicesByName.get(String(raw));
  if (!Number.isInteger(index) || index < 0 || index >= frames.length) {
    throw atlasError("INVALID_ANIMATION_SEQUENCE", 'Animation "' + animationName + '" sequence position ' +
      position + ' references missing frame "' + String(raw) + '".');
  }
  return index;
}

function validateFrameDuration(value, animationName, position) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 16 || value > MAX_FRAME_DURATION_MS) {
    throw atlasError("INVALID_ANIMATION_SEQUENCE", 'Animation "' + animationName + '" frame duration ' +
      position + " must be between 16 and " + MAX_FRAME_DURATION_MS + " milliseconds.");
  }
}

export function validateAtlasStudioData({
  atlasFrames,
  atlasAnimations,
  atlasFrameConfig = {},
  atlasCombat = null,
  sourceName = ""
} = {}) {
  if (!Array.isArray(atlasFrames) || atlasFrames.length < 1 || atlasFrames.length > MAX_ATLAS_FRAMES) {
    throw atlasError("INVALID_STRUCTURE", "Atlas frames must be a non-empty array containing at most " + MAX_ATLAS_FRAMES + " frames.");
  }
  if (!isRecord(atlasAnimations)) {
    throw atlasError("INVALID_ANIMATION_SEQUENCE", "Atlas animations must be an object keyed by animation name.");
  }
  if (atlasFrameConfig.fps != null) {
    const fps = Number(atlasFrameConfig.fps);
    if (!Number.isFinite(fps) || fps <= 0 || fps > 60) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", "Atlas FPS must be greater than 0 and no greater than 60.");
    }
  }

  const indicesByName = new Map();
  atlasFrames.forEach((frame, index) => {
    if (!isRecord(frame)) throw atlasError("INVALID_STRUCTURE", "Atlas frame " + index + " must be an object.");
    const name = String(frame.name ?? frame.index ?? index);
    if (indicesByName.has(name)) throw atlasError("INVALID_STRUCTURE", 'Duplicate Atlas frame name "' + name + '".');
    indicesByName.set(name, index);
  });

  const animations = Object.create(null);
  let attackSequence = [];
  for (const [name, animation] of Object.entries(atlasAnimations)) {
    if (!name.trim() || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", "Animation names must be non-empty strings up to 80 characters without control characters.");
    }
    if (!isRecord(animation) || !Array.isArray(animation.frames) || animation.frames.length < 1) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", 'Animation "' + name + '" must contain an ordered, non-empty frames array.');
    }
    const fps = Number(animation.fps ?? atlasFrameConfig.fps ?? 10);
    if (!Number.isFinite(fps) || fps <= 0 || fps > 60) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", 'Animation "' + name + '" FPS must be greater than 0 and no greater than 60.');
    }
    if (own(animation, "loop") && typeof animation.loop !== "boolean") {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", 'Animation "' + name + '" loop must be a boolean when supplied.');
    }
    const suppliedDurations = animation.frameDurationsMs;
    if (suppliedDurations != null &&
        (!Array.isArray(suppliedDurations) || suppliedDurations.length !== animation.frames.length)) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", 'Animation "' + name + '" must define one frame duration per frame.');
    }
    const references = [];
    animation.frames.forEach((reference, position) => {
      const frameIndex = atlasReferenceIndex(reference, atlasFrames, indicesByName, name, position);
      if (isRecord(reference)) {
        const duration = reference.durationMs ?? reference.duration;
        if (duration != null) validateFrameDuration(duration, name, position);
      }
      if (suppliedDurations != null) validateFrameDuration(suppliedDurations[position], name, position);
      references.push(frameIndex);
    });
    animations[name] = JSON.parse(JSON.stringify(animation));
    if (name === "attack") attackSequence = references;
  }

  let combat = null;
  if (atlasCombat != null) {
    if (!isRecord(atlasCombat)) {
      throw atlasError("INVALID_COMBAT_CONFIG", "atlasCombat must be an object or null.", { sourceName });
    }
    const supported = new Set([
      "facing", "walkSpeed", "range", "damage", "hitFrame", "cooldownMs", "hurtImmunityMs",
      "fps", "attackSequenceLength", "unsupportedFields"
    ]);
    const unsupported = Object.keys(atlasCombat).filter((field) => !supported.has(field));
    if (unsupported.length) {
      throw atlasError("INVALID_COMBAT_CONFIG", "Unsupported atlasCombat fields: " + unsupported.join(", ") + ".", { sourceName });
    }
    if (atlasCombat.unsupportedFields != null &&
        (!Array.isArray(atlasCombat.unsupportedFields) || atlasCombat.unsupportedFields.some((field) => typeof field !== "string"))) {
      throw atlasError("INVALID_COMBAT_CONFIG", "atlasCombat.unsupportedFields must be an array of strings.", { sourceName });
    }
    const combatFields = ["facing", "walkSpeed", "range", "damage", "hitFrame", "cooldownMs", "hurtImmunityMs"];
    const sourceCombat = Object.fromEntries(combatFields
      .filter((field) => own(atlasCombat, field))
      .map((field) => [field, atlasCombat[field]]));
    const attack = atlasAnimations.attack;
    const fps = attack?.fps ?? atlasFrameConfig.fps;
    const validated = validateAtlasCombat({
      combat: sourceCombat,
      states: { attack: { sequence: attackSequence } },
      fps
    }, { sourceName });
    const retainedUnsupported = Array.isArray(atlasCombat.unsupportedFields) ? atlasCombat.unsupportedFields : [];
    combat = { ...validated, unsupportedFields: [...new Set([...validated.unsupportedFields, ...retainedUnsupported])] };
  }

  return { atlasAnimations: JSON.parse(JSON.stringify(animations)), atlasCombat: combat };
}

export function getAtlasReimportConflicts(existing, parsed) {
  const edits = existing?.atlasUserEdits || {};
  const conflicts = [];
  if (edits.atlasAnimations?.userEdited === true) {
    conflicts.push({ field: "atlasAnimations", reason: "user-edited" });
  }
  if (edits.atlasCombat?.userEdited === true) {
    conflicts.push({ field: "atlasCombat", reason: "user-edited" });
  }
  if (existing?.atlasCombat != null && parsed?.atlasCombat == null &&
      !conflicts.some((conflict) => conflict.field === "atlasCombat")) {
    conflicts.push({ field: "atlasCombat", reason: "new-json-omits-existing-combat" });
  }
  return conflicts;
}

export function resolveAtlasReimportEdits(existing, parsed, resolution) {
  const conflicts = getAtlasReimportConflicts(existing, parsed);
  if (conflicts.length && !["keep", "apply"].includes(resolution)) {
    const error = atlasError("ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED",
      "Atlas re-import requires an explicit decision for existing Studio edits.", { conflicts });
    throw error;
  }
  if (resolution != null && !["keep", "apply"].includes(resolution)) {
    throw atlasError("INVALID_ATLAS_EDIT_RESOLUTION", 'atlasEditResolution must be "keep" or "apply".');
  }

  const edits = JSON.parse(JSON.stringify(existing?.atlasUserEdits || {}));
  const keepAnimations = resolution === "keep" && edits.atlasAnimations?.userEdited === true;
  const keepCombat = resolution === "keep" && (
    edits.atlasCombat?.userEdited === true ||
    (parsed?.atlasCombat == null && existing?.atlasCombat != null)
  );
  const atlasAnimations = keepAnimations ? existing.atlasAnimations : (parsed.atlasAnimations || parsed.animations);
  const atlasCombat = keepCombat ? existing.atlasCombat : parsed.atlasCombat ?? null;
  if (!keepAnimations) delete edits.atlasAnimations;
  if (!keepCombat) delete edits.atlasCombat;

  const validated = validateAtlasStudioData({
    atlasFrames: parsed.atlasFrames || parsed.frames,
    atlasAnimations,
    atlasFrameConfig: parsed.atlasFrameConfig || parsed.frameConfig || {},
    atlasCombat,
    sourceName: parsed.sourceName || ""
  });
  return {
    atlasAnimations: validated.atlasAnimations,
    atlasCombat: validated.atlasCombat,
    atlasUserEdits: Object.keys(edits).length ? edits : undefined
  };
}

function parseCustomTrimmedAtlas(metadata, dimensions, externalAnimations = null, sourceName = "") {
  const required = ["frame_width", "frame_height", "atlas_width", "atlas_height", "fps", "frames", "states"];
  const missing = required.filter((key) => !own(metadata, key));
  if (missing.length) {
    throw atlasError("INVALID_STRUCTURE", "Custom trimmed Atlas JSON is missing required fields: " + missing.join(", ") + ".");
  }
  const logicalWidth = metadata.frame_width;
  const logicalHeight = metadata.frame_height;
  const atlasWidth = metadata.atlas_width;
  const atlasHeight = metadata.atlas_height;
  if (![logicalWidth, logicalHeight, atlasWidth, atlasHeight].every((value) => Number.isInteger(value) && value > 0)) {
    throw atlasError("INVALID_STRUCTURE", "frame_width, frame_height, atlas_width, and atlas_height must be positive integers.");
  }
  const fps = metadata.fps;
  if (typeof fps !== "number" || !Number.isFinite(fps) || fps <= 0 || fps > 60) {
    throw atlasError("INVALID_STRUCTURE", "Custom trimmed Atlas fps must be a finite number greater than 0 and no greater than 60.");
  }
  if (!Array.isArray(metadata.frames) || metadata.frames.length < 1 || metadata.frames.length > MAX_ATLAS_FRAMES) {
    throw atlasError("INVALID_STRUCTURE", "Custom trimmed Atlas frames must be a non-empty array containing at most " + MAX_ATLAS_FRAMES + " frames.");
  }
  if (!isRecord(metadata.states) || Object.keys(metadata.states).length < 1) {
    throw atlasError("INVALID_STRUCTURE", "Custom trimmed Atlas states must be a non-empty object.");
  }

  const declaredDimensionsDiffer = atlasWidth !== dimensions.width || atlasHeight !== dimensions.height;
  const requiresProportionalScaling = declaredDimensionsDiffer && metadata.frames.some((frame) =>
    isRecord(frame) && (frame.x + frame.w > dimensions.width || frame.y + frame.h > dimensions.height)
  );
  const scaleX = requiresProportionalScaling ? dimensions.width / atlasWidth : 1;
  const scaleY = requiresProportionalScaling ? dimensions.height / atlasHeight : 1;
  const scaledLogicalWidth = Math.max(1, Math.round(logicalWidth * scaleX));
  const scaledLogicalHeight = Math.max(1, Math.round(logicalHeight * scaleY));
  const scaleCoordinate = (value, scale) => Math.round(value * scale);
  const scaleExtent = (origin, extent, scale) =>
    Math.max(1, scaleCoordinate(origin + extent, scale) - scaleCoordinate(origin, scale));
  const outside = [];
  const invalidLogical = [];
  const frames = metadata.frames.map((frame, index) => {
    if (!isRecord(frame) ||
        !["x", "y", "w", "h"].every((key) => Number.isInteger(frame[key])) ||
        !["ox", "oy"].every((key) => typeof frame[key] === "number" && Number.isFinite(frame[key]))) {
      throw atlasError("INVALID_STRUCTURE", "Frame " + index + " must define integer x/y/w/h and finite numeric ox/oy.");
    }
    if (frame.w < 1 || frame.h < 1) {
      throw atlasError("INVALID_FRAME_BOUNDARIES", "Frame " + index + " width and height must be positive integers.");
    }
    const x = scaleCoordinate(frame.x, scaleX);
    const y = scaleCoordinate(frame.y, scaleY);
    const width = scaleExtent(frame.x, frame.w, scaleX);
    const height = scaleExtent(frame.y, frame.h, scaleY);
    const offsetX = Math.floor(frame.ox * scaleX);
    const offsetY = Math.floor(frame.oy * scaleY);
    if (x < 0 || y < 0 || width < 1 || height < 1) {
      throw atlasError("INVALID_FRAME_BOUNDARIES", "Frame " + index + " has invalid atlas coordinates x=" + x + ", y=" + y + ", w=" + width + ", h=" + height + ".");
    }
    if (offsetX < 0 || offsetY < 0 || offsetX + width > scaledLogicalWidth || offsetY + height > scaledLogicalHeight) {
      invalidLogical.push({ index, x: offsetX, y: offsetY, width, height, logicalWidth: scaledLogicalWidth, logicalHeight: scaledLogicalHeight });
    }
    if (x + width > dimensions.width || y + height > dimensions.height) {
      outside.push({ index, x, y, width, height });
    }
    return {
      name: String(index),
      index,
      x,
      y,
      width,
      height,
      offsetX,
      offsetY,
      logicalWidth: scaledLogicalWidth,
      logicalHeight: scaledLogicalHeight,
      sourceSize: { w: scaledLogicalWidth, h: scaledLogicalHeight },
      spriteSourceSize: { x: offsetX, y: offsetY, w: width, h: height },
      trimmed: true
    };
  });

  if (outside.length) {
    const limit = 12;
    const locations = outside.slice(0, limit).map((frame) =>
      "#" + frame.index + " (x=" + frame.x + ", y=" + frame.y + ", w=" + frame.width + ", h=" + frame.height + ")"
    );
    const remaining = outside.length > limit ? " and " + (outside.length - limit) + " more" : "";
    throw atlasError(
      "INVALID_FRAME_BOUNDARIES",
      outside.length + " frame(s) are outside the actual image boundaries (" + dimensions.width + "×" + dimensions.height +
        "): " + locations.join("; ") + remaining + ".",
      { actualDimensions: dimensions, outOfBoundsFrames: outside }
    );
  }
  if (invalidLogical.length) {
    const detail = invalidLogical.slice(0, 12).map((frame) =>
      "#" + frame.index + " offset (" + frame.x + ", " + frame.y + "), cropped size " +
      frame.width + "×" + frame.height + ", logical size " + frame.logicalWidth + "×" + frame.logicalHeight
    ).join("; ");
    const remaining = invalidLogical.length > 12 ? " and " + (invalidLogical.length - 12) + " more" : "";
    throw atlasError("INVALID_FRAME_BOUNDARIES", invalidLogical.length +
      " frame(s) do not fit their logical frame box: " + detail + remaining + ".",
      { invalidLogicalFrames: invalidLogical });
  }

  const animations = Object.create(null);
  for (const [name, state] of Object.entries(metadata.states)) {
    if (!name.trim() || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", "State names must be non-empty strings up to 80 characters without control characters.");
    }
    if (!isRecord(state) || !Array.isArray(state.sequence) || state.sequence.length < 1) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", 'State "' + name + '" must define a non-empty sequence array.');
    }
    if (own(state, "count") && (!Number.isInteger(state.count) || state.count !== state.sequence.length)) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", 'State "' + name + '" count must match its sequence length (' + state.sequence.length + ").");
    }
    const sequence = state.sequence.map((frameIndex, position) => {
      if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= frames.length) {
        throw atlasError("INVALID_ANIMATION_SEQUENCE", 'State "' + name + '" sequence position ' + position +
          " references invalid frame index " + String(frameIndex) + "; valid indices are 0 to " + (frames.length - 1) + ".");
      }
      return { frame: String(frameIndex) };
    });
    animations[name] = { name, frames: sequence, fps, loop: state.loop ?? ["idle", "move", "walk", "run"].includes(name.toLowerCase()) };
  }
  const extraAnimations = collectAnimations(animationSources({}, externalAnimations), frames, [], fps);
  for (const [name, animation] of Object.entries(extraAnimations)) {
    if (own(animations, name)) {
      throw atlasError("INVALID_ANIMATION_SEQUENCE", 'Animation "' + name + '" is defined in both custom Atlas states and the separate animation JSON.');
    }
    animations[name] = animation;
  }

  const atlasCombat = own(metadata, "combat")
    ? validateAtlasCombat(metadata, { sourceName })
    : null;
  const validatedAtlasData = validateAtlasStudioData({
    atlasFrames: frames,
    atlasAnimations: animations,
    atlasFrameConfig: { fps },
    atlasCombat,
    sourceName
  });
  return {
    format: "custom-trimmed-atlas-json",
    dimensions,
    frames,
    frameConfig: {
      frameWidth: scaledLogicalWidth,
      frameHeight: scaledLogicalHeight,
      atlasWidth: dimensions.width,
      atlasHeight: dimensions.height,
      fps,
      ...(typeof metadata.file === "string" ? { file: metadata.file } : {})
    },
    animations: validatedAtlasData.atlasAnimations,
    ...(validatedAtlasData.atlasCombat ? { atlasCombat: validatedAtlasData.atlasCombat } : {}),
    warnings: [
      ...unknownFieldWarnings(metadata),
      ...(declaredDimensionsDiffer
        ? [requiresProportionalScaling
          ? "Declared Atlas canvas " + atlasWidth + "×" + atlasHeight + " differs from the selected image " + dimensions.width + "×" + dimensions.height + "; out-of-bounds frame geometry was proportionally scaled to the actual image."
          : "Declared Atlas canvas " + atlasWidth + "×" + atlasHeight + " differs from the selected image " + dimensions.width + "×" + dimensions.height + "; authored frame coordinates already fit and were preserved."]
        : [])
    ],
    sourceMetadata: {
      ...(typeof metadata.file === "string" ? { file: metadata.file } : {}),
      fps,
      frameWidth: logicalWidth,
      frameHeight: logicalHeight,
      atlasWidth,
      atlasHeight
    }
  };
}

function normalizeAtlasFrames(source, dimensions) {
  const entries = Array.isArray(source.frames)
    ? source.frames.map((value, index) => [String(value?.filename ?? value?.name ?? index), value])
    : Object.entries(source.frames);
  if (!entries.length || entries.length > MAX_ATLAS_FRAMES) {
    throw new TypeError("Atlas must contain between 1 and " + MAX_ATLAS_FRAMES + " frames.");
  }
  const declared = source.meta?.size || source.meta?.textures?.[0]?.size || source.size;
  const declaredWidth = Number(declared?.w ?? declared?.width);
  const declaredHeight = Number(declared?.h ?? declared?.height);
  const hasDeclaredSize = Number.isInteger(declaredWidth) && declaredWidth > 0 &&
    Number.isInteger(declaredHeight) && declaredHeight > 0;
  const declaredDiffers = hasDeclaredSize &&
    (declaredWidth !== dimensions.width || declaredHeight !== dimensions.height);
  const requiresScaling = declaredDiffers && entries.some(([, value]) => {
    const rect = value?.frame || value;
    const x = Number(rect?.x), y = Number(rect?.y);
    const width = Number(rect?.w ?? rect?.width), height = Number(rect?.h ?? rect?.height);
    return Number.isFinite(x + width) && Number.isFinite(y + height) &&
      (x + width > dimensions.width || y + height > dimensions.height);
  });
  const scaleX = requiresScaling ? dimensions.width / declaredWidth : 1;
  const scaleY = requiresScaling ? dimensions.height / declaredHeight : 1;
  const scaledPoint = (value, scale) => Math.round(value * scale);
  const scaledExtent = (origin, extent, scale) =>
    Math.max(1, scaledPoint(origin + extent, scale) - scaledPoint(origin, scale));
  const scaleSize = (record) => {
    if (!isRecord(record) || !requiresScaling) return record;
    const result = { ...record };
    if (Number.isFinite(Number(record.w))) result.w = scaledExtent(0, Number(record.w), scaleX);
    if (Number.isFinite(Number(record.h))) result.h = scaledExtent(0, Number(record.h), scaleY);
    if (Number.isFinite(Number(record.width))) result.width = scaledExtent(0, Number(record.width), scaleX);
    if (Number.isFinite(Number(record.height))) result.height = scaledExtent(0, Number(record.height), scaleY);
    if (Number.isFinite(Number(record.x))) result.x = scaledPoint(Number(record.x), scaleX);
    if (Number.isFinite(Number(record.y))) result.y = scaledPoint(Number(record.y), scaleY);
    return result;
  };
  const names = new Set();
  return entries.map(([name, value], index) => {
    if (names.has(name)) throw new TypeError('Duplicate atlas frame name "' + name + '".');
    names.add(name);
    const rect = value?.frame || value;
    const rawX = Number(rect?.x), rawY = Number(rect?.y);
    const rawWidth = Number(rect?.w ?? rect?.width), rawHeight = Number(rect?.h ?? rect?.height);
    if (![rawX, rawY, rawWidth, rawHeight].every(Number.isInteger) ||
        rawX < 0 || rawY < 0 || rawWidth < 1 || rawHeight < 1) {
      throw new TypeError('Invalid geometry for atlas frame "' + name + '".');
    }
    const x = scaledPoint(rawX, scaleX);
    const y = scaledPoint(rawY, scaleY);
    const width = scaledExtent(rawX, rawWidth, scaleX);
    const height = scaledExtent(rawY, rawHeight, scaleY);
    if (x + width > dimensions.width || y + height > dimensions.height) {
      throw atlasError("INVALID_FRAME_BOUNDARIES", 'Atlas frame "' + name + '" exceeds image bounds (' + dimensions.width + "×" + dimensions.height + ").");
    }
    return {
      name, index, x, y, width, height,
      ...(isRecord(value?.sourceSize) ? { sourceSize: scaleSize(value.sourceSize) } : {}),
      ...(isRecord(value?.spriteSourceSize) ? { spriteSourceSize: scaleSize(value.spriteSourceSize) } : {}),
      ...(isRecord(value?.pivot) ? { pivot: value.pivot } : {}),
      ...(typeof value?.rotated === "boolean" ? { rotated: value.rotated } : {}),
      ...(typeof value?.trimmed === "boolean" ? { trimmed: value.trimmed } : {})
    };
  });
}

function spriteSheetFrames(source, dimensions) {
  const frameWidth = positiveInteger(source.frameWidth, "frameWidth");
  const frameHeight = positiveInteger(source.frameHeight, "frameHeight");
  const margin = Number(source.margin ?? 0);
  const spacing = Number(source.spacing ?? 0);
  if (!Number.isInteger(margin) || margin < 0 || !Number.isInteger(spacing) || spacing < 0) {
    throw new TypeError("Sprite Sheet margin and spacing must be non-negative integers.");
  }
  const columns = Math.floor((dimensions.width - margin * 2 + spacing) / (frameWidth + spacing));
  const rows = Math.floor((dimensions.height - margin * 2 + spacing) / (frameHeight + spacing));
  const declaredCount = Number(source.frameCount ?? source.frames);
  const count = Number.isInteger(declaredCount) && declaredCount > 0 ? declaredCount : rows * columns;
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1 ||
      count < 1 || count > MAX_ATLAS_FRAMES || count > rows * columns) {
    throw new TypeError("Sprite Sheet frameWidth/frameHeight do not fit the actual image dimensions.");
  }
  return Array.from({ length: count }, (_, index) => ({
    name: String(index),
    index,
    x: margin + (index % columns) * (frameWidth + spacing),
    y: margin + Math.floor(index / columns) * (frameHeight + spacing),
    width: frameWidth,
    height: frameHeight
  }));
}

export function parseAtlasImport({ imageType, imageBytes, imageDimensions, metadata, animations = null, sourceName = "" }) {
  const dimensions = imageDimensions || readImageDimensions(imageType, imageBytes);
  if (!dimensions || !Number.isInteger(dimensions.width) || !Number.isInteger(dimensions.height) ||
      dimensions.width < 1 || dimensions.height < 1) {
    throw atlasError("INVALID_IMAGE", "Could not read the PNG/WebP image dimensions.");
  }
  const detected = detectAtlas(metadata);
  if (detected.format === "custom-trimmed-atlas-json") {
    try {
      return parseCustomTrimmedAtlas(detected.source, dimensions, animations, sourceName);
    } catch (error) {
      error.format = detected.format;
      throw error;
    }
  }
  const frames = detected.format === "sprite-sheet-json"
    ? spriteSheetFrames(detected.source, dimensions)
    : normalizeAtlasFrames(detected.source, dimensions);
  const tagList = detected.source.meta?.frameTags || metadata.meta?.frameTags || [];
  const defaultFps = Number(detected.source.fps ?? detected.source.frameConfig?.fps ?? 10);
  const parsedAnimations = collectAnimations(
    animationSources(detected.source, animations),
    frames,
    tagList,
    defaultFps
  );
  const frameConfig = detected.format === "sprite-sheet-json" ? {
    frameWidth: positiveInteger(detected.source.frameWidth, "frameWidth"),
    frameHeight: positiveInteger(detected.source.frameHeight, "frameHeight"),
    margin: Number(detected.source.margin ?? 0),
    spacing: Number(detected.source.spacing ?? 0),
    fps: defaultFps
  } : { fps: defaultFps };
  const atlasCombat = own(metadata, "combat")
    ? validateAtlasCombat(metadata, { sourceName })
    : null;
  const validatedAtlasData = validateAtlasStudioData({
    atlasFrames: frames,
    atlasAnimations: parsedAnimations,
    atlasFrameConfig: frameConfig,
    atlasCombat,
    sourceName
  });
  return {
    format: detected.format,
    dimensions,
    frames,
    frameConfig,
    animations: validatedAtlasData.atlasAnimations,
    ...(validatedAtlasData.atlasCombat ? { atlasCombat: validatedAtlasData.atlasCombat } : {})
  };
}

export { readImageDimensions };
