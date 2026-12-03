import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const defeatStart = scene.indexOf("    this.stopBackgroundMusic();", scene.indexOf("  endGame(won) {"));
const defeatEnd = scene.indexOf("    this.playDefeatMusic();", defeatStart);
const defeat = scene.slice(defeatStart, defeatEnd);

test("defeat screen follows the farm-green glass visual language", () => {
  assert.match(defeat, /0x214f38, 0\.84/);
  assert.match(defeat, /0xf2fff1/);
  assert.match(defeat, /0xb6edbc/);
  assert.match(defeat, /0xffc28b/);
  assert.doesNotMatch(defeat, /0x8b65e8|0x315b91|0x35bceb/);
});

test("defeat screen localizes the loss message and preserves the reached-wave summary", () => {
  assert.match(defeat, /translate\("FARM LOST", locale\)/);
  assert.match(defeat, /"وصلت الوحوش إلى خط المزرعة الأخير"/);
  assert.match(defeat, /"THE MONSTERS REACHED THE FARM"/);
  assert.match(defeat, /reachedWave = Math\.min\(this\.wave, this\.totalWaves\)/);
  assert.match(defeat, /"نهاية المحاولة · وصلت إلى الموجة "/);
  assert.match(defeat, /"RUN ENDED · WAVE "/);
});

test("defeat screen retains battle statistics, retry, home navigation, and defeat audio", () => {
  assert.match(defeat, /this\.totalDefeatedMonsters/);
  assert.match(defeat, /this\.totalPlantsPlanted/);
  assert.match(defeat, /this\.energyCollected/);
  assert.match(defeat, /this\.coins/);
  assert.match(defeat, /"RETRY"/);
  assert.match(defeat, /"HOME"/);
  assert.match(defeat, /window\.location\.assign\("\/"\)/);
});
