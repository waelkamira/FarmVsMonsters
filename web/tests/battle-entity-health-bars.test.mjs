import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("regular planted entities are created without persistent floating health UI", () => {
  const start = scene.indexOf("  plantSelected(col, row, type, returnPosition = null) {");
  const end = scene.indexOf("\n  create", start + 1);
  assert.ok(start >= 0 && end > start, "plantSelected implementation exists");
  const method = scene.slice(start, end);
  assert.match(method, /view: this\.drawCatalogPlant\(type, x, y, row\)/);
  assert.doesNotMatch(method, /attachEntityHealthBar|healthBar/);
  assert.match(method, /this\.plants\.push\(plant\)/);
});

test("spawned monsters retain unified combat state without health bars or warning markers", () => {
  assert.doesNotMatch(scene, /attachEntityHealthBar|refreshEntityHealthBar|healthBar/);
  assert.match(scene, /this\.updateUnifiedCombatMonster\(monster, delta, statusModifiers\)/);
  assert.match(scene, /advanceUnifiedCombat\(/);
});

test("health remains gameplay data and is not rendered as a floating bar", () => {
  assert.match(scene, /maxHp: Math\.max\(1, Number\(config\.hp\)/);
  assert.match(scene, /plant\.hp = applyHitPointsDamage\(plant\.hp, damage\)\.hp/);
  assert.match(scene, /impactedTarget\.hp = applyHitPointsDamage\(impactedTarget\.hp, shot\.damage\)\.hp/);
  assert.match(scene, /monster\.hp = applyHitPointsDamage\(monster\.hp, amount\)\.hp/);
});
