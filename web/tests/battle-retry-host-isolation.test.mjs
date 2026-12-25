import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const host = readFileSync(resolve(here, "../game/PhaserGame.jsx"), "utf8");
const styles = readFileSync(resolve(here, "../app/globals.css"), "utf8");

test("Phaser instances are mounted only inside the dedicated React mount point", () => {
  assert.match(host, /const mountRef = useRef\(null\)/);
  assert.match(host, /const mount = mountRef\.current/);
  assert.match(host, /mount\.replaceChildren\(\)/);
  assert.match(host, /mount\.appendChild\(instanceHost\)/);
  assert.match(host, /instanceHost\.parentElement !== mountRef\.current/);
  assert.doesNotMatch(host, /hostRef\.current\?\.appendChild\(instanceHost\)/);
  assert.match(host, /<div className="phaser-mount" ref=\{mountRef\}/);
  assert.match(host, /parent: instanceHost/);
});

test("retry and unmount destroy and detach the previous Phaser host", () => {
  assert.match(host, /const destroyInstance = \(\) => \{[\s\S]*?game\.destroy\(true\)[\s\S]*?instanceHost\.remove\(\)/);
  assert.match(host, /window\.addEventListener\(BATTLE_RETRY_EVENT, handleBattleRetry\)/);
  assert.match(host, /setAttempt\(\(value\) => value \+ 1\)/);
  assert.match(host, /destroyInstance\(\);\s*\};\s*\}, \[attempt\]\)/);
});

test("the mount and each attempt occupy one shared battlefield rectangle", () => {
  assert.match(styles, /\.phaser-mount\s*\{[^}]*position:absolute;[^}]*inset:0;[^}]*width:100%;[^}]*height:100%/s);
  assert.match(styles, /\.phaser-instance\s*\{[^}]*position:absolute;[^}]*inset:0;[^}]*width:100%;[^}]*height:100%/s);
  assert.match(styles, /\.game-shell-battle-only \.phaser-instance canvas\s*\{[^}]*width:100%!important;[^}]*height:100%!important/s);
});
