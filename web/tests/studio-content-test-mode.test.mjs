import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("GamePage authorizes generic Studio test sessions for plants and monsters", async () => {
  const page = await read("../app/game/page.js");
  assert.match(page, /studioTestParams\.get\("studioTestId"\)\s*\|\|\s*studioTestParams\.get\("monsterId"\)/);
  assert.match(page, /\["plant", "monster"\]\.includes\(studioTestType\)/);
  assert.match(page, /isStudioTestArena && authorizedStudioPlaytest/);
  assert.match(page, /fetch\("\/api\/studio\/session"/);
});

test("generic Studio test panel sends only the five supported state commands and records postMessage events", async () => {
  const panel = await read("../app/fx-studio/StudioContentTestPanel.jsx");
  for (const command of ["idle", "attack", "hit", "death", "spawn"]) assert.ok(panel.includes(`["${command}"`));
  assert.match(panel, /studioTestId: asset\.id/);
  assert.match(panel, /studioTestType: asset\.type/);
  assert.match(panel, /type: "farm-studio-test-command"/);
  assert.match(panel, /type === "farm-studio-test-event"/);
  assert.match(panel, /event\.origin !== window\.location\.origin/);
  assert.match(panel, /event\.source !== iframeRef\.current\?\.contentWindow/);
  assert.match(panel, /slice\(-40\)/);
  assert.doesNotMatch(panel, /fetch\(/);
  const authoring = await read("../app/fx-studio/TypeSpecificAuthoring.jsx");
  assert.match(authoring, /<StudioContentTestPanel key=/);
});

test("BattleScene validates generic test identity, source, origin, asset and session before commands", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  assert.match(battle, /studioTestParams/);
  assert.match(battle, /this\.studioTestType = this\.studioTestId \? requestedStudioTestType : ""/);
  assert.match(battle, /this\.studioMonsterTestId = this\.studioTestType === "monster" \? this\.studioTestId : ""/);
  assert.match(battle, /event\.data\?\.type !== "farm-studio-test-command"/);
  assert.match(battle, /event\.data\?\.assetId !== this\.studioTestId/);
  assert.match(battle, /event\.data\?\.sessionId !== this\.studioTestSessionId/);
  assert.match(battle, /type: "farm-studio-test-event"/);
  assert.match(battle, /type: "farm-studio-test-entity-ready"/);
});

test("plant test mode isolates one test-only plant and does not spawn stage monsters", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  assert.match(battle, /requestedPlant\.testOnly && this\.textures\.exists\(requestedPlant\.textureKey\)/);
  assert.match(battle, /this\.stagePlantEntries = \[\{ id: runtimeType, wave: 1, count: 1, enabled: true, unlocked: true \}\]/);
  assert.match(battle, /this\.stageMonsterEntries = \[\]/);
  assert.match(battle, /this\.studioTestPlant = testPlant/);
  assert.match(battle, /this\.drawCatalogPlant\(type, point\.x, point\.y, row\)/);
});

test("generic commands play plant and monster state clips without writing lifecycle results", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  assert.match(battle, /this\.playStudioPlantTestAnimation\(plant, state\)/);
  assert.match(battle, /this\.playStudioAnimationState\(monster\.view, monster\.studioMonster, "monster", state, \{ restart: true \}\)/);
  assert.match(battle, /this\.playMonster01Animation\(monster, key, true\)/);
  assert.match(battle, /this\.postStudioTestEvent\("clip-started"/);
  assert.doesNotMatch(battle, /farm-studio-test-command[^\n]*operation:\s*["']record-test/);
});

test("legacy monster lifecycle and Cutout review sessions use the generic test identifier", async () => {
  const [arena, review] = await Promise.all([
    read("../app/studio/single-image/MonsterTestArena.jsx"),
    read("../app/fx-studio/CutoutAnimationReview.jsx")
  ]);
  assert.match(arena, /studioTestId=/);
  assert.match(arena, /studioTestType=monster/);
  assert.match(review, /studioTestId: asset\.id/);
  assert.match(review, /studioTestType: "monster"/);
});
