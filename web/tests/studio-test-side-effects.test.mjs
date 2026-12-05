import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("GamePage does not read or write player loadout storage in Studio playtest mode", async () => {
  const page = await read("../app/game/page.js");
  assert.match(page, /function getLoadoutSnapshot\(\) \{\s*if \(new URLSearchParams\(window\.location\.search\)\.get\("studioPlaytest"\) === "1"\)\s*\{\s*return JSON\.stringify/);
  assert.match(page, /function enterBattle\(\) \{\s*if \(studioPlaytestRequested\) return;/);
  assert.match(page, /if \(studioPlaytestRequested\) \{\s*setStageEncounter\(null\);\s*setStageAssetRecords\(\[\]\);\s*setStageEncounterReady\(true\);\s*return/);
});

test("BattleScene test mode bypasses player loadout reads and disables audio preference persistence", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  const loadout = battle.slice(battle.indexOf("// Build the seed bank"), battle.indexOf("this.plantCardsByType = {}", battle.indexOf("// Build the seed bank")));
  assert.match(loadout, /if \(this\.isStudioPlaytest\)/);
  assert.ok(loadout.indexOf("if (this.isStudioPlaytest)") < loadout.indexOf("window.localStorage.getItem"));
  assert.match(battle, /saveAudioPreference\(key, value\) \{\s*if \(this\.isStudioPlaytest\) return;/);
  assert.match(battle, /window\.localStorage\.setItem\("farmVsMonsters\.audio\." \+ key/);
  assert.doesNotMatch(battle, /fetch\s*\(/);
  assert.doesNotMatch(battle, /unlockNextStage\(|unlockPlantReward\(/);
  const audioWriter = battle.slice(battle.indexOf("saveAudioPreference(key, value)"), battle.indexOf("readAudioVolume", battle.indexOf("saveAudioPreference(key, value)")));
  assert.ok(audioWriter.indexOf("if (this.isStudioPlaytest) return;") < audioWriter.indexOf("window.localStorage.setItem"));
});

test("the generic Studio test arena uses only the authenticated read-only game route", async () => {
  const page = await read("../app/game/page.js");
  const arena = await read("../app/fx-studio/CharacterTestArena.jsx");
  assert.match(page, /fetch\("\/api\/studio\/session"/);
  assert.match(page, /isStudioCharacterTestArena && authorizedStudioPlaytest/);
  assert.match(arena, /type:"farm-studio-test-command"/);
  assert.doesNotMatch(arena, /fetch\(/);
  assert.doesNotMatch(arena, /localStorage/);
});
