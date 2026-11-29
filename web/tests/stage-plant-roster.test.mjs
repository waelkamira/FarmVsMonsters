import test from "node:test";
import assert from "node:assert/strict";
import { addStagePlantOnce, hasStagePlant } from "../game/studio/stagePlantRoster.mjs";

test("a plant can be added only once to a stage", () => {
  const first = { id: "hazelnut", count: 1, enabled: true };
  const once = addStagePlantOnce([], first);
  const twice = addStagePlantOnce(once, { id: "hazelnut", count: 1, enabled: true });
  const threeTimes = addStagePlantOnce(twice, { id: "hazelnut", count: 1, enabled: true });

  assert.equal(once.length, 1);
  assert.equal(twice, once);
  assert.equal(threeTimes, once);
  assert.equal(hasStagePlant(threeTimes, "hazelnut"), true);
});

test("legacy aliases and canonical IDs are treated as the same plant", () => {
  const existing = [{ id: "hazelnut-level-1", count: 1 }];
  assert.equal(hasStagePlant(existing, "hazelnut"), true);
  assert.equal(addStagePlantOnce(existing, { id: "hazelnut", count: 1 }), existing);
});

test("different plants can still be added to the same stage", () => {
  const hazelnut = { id: "hazelnut", count: 1 };
  const radish = { id: "radish", count: 1 };
  const entries = addStagePlantOnce([hazelnut], radish);

  assert.equal(entries.length, 2);
  assert.equal(hasStagePlant(entries, "radish"), true);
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
  assert.match(manager, /disabled=\{alreadyAdded\}/);
  assert.match(manager, /disabled=\{!isMonster&&hasStagePlant\(entries,a\.id\)\}/);
});

test("testing a stage prepares its staged local draft plants and monsters before opening Phaser", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const manager = await readFile(resolve(root, "app/studio/StageRosterManager.jsx"), "utf8");

  assert.match(manager, /async function prepareStageDraftAssets\(\)/);
  assert.match(manager, /getStageDraftAssetsToPrepare\(stageSettings,assets\)/);
  assert.match(manager, /operation:"prepare-test"/);
  const helper = await readFile(resolve(root, "game/studio/stageDraftAssets.mjs"), "utf8");
  assert.match(helper, /entry\?\.enabled!==false&&entry\?\.visible!==false/);
  assert.match(helper, /canonicalPlantId\(item\.id\)===canonicalPlantId\(entry\.id\)/);
  assert.match(manager, /operation:"prepare-test"/);
  assert.match(manager, /await prepareStageDraftAssets\(\)/);
  assert.ok(manager.indexOf("await prepareStageDraftAssets()") < manager.indexOf('router.push("/stage/1/select?stage="+stage'));
});

import { getStageDraftAssetsToPrepare } from "../game/studio/stageDraftAssets.mjs";

test("stage playtest preparation resolves custom plants and legacy aliases without duplicates", () => {
  const custom = { id: "corn-monster", type: "plant", status: "draft" };
  const hazelnut = { id: "hazelnut-level-1", type: "plant", status: "draft" };
  const monster = { id: "01", type: "monster", status: "draft" };
  const assets = [custom, hazelnut, monster, { id: "radish", type: "plant", status: "testing" }];
  const stage = {
    plants: [
      { id: "corn-monster", enabled: true, visible: true },
      { id: "hazelnut", enabled: true, visible: true },
      { id: "radish", enabled: true, visible: true },
      { id: "hidden-plant", enabled: true, visible: false },
      { id: "disabled-plant", enabled: false, visible: true },
    ],
    monsters: [
      { id: "01", enabled: true },
      { id: "01", enabled: true },
      { id: "disabled-monster", enabled: false },
    ],
  };

  assert.deepEqual(getStageDraftAssetsToPrepare(stage, assets), [custom, hazelnut, monster]);
});

test("stage playtest preparation tolerates missing or malformed stage data", () => {
  assert.deepEqual(getStageDraftAssetsToPrepare(null, null), []);
  assert.deepEqual(getStageDraftAssetsToPrepare({ plants: "invalid", monsters: null }, []), []);
});
