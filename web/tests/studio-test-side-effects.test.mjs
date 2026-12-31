import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("Studio stage playtests load encounter data without reading saved player loadouts", async () => {
  const page = await read("../app/game/page.js");
  const { loadStageEncounterData, readSavedStageSelection } = await import("../game/studio/stagePlaytestData.mjs");
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, options });
    if (url === "/api/studio/stage-encounters") {
      return { ok: true, json: async () => ({ stages: { "3": { plantsConfigured: true, plants: [{ id: "p-test" }] } } }) };
    }
    return { ok: true, json: async () => ({ plants: [{ id: "p-test", path: "/p-test.png" }] }) };
  };
  const loaded = await loadStageEncounterData({ search: "?stage=3&studioPlaytest=1", fetchImpl });
  assert.equal(loaded.stageEncounter.plants[0].id, "p-test");
  assert.equal(loaded.stageAssetRecords[0].id, "p-test");
  assert.deepEqual(requests.map((request) => request.url), [
    "/api/studio/stage-encounters",
    "/assets/studio-plant-catalog.json"
  ]);
  assert.ok(requests.every((request) => request.options.cache === "no-store"));

  let storageReads = 0;
  const saved = readSavedStageSelection({
    studioPlaytestRequested: true,
    stageRosterConfigured: true,
    stageEncounterReady: true,
    stageParam: "3",
    storage: { getItem() { storageReads += 1; return '["p-test"]'; } },
    normalize: (ids) => ids
  });
  assert.equal(saved, null);
  assert.equal(storageReads, 0);
  const encounterEffect = page.slice(page.indexOf("useEffect(() => {"), page.indexOf("}, [locationSearch]);"));
  assert.doesNotMatch(encounterEffect, /if\s*\(\s*studioPlaytestRequested\s*\)\s*return\b/);
  assert.match(page, /loadStageEncounterData\(\{ search: locationSearch \}\)/);
  assert.match(page, /readSavedStageSelection\(/);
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

test("stage preview opens a separate window immediately and navigates after preparation", async () => {
  const manager = await read("../app/studio/StageRosterManager.jsx");
  const { openStagePlaytestWindow } = await import("../game/studio/stagePlaytestWindow.mjs");
  const calls = [];
  const previewWindow = {
    location: { href: "about:blank" },
    focus() { calls.push("focus"); },
    close() { calls.push("close"); }
  };
  const preview = openStagePlaytestWindow({
    stage: 7,
    openWindow(...args) {
      calls.push(args);
      return previewWindow;
    }
  });
  assert.deepEqual(calls, [["about:blank", "_blank"]]);
  assert.equal(previewWindow.opener, null);
  preview.navigate();
  assert.equal(previewWindow.location.href, "/stage/1/select?stage=7&studioPlaytest=1");
  assert.deepEqual(calls, [["about:blank", "_blank"], "focus"]);
  preview.close();
  assert.deepEqual(calls, [["about:blank", "_blank"], "focus", "close"]);
  assert.match(manager, /previewWindow=openStagePlaytestWindow/);
  assert.ok(manager.indexOf("previewWindow=openStagePlaytestWindow") < manager.indexOf("await persistConfig();", manager.indexOf("async function testStage")));
  assert.doesNotMatch(manager, /router\.push\("\/stage\/1\/select/);
  assert.match(manager, /previewWindow\.close\(\)/);
  assert.throws(() => openStagePlaytestWindow({ stage: 1, openWindow: () => null }), /blocked/);
});
