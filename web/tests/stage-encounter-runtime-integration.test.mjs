import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findNextConfiguredMonsterWave, resolveStageMonsterGroupSpawnStep } from "../game/rules/combatSimulation.mjs";
import { isWaveComplete } from "../game/rules/phaseOneRules.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (relativePath) => JSON.parse(readFileSync(path.join(root, relativePath), "utf8"));

test("the committed stage-one roster resolves to the published Monster 01 runtime asset", () => {
  const stageConfig = readJson("game/data/stageEncounterConfig.json");
  const monsterCatalog = readJson("public/assets/studio-monster-catalog.json");
  const battleScene = readFileSync(path.join(root, "game/scenes/BattleScene.js"), "utf8");
  const stageRoute = readFileSync(path.join(root, "app/api/studio/stage-encounters/route.js"), "utf8");
  const stage = stageConfig.stages["1"];
  const roster = stage.monsters.filter((entry) => entry.enabled !== false);
  const catalogMonster = monsterCatalog.monsters.find((entry) => entry.id === roster[0]?.id);

  assert.equal(stage.monstersConfigured, true);
  assert.equal(stage.published, false);
  assert.equal(roster.length, 1);
  assert.deepEqual(
    { id: roster[0].id, wave: roster[0].wave, count: roster[0].count },
    { id: "01", wave: 1, count: 1 }
  );
  assert.equal(findNextConfiguredMonsterWave(roster, 1, 5), 1);
  assert.ok(catalogMonster, "the configured monster must exist in the published runtime catalog");
  assert.equal(catalogMonster.path, "/assets/characters/monsters/01/01.png");
  assert.equal(catalogMonster.spriteSheet, true);
  assert.equal(catalogMonster.frameCount, 12);
  assert.equal(catalogMonster.monsterProfile.baseArchetype, "monster-01");
  assert.match(stageRoute, /if\(driver==="local"\)[\s\S]*localPlaytest:true/);
  assert.match(battleScene, /this\.stageMonsterEntries = \(this\.stageEncounterConfig\?\.monsters \|\| \[\]\)\.filter/);
  assert.match(battleScene, /const studioMonster = stageEntry \? \(this\.studioMonstersById\?\.\[stageEntry\.id\] \|\| null\)/);
  assert.match(battleScene, /const customMonsterTexture = studioMonster\?\.textureKey/);
  assert.match(battleScene, /this\.spawnMonster\(this\.spawnedThisWave, stageEntry\)/);

  const scheduled = resolveStageMonsterGroupSpawnStep({
    groups: roster,
    progress: [{ spawned: 0 }],
    elapsedMs: 0,
    deltaMs: 0
  });
  assert.deepEqual(
    scheduled.dueSpawns.map(({ groupIndex, spawnOrdinal }) => [groupIndex, spawnOrdinal]),
    [[0, 0]]
  );
  assert.equal(scheduled.allScheduled, true);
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
