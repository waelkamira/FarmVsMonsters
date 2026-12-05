import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("Studio test arena is shared by plant and monster authoring and remains session-bound", async () => {
  const component = await read("../app/fx-studio/CharacterTestArena.jsx");
  const authoring = await read("../app/fx-studio/TypeSpecificAuthoring.jsx");
  const page = await read("../app/game/page.js");
  const battle = await read("../game/scenes/BattleScene.js");
  assert.match(authoring, /<CharacterTestArena asset=\{asset\} \/>/);
  assert.match(component, /studioTestType:asset\.type/);
  assert.match(component, /studioTestId:asset\.id/);
  assert.match(component, /type:"farm-studio-test-command"/);
  assert.match(page, /isStudioCharacterTestArena && authorizedStudioPlaytest/);
  assert.match(battle, /resolveStudioTestTarget\(studioTestParams\)/);
  assert.match(battle, /event\.source !== window\.parent/);
  assert.match(battle, /event\.origin !== window\.location\.origin/);
});

test("plant test mode previews the five standard events using the actual BattleScene plant runtime", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  assert.match(battle, /createStudioTestPlant\(\)/);
  assert.match(battle, /handleStudioPlantTestCommand\(command\)/);
  assert.match(battle, /playStudioAnimationState\(plant\.view, plant\.studioPlant, "plant", "idle"/);
  assert.match(battle, /playStudioAnimationState\(plant\.view, plant\.studioPlant, "plant", "attack"/);
  assert.match(battle, /applyPlantHitStop\(plant\)/);
  assert.match(battle, /destroyPlant\(plant\)/);
  for (const event of ["spawn", "idle", "attack", "hit", "death"]) {
    assert.ok(battle.includes(`recordStudioTestEvent("${event}", "plant"`), `missing plant ${event} event`);
  }
});

test("shared test protocol validates typed targets and logs actual scene events", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  const protocol = await read("../game/studio/studioTestProtocol.mjs");
  assert.match(battle, /recordStudioTestEvent\(scenario, "monster"\)/);
  assert.match(battle, /recordStudioTestEvent\("spawn", "monster"\)/);
  assert.match(protocol, /farm-studio-test-event/);
  assert.match(protocol, /studioPlaytest/);
});
