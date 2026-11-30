import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyAudioVolumePreference,
  normalizeAudioVolume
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

test("PauseScene forwards live changes and BattleScene resumes the soundtrack after pause", () => {
  const changeVolume = pauseScene.slice(
    pauseScene.indexOf("  changeVolume("),
    pauseScene.indexOf("  addVolumeButton(")
  );
  assert.match(changeVolume, /this\.scene\.get\("BattleScene"\)/);
  assert.match(changeVolume, /applyAudioVolumePreference/);
  assert.match(changeVolume, /if \(!applied\) writeStorageValue/);

  assert.match(battleScene, /applyAudioVolumePreference\(key, rawValue\)\s*\{\s*return applyBattleAudioVolumePreference\(this, key, rawValue\);/);
  const resume = battleScene.slice(
    battleScene.indexOf("  resumeFromPause() {"),
    battleScene.indexOf("  bindInput() {")
  );
  assert.match(resume, /this\.resumeGameAudio\(\)/);
});
