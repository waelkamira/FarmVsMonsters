import test from "node:test";
import assert from "node:assert/strict";
import { addStagePlantOnce, hasStagePlant } from "../game/studio/stagePlantRoster.mjs";

test("a Studio plant asset can be added only once to a stage", () => {
  const first = { id: "fern-a", count: 1, enabled: true };
  const once = addStagePlantOnce([], first);
  const twice = addStagePlantOnce(once, { id: "fern-a", count: 1, enabled: true });
  const threeTimes = addStagePlantOnce(twice, { id: "fern-a", count: 1, enabled: true });
  assert.equal(once.length, 1);
  assert.equal(twice, once);
  assert.equal(threeTimes, once);
  assert.equal(hasStagePlant(threeTimes, "fern-a"), true);
});

test("different Studio asset IDs are never merged as legacy aliases", () => {
  const existing = [{ id: "fern-a", count: 1 }];
  assert.equal(hasStagePlant(existing, "fern-b"), false);
  assert.notEqual(addStagePlantOnce(existing, { id: "fern-b", count: 1 }), existing);
});

test("different plants can still be added to the same stage", () => {
  const fernA = { id: "fern-a", count: 1 };
  const fernB = { id: "fern-b", count: 1 };
  const entries = addStagePlantOnce([fernA], fernB);
  assert.equal(entries.length, 2);
  assert.equal(hasStagePlant(entries, "fern-b"), true);
});

test("the roster guard leaves an empty or invalid plant ID unchanged", () => {
  const entries = [];
  assert.equal(addStagePlantOnce(entries, { id: "" }), entries);
  assert.equal(hasStagePlant(entries, ""), false);
});

test("Studio plant manager guards the latest state and disables already-added plants", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const manager = await readFile(resolve(root, "app/studio/StageRosterManager.jsx"), "utf8");
  assert.match(manager, /setConfig\(current=>\{/);
  assert.match(manager, /addStagePlantOnce\(currentPlants,newEntry\)/);
  assert.match(manager, /selectedPlantAlreadyAdded/);
  assert.match(manager, /disabled=\{!stageConfigLoaded\|\|alreadyAdded\}/);
  assert.match(manager, /const alreadyAdded=!isMonster&&hasStagePlant\(entries,asset\.id\)/);
  assert.match(manager, /onClick=\{\(\)=>\{setSelectedId\(asset\.id\);add\(asset\.id\);\}\}/);
  assert.match(manager, /disabled=\{!stageConfigLoaded\|\|alreadyAdded\}/);
  assert.doesNotMatch(manager, /اختر \{isMonster\?"الوحش":"النبتة"\}<select/);
  assert.doesNotMatch(manager, /BUILT_INS|BUILTIN_IMAGES|BUILTIN_SHEETS|BUILTIN_MONSTER_SHEETS/);
  assert.match(manager, /mergePlantLibraryEntries\(\[\],available\)/);
});

test("testing a stage prepares its staged local draft plants and monsters before opening Phaser", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const manager = await readFile(resolve(root, "app/studio/StageRosterManager.jsx"), "utf8");
  assert.match(manager, /async function prepareStageDraftAssets\(\)/);
  assert.match(manager, /getStageDraftAssetsToPrepare\(stageSettings,availableAssets\)/);
  assert.match(manager, /operation:"prepare-test"/);
  const helper = await readFile(resolve(root, "game/studio/stageDraftAssets.mjs"), "utf8");
  assert.match(helper, /entry\?\.enabled\s*!==\s*false\s*&&\s*entry\?\.visible\s*!==\s*false/);
  assert.match(helper, /canonicalPlantId\(item\.id\)\s*===\s*canonicalPlantId\(entry\.id\)/);
  assert.match(manager, /await prepareStageDraftAssets\(\)/);
  assert.ok(manager.indexOf("await prepareStageDraftAssets()") < manager.indexOf('router.push("/stage/1/select?stage="+stage'));
});

import { getStageDraftAssetsToPrepare } from "../game/studio/stageDraftAssets.mjs";
test("stage playtest preparation resolves exact Studio IDs without legacy aliases", () => {
  const plant = { id: "fern-a", type: "plant", status: "draft" };
  const monster = { id: "01", type: "monster", status: "draft" };
  const assets = [plant, monster];
  const stage = { plants: [{ id: "fern-a", enabled: true, visible: true }], monsters: [{ id: "01", enabled: true }] };
  assert.deepEqual(getStageDraftAssetsToPrepare(stage, assets), [plant, monster]);
});

test("stage playtest preparation tolerates missing or malformed stage data", () => {
  assert.deepEqual(getStageDraftAssetsToPrepare(null, null), []);
  assert.deepEqual(getStageDraftAssetsToPrepare({ plants: "invalid", monsters: null }, []), []);
});
