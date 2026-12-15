import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { enumerateRecordFiles } from "../game/studio/assetRecordFiles.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("battle runtime loads, registers, and plays Studio movement-state sheets", () => {
  const battle = read("../game/scenes/BattleScene.js");
  assert.match(battle, /Array\.isArray\(entry\.animationStates\)/);
  assert.match(battle, /Array\.isArray\(asset\.animationStates\)/);
  assert.match(battle, /playStudioAnimationState\(plant\.view, studioPlant, "plant", "idle"\)/);
  assert.match(battle, /playStudioAnimationState\(plant\.view, plant\.studioPlant, "plant", "attack", \{ restart: !plant\.studioAttacking \}\)/);
  assert.match(battle, /playStudioAnimationState\(plant\.view, plant\.studioPlant, "plant", "attack", \{ restart: !plant\.studioThrowing \}\)/);
  assert.match(battle, /playStudioAnimationState\(monster\.view, asset, "monster", movementState\)/);
  assert.match(battle, /playStudioAnimationState\(monster\.view, monster\.studioMonster, "monster", "hit", \{ restart: true \}\)/);
  assert.match(battle, /shouldPlayCharacterAnimation\(/);
  assert.match(battle, /playStudioAnimationState\(monster\.view, monster\.studioMonster, "monster", "death"\)/);
  assert.match(battle, /hasOneShotStudioDeath/);
  assert.match(battle, /deathSprite\.once\("animationcomplete", finishDeath\)/);
  assert.match(battle, /delayedCall\(Math\.max\(2200, atlasDeathDurationMs \+ 500\), finishDeath\)/);
});

test("movement state sprite files participate in asset cleanup and deployment", () => {
  const sync = read("../scripts/sync-studio-source-assets.mjs");
  const files = enumerateRecordFiles({
    animationStates: [{ id: "walk", path: "/assets/monsters/states/walk.png" }],
    versions: [{ animationStates: [{ id: "run", path: "/assets/monsters/states/run.png" }] }]
  });
  assert.ok(files.some((file) => file.path === "/assets/monsters/states/walk.png" && file.role === "animation:walk"));
  assert.ok(files.some((file) => file.path === "/assets/monsters/states/run.png" && file.role === "version-1:animation:run"));
  assert.match(sync, /asset\.animationStates/);
});
