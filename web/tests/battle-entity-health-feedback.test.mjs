import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("planted plants retain their authored maximum health without visible health bars", () => {
  assert.match(scene, /maxHp: Math\.max\(1, Number\(config\.hp\)/);
  assert.doesNotMatch(scene, /attachEntityHealthBar|refreshEntityHealthBar|healthBar/);
});

test("spawned monsters retain health data without a pre-attack warning indicator", () => {
  assert.match(scene, /hp: Math\.max\(1, Math\.round\(resolvedProfile\.hp \* \(Number\(stageEntry\.hpMultiplier\) \|\| 1\)\)\)/);
  assert.match(scene, /maxHp: Math\.max\(1, Math\.round\(resolvedProfile\.maxHp \* \(Number\(stageEntry\.hpMultiplier\) \|\| 1\)\)\)/);
  assert.doesNotMatch(scene, /warning\.setVisible\(incoming\)/);
});

test("damage still updates HP and resolves defeated entities", () => {
  assert.match(scene, /plant\.hp = applyHitPointsDamage\(plant\.hp, damage\)\.hp/);
  assert.match(scene, /impactedTarget\.hp = applyHitPointsDamage\(impactedTarget\.hp, shot\.damage\)\.hp/);
  assert.match(scene, /monster\.hp = applyHitPointsDamage\(monster\.hp, amount\)\.hp/);
  assert.match(scene, /damageMonsterIfNeeded\(monster\)/);
  assert.match(scene, /destroyPlant\(plant\)/);
});

test("normal planting and damage paths remain active without health-bar refresh calls", () => {
  const plantPlacement = scene.indexOf("this.plants.push(plant)", scene.indexOf("plantSelected(col, row"));
  assert.ok(plantPlacement >= 0, "regular planted plants are still added to the battle");
  assert.match(scene, /plant\.hp = applyHitPointsDamage\(plant\.hp, damage\)\.hp/);
  assert.match(scene, /impactedTarget\.hp = applyHitPointsDamage\(impactedTarget\.hp, shot\.damage\)\.hp/);
  assert.match(scene, /monster\.hp = applyHitPointsDamage\(monster\.hp, amount\)\.hp/);
  assert.doesNotMatch(scene, /refreshEntityHealthBar/);
});

test("monster unified combat continues as the combat loop advances", () => {
  assert.match(scene, /this\.updateUnifiedCombatMonster\(monster, delta, statusModifiers\)/);
  assert.match(scene, /advanceUnifiedCombat\(/);
});
