import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("GamePage does not read or write player loadout storage in Studio playtest mode", async () => {
  const page = await read("../app/game/page.js");
  assert.match(page, /function getLoadoutSnapshot\(\) \{\s*if \(new URLSearchParams\(window\.location\.search\)\.get\("studioPlaytest"\) === "1"\)\s*\{\s*return JSON\.stringify/);
  assert.match(page, /function enterBattle\(\) \{\s*if \(studioPlaytestRequested\) return;/);
  assert.match(page, /fetch\("\/api\/studio\/stage-encounters", \{ cache: "no-store" \}\)/);
  assert.doesNotMatch(page, /if\s*\(\s*studioPlaytestRequested\s*\)\s*return\b/);
  assert.match(page, /if \(studioPlaytestRequested \|\| !stageRosterConfigured \|\| !stageEncounterReady\) return;/);
});

test("BattleScene test mode bypasses player loadout reads and disables audio preference persistence", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  const loadout = battle.slice(battle.indexOf("// Build the seed bank"), battle.indexOf("this.plantCardsByType = {}", battle.indexOf("// Build the seed bank")));
  assert.match(loadout, /if \(this\.isStudioPlaytest \|\| this\.isStudioHudEditorPreview\)/);
  assert.ok(loadout.indexOf("if (this.isStudioPlaytest || this.isStudioHudEditorPreview)") < loadout.indexOf("window.localStorage.getItem"));
  assert.match(battle, /saveAudioPreference\(key, value\) \{\s*if \(this\.isStudioPlaytest\) return;/);
  assert.match(battle, /window\.localStorage\.setItem\("farmVsMonsters\.audio\." \+ key/);
  assert.doesNotMatch(loadout, /fetch\s*\(/);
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
  assert.ok(arena.includes("if (!managedPlantTest) return;"));
  assert.match(arena, /operation: "record-test-scenario"/);
  assert.doesNotMatch(arena, /localStorage/);
});

test("stage playtests carry the selected roster in the URL instead of browser storage", async () => {
  const selector = await read("../app/stage/1/select/page.js");
  const battle = await read("../game/scenes/BattleScene.js");
  assert.match(selector, /const saved = isStudioPlaytest \? null : JSON\.parse/);
  assert.match(selector, /if \(studioPlaytest\) \{\s*const selectedIds = selectedPlants\.map/);
  assert.match(selector, /studioStageSelection=/);
  assert.match(battle, /get\("studioStageSelection"\)/);
});

test("global locale and pause-menu audio preferences remain session-only in Studio playtests", async () => {
  const locale = await read("../app/LocaleProvider.jsx");
  const pause = await read("../game/scenes/PauseScene.js");
  assert.match(locale, /if \(!studioPlaytest\) window\.localStorage\.setItem/);
  assert.match(pause, /const studioParams = new URLSearchParams\(window\.location\.search\)/);
  assert.match(pause, /studioParams\.get\("studioPlaytest"\) === "1"/);
  assert.match(pause, /studioParams\.get\("studioHudPreview"\) === "1"/);
  assert.match(pause, /studioParams\.get\("studioHudEditor"\) === "1"/);
  assert.match(pause, /if \(this\.isStudioPlaytest\) this\.temporaryAudioOverrides\[channel\.key\] = next;\s*else window\.localStorage\.setItem/);
});
