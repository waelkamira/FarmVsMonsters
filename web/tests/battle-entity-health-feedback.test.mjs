import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("planted plants retain their authored maximum health for visible health bars", () => {
  assert.match(scene, /maxHp: Math\.max\(1, Number\(config\.hp\)/);
  assert.match(scene, /this\.attachEntityHealthBar\(plant, "plant"\)/);
});

test("spawned monsters receive a health bar and a pre-attack warning indicator", () => {
  assert.match(scene, /this\.attachEntityHealthBar\(monsterRecord, "monster"\)/);
  assert.match(scene, /entity\.unifiedCombatState/);
  assert.match(scene, /remaining <= 900/);
  assert.match(scene, /state\?\.phase === "attacking"/);
  assert.match(scene, /warning\.setVisible\(incoming\)/);
});

test("health bars reflect live HP and are refreshed during the battle HUD update", () => {
  assert.match(scene, /const ratio = PhaserMath\.Clamp\(\(Number\(entity\.hp\) \|\| 0\) \/ maxHp, 0, 1\)/);
  assert.match(scene, /refreshEntityHealthBar\(entity\)/);
  assert.match(scene, /for \(const entity of \[\.\.\.\(this\.plants \|\| \[\]\), \.\.\.\(this\.monsters \|\| \[\]\)\]\)/);
});
