import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/studio/fx-kit/page.js", import.meta.url), "utf8");
const studio = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
const editor = readFileSync(new URL("../public/fx-kit/fx_studio.html", import.meta.url), "utf8");

test("Studio exposes the original FX editor as a dedicated workspace", () => {
  assert.match(studio, /\\/studio\\/fx-kit/);
  assert.match(page, /\\/fx-kit\\/fx_studio\\.html/);
  assert.match(page, /title="FX Studio الأصلي/);
});

test("the embedded FX editor retains its authoring and preview controls", () => {
  for (const id of ["unitSel", "bAtk", "bHit", "bDie", "bFlip", "bWalk", "vel", "scl", "bReset", "bKind", "bImp", "bExp", "files"]) {
    assert.match(editor, new RegExp('id="' + id + '""));
  }
  for (const feature of ["dust", "smoke", "projectile", "muzzle", "localStorage", "fx_profiles.json"]) {
    assert.ok(editor.toLowerCase().includes(feature.toLowerCase()), "missing FX Studio feature: " + feature);
  }
});

test("the isolated editor uses the game Phaser 3.90 line, not a second Phaser 4 runtime", () => {
  assert.match(editor, /phaser@3\\.90\\.0/);
  assert.doesNotMatch(editor, /phaser@4\\.2\\.1/);
});