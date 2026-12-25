import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const host = readFileSync(resolve(here, "../game/PhaserGame.jsx"), "utf8");
const styles = readFileSync(resolve(here, "../app/globals.css"), "utf8");

test("each battle attempt mounts Phaser in a unique isolated host", () => {
  assert.match(host, /const instanceHost = document\.createElement\("div"\)/);
  assert.match(host, /instanceHost\.className = "phaser-instance"/);
  assert.match(host, /hostRef\.current\?\.appendChild\(instanceHost\)/);
  assert.match(host, /parent: instanceHost/);
  assert.doesNotMatch(host, /parent: hostRef\.current/);
});

test("retry and unmount destroy and detach only the previous Phaser host", () => {
  assert.match(host, /const destroyInstance = \(\) => \{[\s\S]*?game\.destroy\(true\)[\s\S]*?instanceHost\.remove\(\)/);
  assert.match(host, /window\.addEventListener\(BATTLE_RETRY_EVENT, handleBattleRetry\)/);
  assert.match(host, /setAttempt\(\(value\) => value \+ 1\)/);
  assert.match(host, /destroyInstance\(\);\s*\};\s*\}, \[attempt\]\)/);
});

test("isolated Phaser mount fills the battlefield without allowing overflow", () => {
  assert.match(styles, /\.phaser-instance\s*\{[^}]*width:100%;[^}]*height:100%;[^}]*overflow:hidden/s);
  assert.match(styles, /\.phaser-instance canvas\s*\{[^}]*max-width:100%;[^}]*max-height:100%/s);
});
