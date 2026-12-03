import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const victoryStart = scene.indexOf("    if (won) {", scene.indexOf("  endGame(won) {"));
const defeatStart = scene.indexOf("    this.add.rectangle(560, 355, 660, 370", victoryStart);
const victory = scene.slice(victoryStart, defeatStart);

test("victory screen uses the approved green glass visual language", () => {
  assert.match(victory, /0x286b43, 0\.80/);
  assert.match(victory, /0xf2fff1/);
  assert.match(victory, /0xb6edbc/);
  assert.doesNotMatch(victory, /0x8b65e8|0x315b91|0x35bceb/);
});

test("victory screen keeps localized stage details and working result actions", () => {
  assert.match(victory, /"STAGE " \+ this\.stageNumber \+ " COMPLETE/);
  assert.match(victory, /"اكتملت المرحلة " \+ this\.stageNumber/);
  assert.match(victory, /"PLAY AGAIN"/);
  assert.match(victory, /"CAMPAIGN MAP"/);
  assert.match(victory, /window\.location\.assign\("\/stages"\)/);
  assert.match(victory, /this\.playVictoryMusic\(\)/);
});

test("victory summary retains playtest-only progression notice and battle statistics", () => {
  assert.match(victory, /LOCAL PLAYTEST · PROGRESS AND REWARDS NOT SAVED/);
  assert.match(victory, /this\.totalDefeatedMonsters/);
  assert.match(victory, /this\.totalPlantsPlanted/);
  assert.match(victory, /this\.energyCollected/);
  assert.match(victory, /this\.coins/);
});
