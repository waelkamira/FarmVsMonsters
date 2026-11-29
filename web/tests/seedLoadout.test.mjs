import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SEED_PACKETS,
  createDefaultSeedLoadout,
  normalizeSeedLoadout
} from "../game/rules/seedLoadout.mjs";

const allSeeds = ["mushroom", "pumpkin", "pineapple", "hazelnut", "mango", "snow-thrower"];

test("new players receive only their two starter seed packets", () => {
  assert.deepEqual(createDefaultSeedLoadout(["radish", "mushroom"]), ["mushroom"]);
});

test("default loadout includes unlocked seeds but never exceeds the packet tray limit", () => {
  const selected = createDefaultSeedLoadout(allSeeds);
  assert.equal(selected.length, MAX_SEED_PACKETS);
  assert.deepEqual(selected.slice(0, 2), ["mushroom", "pumpkin"]);
});

test("saved loadouts discard locked, unknown and duplicate plant IDs", () => {
  assert.deepEqual(
    normalizeSeedLoadout(["radish", "radish", "unknown-enemy", "pumpkin"], ["radish", "mushroom", "pumpkin"]),
    ["mushroom", "pumpkin"]
  );
});

test("the remaining starter packet is retained and removed plants are rejected", () => {
  const selected = normalizeSeedLoadout(["pumpkin", "pineapple"], ["radish", "mushroom", "pumpkin", "pineapple"]);
  assert.ok(selected.includes("mushroom"));
  assert.ok(!selected.includes("radish"));
  assert.ok(selected.includes("mushroom"));
});

test("a loadout can never exceed six packets", () => {
  const selected = normalizeSeedLoadout(allSeeds, allSeeds);
  assert.equal(selected.length, MAX_SEED_PACKETS);
});
