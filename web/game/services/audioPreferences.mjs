const AUDIO_VOLUME_FLAGS = Object.freeze({
  musicVolume: "musicEnabled",
  effectsVolume: "effectsSoundEnabled",
  projectileVolume: "projectileSoundEnabled"
});

export function normalizeAudioVolume(rawValue) {
  if (
    rawValue === null ||
    rawValue === undefined ||
    (typeof rawValue === "string" && rawValue.trim() === "") ||
    (typeof rawValue !== "number" && typeof rawValue !== "string")
  ) {
    return null;
  }

  const numeric = Number(rawValue);
  if (!Number.isFinite(numeric)) return null;
  return Math.round(Math.max(0, Math.min(100, numeric)));
}

/**
 * Resolves the value shown by the pause menu.
 * Prefer the active battle scene so repeated adjustments still work when
 * localStorage is blocked or a previous write failed.
 */
export function resolveAudioVolumePreference(scene, key, storedValue, fallback) {
  const liveValue = normalizeAudioVolume(scene?.[key]);
  if (liveValue !== null) return liveValue;

  const persistedValue = normalizeAudioVolume(storedValue);
  if (persistedValue !== null) return persistedValue;

  return normalizeAudioVolume(fallback) ?? 0;
}

/**
 * Applies an in-battle preference to the live Phaser scene. User changes persist
 * all channels through the existing preference writer; pass { persist: false }
 * during slider initialization to synchronize runtime state without a storage write.
 * The scene may be paused: music is re-armed by resumeFromPause() after the audio context resumes.
 */
export function applyAudioVolumePreference(scene, key, rawValue, options = {}) {
  const enabledFlag = AUDIO_VOLUME_FLAGS[key];
  const volume = normalizeAudioVolume(rawValue);
  if (!scene || !enabledFlag || volume === null || typeof scene.saveAudioPreferences !== "function") {
    return false;
  }

  const persist = options?.persist !== false;
  scene[key] = volume;
  scene[enabledFlag] = volume > 0;

  // Keep the shared Phaser registry in sync even during initial slider setup.
  if (typeof scene.registry?.set === "function") {
    scene.registry.set(enabledFlag, volume > 0);
  }

  if (key === "musicVolume" && volume === 0) {
    scene.stopBackgroundMusic?.();
  }

  if (persist) scene.saveAudioPreferences();
  return true;
}
