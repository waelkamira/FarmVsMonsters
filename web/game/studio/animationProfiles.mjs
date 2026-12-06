const DEFAULT_FPS = Object.freeze({ idle: 6, attack: 12 });
function readFrame(value, field, maxFrame, fallback) {
  const number = Number(value ?? fallback);
  if (!Number.isInteger(number) || number < 0 || number > maxFrame) {
    throw new RangeError(field + " must be an integer between 0 and " + maxFrame + ".");
  }
  return number;
}
function readFps(value, field, fallback, allowFractional = false) {
  const number = Number(value ?? fallback);
  if ((!allowFractional && !Number.isInteger(number)) || !Number.isFinite(number) || number < 1 || number > 30) {
    throw new RangeError(field + (allowFractional ? " must be between 1 and 30 FPS." : " must be an integer between 1 and 30 FPS."));
  }
  return number;
}
function readClip(input, name, maxFrame, defaults, options) {
  const clip = input && typeof input === "object" ? input : {};
  const startFrame = readFrame(clip.startFrame, name + ".startFrame", maxFrame, defaults.startFrame);
  const endFrame = readFrame(clip.endFrame, name + ".endFrame", maxFrame, defaults.endFrame);
  if (endFrame < startFrame) throw new RangeError(name + " endFrame must be greater than or equal to startFrame.");
  const frameCount = endFrame - startFrame + 1;
  const suppliedDurations = clip.frameDurationsMs;
  let frameDurationsMs = null;
  if (suppliedDurations != null) {
    if (!Array.isArray(suppliedDurations) || suppliedDurations.length !== frameCount) {
      throw new RangeError(name + ".frameDurationsMs must contain one duration for each frame in the clip.");
    }
    frameDurationsMs = Object.freeze(suppliedDurations.map((value, index) => {
      const duration = Number(value);
      if (!Number.isFinite(duration) || duration < 16 || duration > 2000) {
        throw new RangeError(name + ".frameDurationsMs[" + index + "] must be between 16 and 2000 milliseconds.");
      }
      return Math.round(duration);
    }));
  }
  const effectiveDurations = frameDurationsMs || (
    options.disableDefaultAttackDurations !== true && name === "attack" && frameCount >= 3
      ? Object.freeze(Array.from({ length: frameCount }, (_, index) => index < 2 ? 180 : 70))
      : null
  );
  return Object.freeze({
    startFrame,
    endFrame,
    fps: readFps(clip.fps, name + ".fps", defaults.fps, options.allowFractionalFps === true),
    loop: options.preserveDeclaredLoop === true
      ? Boolean(clip.loop ?? (name === "idle" || name === "move"))
      : name === "idle" || name === "move" ? true : Boolean(clip.loop ?? false),
    ...(effectiveDurations ? { frameDurationsMs: effectiveDurations } : {})
  });
}
export function createStudioAnimationProfile(input, frameCount, options = {}) {
  const count = Number(frameCount);
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new RangeError("Sprite frame count must be an integer between 1 and 100.");
  }
  const profile = input && typeof input === "object" ? input : {};
  const clipOptions = options && typeof options === "object" ? options : {};
  const maxFrame = count - 1;
  return Object.freeze({
    idle: readClip(profile.idle, "idle", maxFrame, { startFrame: 0, endFrame: 0, fps: DEFAULT_FPS.idle }, clipOptions),
    move: readClip(profile.move, "move", maxFrame, { startFrame: 0, endFrame: maxFrame, fps: 10 }, clipOptions),
    attack: readClip(profile.attack, "attack", maxFrame, { startFrame: 0, endFrame: maxFrame, fps: DEFAULT_FPS.attack }, clipOptions)
  });
}
export function validateStudioAnimationProfile(input, frameCount) {
  try { return { valid: true, profile: createStudioAnimationProfile(input, frameCount), errors: [] }; }
  catch (error) { return { valid: false, profile: null, errors: [error.message] }; }
}
