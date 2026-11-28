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
