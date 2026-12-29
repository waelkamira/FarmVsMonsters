import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findNextConfiguredMonsterWave, resolveStageMonsterGroupSpawnStep } from "../game/rules/combatSimulation.mjs";
import { isWaveComplete } from "../game/rules/phaseOneRules.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (relativePath) => JSON.parse(readFileSync(path.join(root, relativePath), "utf8"));

test("the committed stage-one roster preserves authored Studio assets", () => {
  const stageConfig = readJson("game/data/stageEncounterConfig.json");
  const battleScene = readFileSync(path.join(root, "game/scenes/BattleScene.js"), "utf8");
  const stageRoute = readFileSync(path.join(root, "app/api/studio/stage-encounters/route.js"), "utf8");
  const stage = stageConfig.stages["1"];

  assert.equal(stage.monstersConfigured, true);
  assert.equal(stage.plantsConfigured, true);
  assert.equal(stage.published, false);
  assert.deepEqual(stage.monsters.map((entry) => entry.id), ["01", "01", "01", "01", "01"]);
  assert.deepEqual(stage.monsters.map((entry) => entry.count), [3, 5, 6, 7, 9]);
  assert.equal(stage.monsters.reduce((sum, entry) => sum + entry.count, 0), 30);
  assert.ok(stage.plants.some((entry) => entry.id === "fire-pepper"));
  assert.equal(findNextConfiguredMonsterWave(stage.monsters, 1, 5), 1);
  assert.match(stageRoute, /if\(driver==="local"\)[\s\S]*localPlaytest:true/);
  assert.match(battleScene, /this\.stageMonsterEntries = \(this\.stageEncounterConfig\?\.monsters \|\| \[\]\)\.filter/);
  assert.match(battleScene, /if \(!stageEntry\)/);
  assert.match(battleScene, /const studioMonster = this\.studioMonstersById\?\.\[stageEntry\.id\] \|\| null/);
  assert.match(battleScene, /const customMonsterTexture = studioMonster\.textureKey/);
  assert.doesNotMatch(battleScene, /const resolvedProfile = studioMonster \?/);
  assert.doesNotMatch(battleScene, /const profile = stageEntry \?/);
  assert.match(battleScene, /if \(!studioMonster \|\| !studioMonster\.textureKey \|\| !this\.textures\.exists\(studioMonster\.textureKey\)\)/);
  assert.doesNotMatch(battleScene, /monster01AnimationsReady|createMonster01Animations|selectStudioMonsterForSpawn/);
  assert.match(battleScene, /this\.spawnMonster\(this\.spawnedThisWave, stageEntry\)/);
});

test("repeated groups for the same monster stay independent and victory waits for every spawn and defeat", () => {
  const groups = [
    { id: "01", count: 2, firstSpawnDelayMs: 0, spawnIntervalMs: 1000, enabled: true },
    { id: "01", count: 2, firstSpawnDelayMs: 500, spawnIntervalMs: 500, enabled: true }
  ];

  const firstStep = resolveStageMonsterGroupSpawnStep({
    groups,
    progress: [{ spawned: 0 }, { spawned: 0 }],
    elapsedMs: 0,
    deltaMs: 500
  });
  assert.deepEqual(
    firstStep.dueSpawns.map(({ groupIndex, spawnOrdinal }) => [groupIndex, spawnOrdinal]),
    [[0, 0], [1, 0]]
  );
  assert.equal(firstStep.allScheduled, false);
  assert.equal(isWaveComplete(2, 4, 0), false);

  const secondStep = resolveStageMonsterGroupSpawnStep({
    groups,
    progress: firstStep.progress,
    elapsedMs: firstStep.elapsedMs,
    deltaMs: 500
  });
  assert.deepEqual(
    secondStep.dueSpawns.map(({ groupIndex, spawnOrdinal }) => [groupIndex, spawnOrdinal]),
    [[0, 1], [1, 1]]
  );
  assert.equal(secondStep.allScheduled, true);
  assert.equal(isWaveComplete(4, 4, 2), false);
  assert.equal(isWaveComplete(4, 4, 0), true);
});

test("disabled duplicate groups do not create an additional configured wave", () => {
  const groups = [
    { id: "01", wave: 1, count: 1, enabled: true },
    { id: "01", wave: 3, count: 4, enabled: false }
  ];
  assert.equal(findNextConfiguredMonsterWave(groups, 1, 5), 1);
  assert.equal(findNextConfiguredMonsterWave(groups, 2, 5), null);
});


test("monster rendering, animation, and spawning have no built-in Monster 01 fallback", () => {
  const battleScene = readFileSync(path.join(root, "game/scenes/BattleScene.js"), "utf8");
  const spawnStart = battleScene.indexOf("  spawnMonster(");
  const spawnEnd = battleScene.indexOf("  knockBackPlant(", spawnStart);
  const spawn = battleScene.slice(spawnStart, spawnEnd);
  const animationStart = battleScene.indexOf("  playMonster01Animation(");
  const animationEnd = battleScene.indexOf("  createMonsterArrivalEffect(", animationStart);
  const animation = battleScene.slice(animationStart, animationEnd);
  assert.match(spawn, /if \(!stageEntry\)/);
  assert.match(spawn, /this\.studioMonstersById\?\.\[stageEntry\.id\]/);
  assert.match(spawn, /const customMonsterTexture = studioMonster\.textureKey/);
  assert.doesNotMatch(spawn, /this\.add\.graphics\(|monster01AnimationsReady|createMonster01Animations|braceCue|hitFlashGraphic|if \(false/);
  assert.doesNotMatch(battleScene, /hitFlashGraphic/);
  assert.doesNotMatch(animation, /monster01AnimationsReady|this\.anims\.exists\(key\)/);
  assert.match(animation, /studio-monster-/);
});
