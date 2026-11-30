import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { claimPauseSceneTransition, resolvePauseSceneMenuMode } from "../game/services/pauseSceneLifecycle.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pauseScene = readFileSync(resolve(here, "../game/scenes/PauseScene.js"), "utf8");
const battleScene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");

test("a pause scene can claim only one queued resume or restart transition", () => {
  const scene = {};
  assert.equal(claimPauseSceneTransition(scene), true);
  assert.equal(claimPauseSceneTransition(scene), false);
  assert.equal(scene.pauseTransitioning, true);
});

test("transition locks are isolated per scene instance and reset for a new launch", () => {
  const firstScene = { pauseTransitioning: true };
  const secondScene = {};
  assert.equal(claimPauseSceneTransition(firstScene), false);
  assert.equal(claimPauseSceneTransition(secondScene), true);
  firstScene.pauseTransitioning = false;
  assert.equal(claimPauseSceneTransition(firstScene), true);
});

test("missing scene references cannot claim a transition", () => {
  assert.equal(claimPauseSceneTransition(null), false);
  assert.equal(claimPauseSceneTransition(undefined), false);
});

test("resume and restart claim the transition before queuing Phaser scene operations", () => {
  const resume = pauseScene.slice(pauseScene.indexOf("  resumeBattle() {"), pauseScene.indexOf("  restartBattle() {"));
  const restart = pauseScene.slice(pauseScene.indexOf("  restartBattle() {"));
  assert.ok(resume.indexOf("claimPauseSceneTransition(this)") >= 0);
  assert.ok(resume.indexOf("claimPauseSceneTransition(this)") < resume.indexOf("this.scene.stop()"));
  assert.ok(restart.indexOf("claimPauseSceneTransition(this)") >= 0);
  assert.ok(restart.indexOf("claimPauseSceneTransition(this)") < restart.indexOf("battle.scene.stop()"));
  assert.match(pauseScene, /this\.pauseTransitioning = false;/);
});


test("pause scene startup defaults safely and accepts only the settings mode", () => {
  assert.equal(resolvePauseSceneMenuMode(undefined), "pause");
  assert.equal(resolvePauseSceneMenuMode(null), "pause");
  assert.equal(resolvePauseSceneMenuMode({}), "pause");
  assert.equal(resolvePauseSceneMenuMode({ menuMode: "settings" }), "settings");
  assert.equal(resolvePauseSceneMenuMode({ menuMode: "unknown" }), "pause");
});

test("PauseScene resolves launch data before drawing its initial menu", () => {
  const create = pauseScene.slice(pauseScene.indexOf("  create(data = {}) {"), pauseScene.indexOf("  locale() {"));
  assert.ok(create.indexOf("resolvePauseSceneMenuMode(data)") >= 0);
  const modeIndex = create.indexOf("this.menuMode = resolvePauseSceneMenuMode(data)");
  const drawIndex = create.lastIndexOf("this.drawCurrentMenu()");
  assert.ok(modeIndex >= 0 && drawIndex > modeIndex);
});

test("BattleScene passes settings as launch data without mutating an uncreated overlay", () => {
  const openSettings = battleScene.slice(
    battleScene.indexOf("  openSettingsMenu() {"),
    battleScene.indexOf("  pauseGame() {")
  );
  assert.match(openSettings, /this\.scene\.launch\("PauseScene", \{ menuMode: "settings" \}\)/);
  assert.ok(openSettings.indexOf('this.scene.launch("PauseScene", { menuMode: "settings" })') < openSettings.indexOf("this.scene.pause()"));
  assert.doesNotMatch(openSettings, /pauseScene\.menuMode|pauseScene\.drawCurrentMenu/);
});

test("normal pause flow launches the overlay without a mode override", () => {
  const pause = battleScene.slice(
    battleScene.indexOf("  pauseGame() {"),
    battleScene.indexOf("  pauseGameAudio() {")
  );
  assert.ok(pause.includes('this.scene.launch("PauseScene");'));
  assert.doesNotMatch(pause, /menuMode/);
});
