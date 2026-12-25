import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("battle background stays hidden until the persisted HUD background is resolved", () => {
  const create = battle.slice(battle.indexOf("  createFarmBackground()"), battle.indexOf("\n  // Piecewise-bilinear mapping", battle.indexOf("  createFarmBackground()")));
  assert.match(create, /setDepth\(-5\)\.setVisible\(false\)/);
  assert.doesNotMatch(create, /studio-battle-hud-background-/);
});

test("only the resolved background or explicit fallback is made visible", () => {
  assert.match(battle, /setTexture\(backgroundKey\)[\s\S]{0,180}setVisible\(true\)/);
  assert.match(battle, /if \(scene\.farmBackground\?\.active && !scene\.farmBackground\.visible\)/);
  assert.match(battle, /fallbackFieldGraphics\?\.setVisible\(false\)/);
  assert.match(battle, /fallbackFieldLabels\?\.forEach\(label => label\.setVisible\(false\)\)/);
});

test("temporary vector battlefield art is hidden until image fallback is required", () => {
  assert.match(battle, /add\.graphics\(\)\.setDepth\(-10\)\.setVisible\(false\)/);
  assert.match(battle, /this\.fallbackFieldLabels = \[/);
  assert.match(battle, /setVisible\(true\)/);
});
