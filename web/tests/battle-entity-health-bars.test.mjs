import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("regular planted entities receive a live health bar after their view is created", () => {
  const start = scene.indexOf("  plantSelected(col, row, type, returnPosition = null) {");
  const end = scene.indexOf("\n  create", start + 1);
  assert.ok(start >= 0 && end > start, "plantSelected implementation exists");
  const method = scene.slice(start, end);
  assert.match(method, /view: this\.drawCatalogPlant\(type, x, y, row\)/);
  assert.match(method, /this\.attachEntityHealthBar\(plant, "plant"\)/);
  assert.match(method, /this\.plants\.push\(plant\)/);
});

test("monster health bars and attack warnings use the unified combat clock and state", () => {
  assert.match(scene, /this\.attachEntityHealthBar\(monsterRecord, "monster"\)/);
  assert.match(scene, /Number\(state\?\.timeMs\) \|\| 0/);
  assert.match(scene, /state\?\.phase === "attacking"/);
  assert.match(scene, /warning\.setVisible\(incoming\)/);
});

test("health bars reflect current HP and are refreshed during HUD updates", () => {
  assert.match(scene, /const ratio = PhaserMath\.Clamp\(\(Number\(entity\.hp\) \|\| 0\) \/ maxHp, 0, 1\)/);
  assert.match(scene, /for \(const entity of \[\.\.\.\(this\.plants \|\| \[\]\), \.\.\.\(this\.monsters \|\| \[\]\)\]\) this\.refreshEntityHealthBar\(entity\)/);
});
