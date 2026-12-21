import test from "node:test";
import assert from "node:assert/strict";
import { deriveStagePlantSelection } from "../game/rules/stagePlantSelection.mjs";

const plants = [{ id: "a", cost: 30 }, { id: "b", cost: 60 }, { id: "c", cost: 90 }, { id: "d", cost: 120 }];

test("selection counters and both lists derive from one unique unlocked roster", () => {
  const state = deriveStagePlantSelection({ plants: [...plants, plants[0]], unlockedIds: ["a", "b", "c", "d"], selectedIds: ["a", "c"] });
  assert.deepEqual(state.selectedIds, ["a", "c"]);
  assert.deepEqual(state.selectedPlants.map((plant) => plant.id), ["a", "c"]);
  assert.deepEqual(state.availablePlants.map((plant) => plant.id), ["b", "d"]);
  assert.deepEqual(state.remainingPlants.map((plant) => plant.id), ["b", "d"]);
  assert.equal(state.unlockedCount, 4);
  assert.equal(state.selectionLimit, 4);
});

test("locked, unknown, duplicate and excess saved IDs cannot corrupt the visible counter", () => {
  const state = deriveStagePlantSelection({
    plants,
    unlockedIds: ["a", "b"],
    selectedIds: ["a", "a", "locked", "c", "b"],
    maxSelections: 6
  });
  assert.deepEqual(state.selectedIds, ["a", "b"]);
  assert.equal(state.selectedPlants.length, 2);
  assert.equal(state.availablePlants.length, 0);
  assert.equal(state.selectionLimit, 2);
});

test("a stage with more than six unlocked plants exposes exactly six slots", () => {
  const roster = Array.from({ length: 9 }, (_, index) => ({ id: "plant-" + index }));
  const state = deriveStagePlantSelection({ plants: roster, unlockedIds: roster.map((plant) => plant.id) });
  assert.equal(state.selectionLimit, 6);
  assert.equal(state.availablePlants.length, 9);
});

test("zero unlocked plants never produce phantom slots", () => {
  const state = deriveStagePlantSelection({ plants, unlockedIds: [], selectedIds: ["a"] });
  assert.deepEqual(state.selectedIds, []);
  assert.equal(state.selectionLimit, 0);
});
