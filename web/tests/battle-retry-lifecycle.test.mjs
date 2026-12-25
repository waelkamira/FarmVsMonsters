import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { BATTLE_RETRY_EVENT, requestBattleRetry } from "../game/battleRetry.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const battleScene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const pauseScene = readFileSync(resolve(here, "../game/scenes/PauseScene.js"), "utf8");
const gameHost = readFileSync(resolve(here, "../game/PhaserGame.jsx"), "utf8");

const withWindow = async (windowValue, callback) => {
  const previousWindow = globalThis.window;
  globalThis.window = windowValue;
  try {
    await callback();
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
};

test("a hosted retry requests a fresh Phaser instance and does not use the scene fallback", async () => {
  const target = new EventTarget();
  target.addEventListener(BATTLE_RETRY_EVENT, (event) => event.preventDefault());
  let fallbackCalls = 0;

  await withWindow(target, () => {
    assert.equal(requestBattleRetry(() => { fallbackCalls += 1; }), true);
  });

  assert.equal(fallbackCalls, 0);
});

test("an unhandled browser retry reloads the document instead of reusing the old Phaser scene", async () => {
  let reloadCalls = 0;
  let fallbackCalls = 0;
  const target = new EventTarget();
  target.location = { reload: () => { reloadCalls += 1; } };

  await withWindow(target, () => {
    assert.equal(requestBattleRetry(() => { fallbackCalls += 1; }), false);
  });

  assert.equal(reloadCalls, 1);
  assert.equal(fallbackCalls, 0);
});

test("non-browser previews retain a safe scene-manager fallback", async () => {
  let fallbackCalls = 0;

  await withWindow(undefined, () => {
    assert.equal(requestBattleRetry(() => { fallbackCalls += 1; }), false);
  });

  assert.equal(fallbackCalls, 1);
});

test("victory and defeat result buttons both route through the full battle retry lifecycle", () => {
  assert.match(battleScene, /"PLAY AGAIN"[\\s\\S]*?this\\.restartBattleRun\\(\\)/);
  assert.match(battleScene, /"RETRY"[\\s\\S]*?this\\.restartBattleRun\\(\\)/);
  assert.match(battleScene, /restartBattleRun\\(\\) \\{/);
  assert.match(pauseScene, /restartBattle\\(\\) \\{/);
  assert.match(pauseScene, /requestBattleRetry\\(/);
});

test("the React host tears down and recreates Phaser when a battle retry is requested", () => {
  assert.match(gameHost, /import \\{ BATTLE_RETRY_EVENT \\} from "\\.\\/battleRetry\\.mjs"/);
  assert.match(gameHost, /event\\.preventDefault\\(\\)/);
  assert.match(gameHost, /setAttempt\\(\\(value\\) => value \\+ 1\\)/);
  assert.match(gameHost, /window\\.addEventListener\\(BATTLE_RETRY_EVENT, handleBattleRetry\\)/);
  assert.match(gameHost, /window\\.removeEventListener\\(BATTLE_RETRY_EVENT, handleBattleRetry\\)/);
});
