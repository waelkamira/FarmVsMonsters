import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const manager = read("../app/studio/StageRosterManager.jsx");
const page = read("../app/studio/stages/page.jsx");
const styles = read("../app/studio/stage-roster.css");
const navigation = read("../app/studio/StudioNavigation.jsx");

test("unified stage editor reuses the existing stage roster manager and persistence workflow", () => {
  assert.match(page, /StageRosterManager kind="both"/);
  assert.match(manager, /kind==="both"\?"plant":kind/);
  assert.match(manager, /currentKind=kind==="both"\?activeKind:kind/);
  assert.match(manager, /requestStageEncounterSave\(configToSave,sha\)/);
  assert.match(manager, /addStagePlantOnce\(currentPlants,newEntry\)/);
  assert.match(manager, /function remove\(index\)/);
  assert.match(manager, /function duplicate\(index\)/);
  assert.match(manager, /setActiveKind\("plant"\)/);
  assert.match(manager, /setActiveKind\("monster"\)/);
});

test("unified stage editor keeps plant and monster assignments in the same stage configuration", () => {
  assert.match(manager, /stageSettings\[isMonster\?"monsters":"plants"\]/);
  assert.match(manager, /\[isMonster\?"monsters":"plants"\]:next/);
  assert.match(manager, /plantsConfigured:true/);
  assert.match(manager, /monstersConfigured/);
  assert.match(manager, /farmerId/);
  assert.match(manager, /stage-roster-kind-tabs/);
});

test("unified stage editor exposes the existing test, review, and draft-save lifecycle", () => {
  assert.match(manager, /function testStage\(\)/);
  assert.match(manager, /function save\(\)/);
  assert.match(manager, /studio\/stages\/review\?stage=/);
  assert.match(manager, /stage\/1\/select\?stage=/);
  assert.match(manager, /stage-roster-note/);
});

test("unified stage editor tabs remain keyboard-focus visible and responsive", () => {
  assert.match(styles, /\.stage-roster-kind-tabs/);
  assert.match(styles, /:focus-visible/);
  assert.match(styles, /@media\(max-width:620px\)/);
});

test("switching editor sections keeps the same loaded draft and never reloads over unsaved edits", () => {
  const loadCallback = manager.slice(manager.indexOf("const load="), manager.indexOf("function markPending()"));
  assert.match(manager, /activeKindRef\.current=currentKind/);
  assert.match(loadCallback, /\},\[kind\]\);/);
  assert.doesNotMatch(loadCallback, /\},\[currentKind\]\);/);
});

test("unified stage playtest requires an enabled monster group even while the plants tab is active", () => {
  assert.match(manager, /\(isMonster\|\|kind==="both"\)&&!\(stageSettings\.monsters\|\|\[\]\)\.some\(entry=>entry\.enabled!==false\)/);
});

test("Studio primary navigation points to the unified stage editor", () => {
  assert.match(navigation, /href: "\/studio\/stages", label: "محرر المراحل"/);
  assert.match(navigation, /href: "\/studio\/stages\/plants"/);
  assert.match(navigation, /href: "\/studio\/stages\/monsters"/);
});
