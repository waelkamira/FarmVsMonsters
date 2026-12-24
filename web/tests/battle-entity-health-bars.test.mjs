import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("plants and monsters do not render persistent floating health bars", () => {
  assert.doesNotMatch(scene, /attachEntityHealthBar|refreshEntityHealthBar|healthBar/);
  assert.doesNotMatch(scene, /this\.add\.container\(0, offsetY\)/);
});

test("plant and monster health remain part of combat data and damage resolution", () => {
  assert.match(scene, /maxHp: Math\.max\(1, Number\(config\.hp\)/);
  assert.match(scene, /plant\.hp = applyHitPointsDamage\(plant\.hp, damage\)\.hp/);
  assert.match(scene, /impactedTarget\.hp = applyHitPointsDamage\(impactedTarget\.hp, shot\.damage\)\.hp/);
  assert.match(scene, /monster\.hp = applyHitPointsDamage\(monster\.hp, amount\)\.hp/);
  assert.match(scene, /if \(monster\.hp > 0 \|\| !monster\.alive\) return/);
});

test("monster combat continues to use the unified combat clock without a health-bar warning", () => {
  assert.match(scene, /this\.updateUnifiedCombatMonster\(monster, delta, statusModifiers\)/);
  assert.match(scene, /state\?\.phase === "attacking"/);
});
