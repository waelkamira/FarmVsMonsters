import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyAudioVolumePreference,
  normalizeAudioVolume,
  resolveAudioVolumePreference
} from "../game/services/audioPreferences.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pauseScene = readFileSync(resolve(here, "../game/scenes/PauseScene.js"), "utf8");
const battleScene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");

function createBattleScene() {
  return {
    musicVolume: 70,
    effectsVolume: 80,
    projectileVolume: 65,
    musicEnabled: true,
    effectsSoundEnabled: true,
    projectileSoundEnabled: true,
    saves: 0,
    stoppedMusic: 0,
    registry: {
      values: {},
      set(key, value) { this.values[key] = value; }
    },
    saveAudioPreferences() { this.saves += 1; },
    stopBackgroundMusic() { this.stoppedMusic += 1; }
  };
}

test("audio volume normalization rounds and clamps values to the supported range", () => {
  assert.equal(normalizeAudioVolume(12.4), 12);
  assert.equal(normalizeAudioVolume(12.5), 13);
  assert.equal(normalizeAudioVolume(-5), 0);
  assert.equal(normalizeAudioVolume(140), 100);
  assert.equal(normalizeAudioVolume("45"), 45);
});

test("audio volume normalization rejects empty and non-finite values", () => {
  assert.equal(normalizeAudioVolume(""), null);
  assert.equal(normalizeAudioVolume("   "), null);
  assert.equal(normalizeAudioVolume("loud"), null);
  assert.equal(normalizeAudioVolume(Number.NaN), null);
  assert.equal(normalizeAudioVolume(Number.POSITIVE_INFINITY), null);
  assert.equal(normalizeAudioVolume(null), null);
});

test("muting music updates the live scene, stops its timer and persists preferences", () => {
  const scene = createBattleScene();
  assert.equal(applyAudioVolumePreference(scene, "musicVolume", 0), true);
  assert.equal(scene.musicVolume, 0);
  assert.equal(scene.musicEnabled, false);
  assert.equal(scene.stoppedMusic, 1);
  assert.equal(scene.saves, 1);
});

test("raising music volume while paused re-enables it without starting audio early", () => {
  const scene = createBattleScene();
  scene.musicVolume = 0;
  scene.musicEnabled = false;
  assert.equal(applyAudioVolumePreference(scene, "musicVolume", 55), true);
  assert.equal(scene.musicVolume, 55);
  assert.equal(scene.musicEnabled, true);
  assert.equal(scene.stoppedMusic, 0);
  assert.equal(scene.saves, 1);
});

test("effects and projectile preferences update their runtime flags and persist", () => {
  const scene = createBattleScene();
  assert.equal(applyAudioVolumePreference(scene, "effectsVolume", 0), true);
  assert.equal(scene.effectsVolume, 0);
  assert.equal(scene.effectsSoundEnabled, false);
  assert.equal(applyAudioVolumePreference(scene, "projectileVolume", 42), true);
  assert.equal(scene.projectileVolume, 42);
  assert.equal(scene.projectileSoundEnabled, true);
  assert.equal(scene.saves, 2);
});

test("unknown channels, invalid values and scenes without a persistence hook are rejected", () => {
  const scene = createBattleScene();
  assert.equal(applyAudioVolumePreference(scene, "voiceVolume", 50), false);
  assert.equal(applyAudioVolumePreference(scene, "musicVolume", "invalid"), false);
  assert.equal(applyAudioVolumePreference({ musicVolume: 70 }, "musicVolume", 20), false);
  assert.equal(scene.musicVolume, 70);
  assert.equal(scene.saves, 0);
});

test("the active battle volume takes precedence over stale persisted values", () => {
  const scene = createBattleScene();
  assert.equal(resolveAudioVolumePreference(scene, "effectsVolume", 25, 80), 80);

  scene.effectsVolume = 0;
  assert.equal(resolveAudioVolumePreference(scene, "effectsVolume", 80, 80), 0);
});

test("stored values and safe defaults are used only when the live channel is unavailable", () => {
  assert.equal(resolveAudioVolumePreference({}, "musicVolume", "35", 70), 35);
  assert.equal(resolveAudioVolumePreference({}, "musicVolume", null, 70), 70);
  assert.equal(resolveAudioVolumePreference({ musicVolume: Number.NaN }, "musicVolume", "invalid", 70), 70);
});

test("repeated volume changes use the last in-memory value when browser storage is blocked", () => {
  const scene = createBattleScene();
  scene.effectsVolume = 80;

  for (const expected of [75, 70, 65]) {
    const next = resolveAudioVolumePreference(scene, "effectsVolume", null, 80) - 5;
    assert.equal(applyAudioVolumePreference(scene, "effectsVolume", next), true);
    assert.equal(scene.effectsVolume, expected);
  }
  assert.equal(scene.saves, 3);
});

test("PauseScene reads the active BattleScene channel before using stored fallback", () => {
  const readVolume = pauseScene.slice(
    pauseScene.indexOf("  readVolume(key, initial) {"),
    pauseScene.indexOf("  drawSettingsMenu() {")
  );
  assert.match(readVolume, /this\.scene\.get\("BattleScene"\)/);
  assert.match(readVolume, /resolveAudioVolumePreference\(battle, key, stored, initial\)/);
});

test("PauseScene forwards live changes and BattleScene resumes the soundtrack after pause", () => {
  const changeVolume = pauseScene.slice(
    pauseScene.indexOf("  changeVolume("),
    pauseScene.indexOf("  addVolumeButton(")
  );
  assert.match(changeVolume, /this\.scene\.get\("BattleScene"\)/);
  assert.match(changeVolume, /applyAudioVolumePreference/);
  assert.match(changeVolume, /if \(!applied\) writeStorageValue/);

  assert.match(battleScene, /applyAudioVolumePreference\(key, rawValue, options\)\s*\{\s*return applyBattleAudioVolumePreference\(this, key, rawValue, options\);/);
  const resume = battleScene.slice(
    battleScene.indexOf("  resumeFromPause() {"),
    battleScene.indexOf("  bindInput() {")
  );
  assert.match(resume, /this\.resumeGameAudio\(\)/);
});


test("initial slider synchronization updates runtime and registry without persisting", () => {
  const scene = createBattleScene();

  assert.equal(applyAudioVolumePreference(scene, "effectsVolume", 42, { persist: false }), true);
  assert.equal(scene.effectsVolume, 42);
  assert.equal(scene.effectsSoundEnabled, true);
  assert.equal(scene.registry.values.effectsSoundEnabled, true);
  assert.equal(scene.saves, 0);
});

test("all in-battle audio sliders use the shared preference service", () => {
  const controls = battleScene.slice(
    battleScene.indexOf("  createAudioControls() {"),
    battleScene.indexOf("  createAudioVolumeSlider(")
  );
  for (const key of ["musicVolume", "effectsVolume", "projectileVolume"]) {
    assert.ok(
      controls.includes(`this.applyAudioVolumePreference("${key}", value, { persist })`),
      `expected ${key} slider to use the shared preference service`
    );
  }

  const slider = battleScene.slice(
    battleScene.indexOf("  createAudioVolumeSlider("),
    battleScene.indexOf("  openAudioMenu() {")
  );
  assert.match(slider, /const applied = onChange\(value, persist\)/);
  assert.match(slider, /if \(applied !== true\) this\.saveAudioPreferences\(\)/);
  assert.match(slider, /this\.resumeGameAudio\(\)/);
});


test("suspended Web Audio resume requests are deduplicated and invoked synchronously", () => {
  const resume = battleScene.slice(
    battleScene.indexOf("  resumeGameAudio() {"),
    battleScene.indexOf("  bindInput() {")
  );
  assert.match(resume, /if \(this\.audioResumePromise\) return this\.audioResumePromise/);
  assert.match(resume, /resumeResult = audioContext\.resume\(\)/);
  assert.match(resume, /this\.audioResumePromise = pendingResume/);
  assert.match(resume, /audioSceneShuttingDown/);
  assert.match(resume, /this\.audioResumePromise = null/);
});
