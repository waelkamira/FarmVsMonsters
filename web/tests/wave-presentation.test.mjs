import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");

test("battle HUD tracks defeated monsters rather than only spawned monsters", () => {
  assert.match(scene, /const defeated = Math\.min\(this\.waveDefeatedMonsters \|\| 0, this\.waveSize\)/);
  assert.match(scene, /formatBattleWaveProgress\(this\.wave, defeated, this\.waveSize/);
});

test("wave announcements cover the opening wave and every wave transition", () => {
  assert.match(scene, /this\.showWaveAnnouncement\(1\)/);
  assert.match(scene, /this\.showWaveAnnouncement\(this\.wave\)/);
  assert.match(scene, /showWaveAnnouncement\(wave\)/);
});

test("late Stage 1 waves receive distinct danger warnings", () => {
  assert.match(scene, /const majorWave = wave >= 4/);
  assert.match(scene, /FAST SCOUT JOINS/);
  assert.match(scene, /ARMOURED BRUTE INCOMING/);
  assert.match(scene, /تحذير: وحش سريع/);
  assert.match(scene, /تحذير: المدرع الثقيل/);
});

test("wave announcement uses one reusable Phaser container with a bounded tween", () => {
  assert.match(scene, /this\.waveBanner = this\.add\.container\(560, 150\)/);
  assert.match(scene, /this\.tweens\.killTweensOf\(this\.waveBanner\)/);
  assert.match(scene, /duration: 260/);
  assert.match(scene, /hold: 1450/);
});

test("monster arrivals use lightweight tier-colored Phaser effects", () => {
  assert.match(scene, /createMonsterArrivalEffect\(spawn, laneGap, archetype\)/);
  assert.match(scene, /const accent = false/);
  assert.match(scene, /A few inexpensive dust puffs/);
  assert.match(scene, /onComplete: \(\) => cue\.destroy\(\)/);
});

test("arrival animation does not alter monster logical spawn coordinates", () => {
  assert.match(scene, /const view = this\.add\.container\(spawn\.x, spawn\.y\)/);
  assert.match(scene, /const finalScaleX = profile\.widthScale/);
  assert.match(scene, /scaleX: finalScaleX/);
  assert.match(scene, /monsterRecord = \{/);
  assert.match(scene, /row, x: spawn\.x, y: spawn\.y, localX: SPAWN_LOCAL_X/);
});


test("the progressive bar is a code-drawn overlay with an optional stage-specific frame image", () => {
  assert.match(scene, /resolveWaveProgress/);
  assert.match(scene, /waveProgressGraphics = this\.add\.graphics\(\)/);
  assert.match(scene, /wave-progress-frame\|إطار شريط الموجات/);
  assert.match(scene, /scene\.waveProgressFrameBounds = waveFrameElement/);
  assert.match(scene, /scene\.refreshWaveProgressBar\?\.\(\)/);
});

test("the bar uses defeated-monster progress across configured waves and draws a movable marker", () => {
  assert.match(scene, /defeated: this\.waveDefeatedMonsters/);
  assert.match(scene, /const progress = progressState\.progress/);
  assert.match(scene, /const markerX = PhaserMath\.Clamp\(trackX \+ trackWidth \* progress/);
  assert.match(scene, /graphics\.fillTriangle\(markerX/);
});
