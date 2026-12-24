import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("plant and monster damage feedback remains independent of health-bar UI", () => {
  assert.doesNotMatch(scene, /attachEntityHealthBar|refreshEntityHealthBar|healthBar/);
  assert.match(scene, /this\.flashEatenPlant\(plant\)/);
  assert.match(scene, /this\.flashMonsterOnHit\(monster, plantType\)/);
  assert.match(scene, /this\.playEffects\(this\.effectIdsForMonster\(monster\), "damaged"/);
});

test("damage still updates HP and removes defeated entities", () => {
  assert.match(scene, /plant\.hp = applyHitPointsDamage\(plant\.hp, damage\)\.hp/);
  assert.match(scene, /impactedTarget\.hp = applyHitPointsDamage\(impactedTarget\.hp, shot\.damage\)\.hp/);
  assert.match(scene, /monster\.hp = applyHitPointsDamage\(monster\.hp, amount\)\.hp/);
  assert.match(scene, /damageMonsterIfNeeded\(monster\)/);
  assert.match(scene, /destroyPlant\(plant\)/);
});
