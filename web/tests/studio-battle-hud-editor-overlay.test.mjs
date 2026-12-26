import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/studio/battle-hud/battle-hud-editor.css", import.meta.url), "utf8");

test("Battle HUD editor hit targets never paint over the live Phaser scene", () => {
  assert.match(css, /\.bh-editor-hit-layer\{[^}]*pointer-events:none/);
  assert.match(css, /\.bh-editor-hit-layer \.bh-object\{[^}]*pointer-events:auto/);
  assert.match(css, /\.bh-editor-hit-layer \.bh-object\{[^}]*background:transparent!important/);
  assert.match(css, /\.bh-editor-hit-layer \.bh-object\.selected\{[^}]*background:rgba\(/);
  assert.match(css, /\.bh-editor-hit-layer \.bh-object\.bh-plant-cards-container\{[^}]*background:rgba\(/);
});

test("the Phaser preview fills the canvas without introducing a second opaque surface", () => {
  assert.match(css, /\.bh-live-battle\{[^}]*position:absolute/);
  assert.match(css, /\.bh-live-battle\{[^}]*background:transparent/);
  assert.match(css, /\.bh-canvas\{[^}]*isolation:isolate/);
});
