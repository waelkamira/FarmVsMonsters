import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const selection = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
const roster = readFileSync(new URL("../app/studio/StageRosterManager.jsx", import.meta.url), "utf8");
const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("local Studio stage roster can assign draft plants without publishing them", () => {
  assert.match(roster, /storage==="local"&&a\.status==="draft"/);
  assert.match(roster, /asset\.status==="testing"\?"قيد الاختبار":"مسودة محلية"/);
});

test("stage seed selection reads both GitHub plants catalogs and the local Studio assets registry", () => {
  assert.match(selection, /Array\.isArray\(data\.plants\)\) return data\.plants/);
  assert.match(selection, /Array\.isArray\(data\.assets\)/);
  assert.match(selection, /asset\?\.type === "plant" && \(asset\.status === "testing" \|\| asset\.status === "draft"\)/);
  assert.match(selection, /const testing = isStudioPlaytest \? testingCatalog : testingCatalog\.filter\(plant => plant\.status === "testing"\)/);
});

test("draft plants are restricted to authenticated Studio playtests", () => {
  assert.match(selection, /studioSession\?\.authenticated === true/);
  assert.match(selection, /const testing = isStudioPlaytest \? testingCatalog/);
  assert.match(selection, /useStageRoster/);
});

test("Phaser loads local draft and testing plants from the registry response", () => {
  assert.match(battle, /Array\.isArray\(catalog\.assets\)/);
  assert.match(battle, /asset\?\.type === "plant" && \(asset\.status === "testing" \|\| asset\.status === "draft"\)/);
  assert.match(battle, /Array\.isArray\(testCatalog\.assets\)/);
  assert.match(battle, /addStudioPlants\(testStudioPlants, true\)/);
});

test("stage roster still limits battle plants to enabled, visible and unlocked entries", () => {
  assert.match(battle, /this\.stagePlantEntries\.filter\(entry => entry\.unlocked !== false\)/);
  assert.match(battle, /!stagePlantEntry \|\| stagePlantEntry\.unlocked === false/);
});
