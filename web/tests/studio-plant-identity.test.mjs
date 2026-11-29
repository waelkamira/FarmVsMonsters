import test from "node:test";
import assert from "node:assert/strict";
import { canonicalPlantId, buildStudioPlantLibraryEntries } from "../game/studio/plantIdentity.mjs";

test("Studio plant asset IDs resolve to stable gameplay entity IDs", () => {
  const aliases = {
    "energy-mushroom": "mushroom",
    "pumpkin-level-1": "pumpkin",
    "pineapple-level-1": "pineapple",
    "hazelnut-level-1": "hazelnut",
    "mango-level-1": "mango",
    "snow-thrower-level-1": "snow-thrower",
  };
  for (const [assetId, entityId] of Object.entries(aliases)) {
    assert.equal(canonicalPlantId(assetId), entityId);
  }
  assert.equal(canonicalPlantId("radish-level-1"), "radish-level-1");
  assert.equal(canonicalPlantId("electric-mushroom-level-1"), "electric-mushroom-level-1");
});

test("plant library contains only active Studio registry entries", () => {
  const entries = buildStudioPlantLibraryEntries([
    { id: "hazelnut-level-1", name: "Hazelnut", type: "plant", status: "testing", path: "/assets/plants/hazelnut-level-1.png" },
    { id: "mushroom", name: "Energy Mushroom", type: "plant", status: "published", path: "/assets/plants/mushroom.png" },
    { id: "bamboo-level-1", name: "Bamboo", type: "plant", status: "published", path: "/assets/plants/bamboo-level-1.png" },
    { id: "retired-plant", type: "plant", status: "archived", path: "/assets/plants/retired.png" },
    { id: "tombstoned-plant", type: "plant", status: "published", tombstoned: true, path: "/assets/plants/deleted.png" },
    { id: "monster-01", type: "monster", status: "published", path: "/assets/monsters/01.png" },
  ]);

  assert.deepEqual(entries.map(entry => entry.id).sort(), ["bamboo-level-1", "hazelnut", "mushroom"]);
  assert.equal(entries.find(entry => entry.id === "hazelnut").assetId, "hazelnut-level-1");
  assert.equal(entries.every(entry => entry.source === "studio" && entry.builtin === false), true);
  assert.equal(entries.find(entry => entry.id === "hazelnut").path, "/assets/plants/hazelnut-level-1.png");
});

test("unregistered built-in IDs are not synthesized into the Studio plant library", () => {
  const entries = buildStudioPlantLibraryEntries([
    { id: "pineapple-level-1", type: "plant", status: "testing", path: "/assets/plants/pineapple-level-1.png" },
  ]);
  assert.deepEqual(entries.map(entry => entry.id), ["pineapple"]);
  assert.equal(entries.some(entry => entry.id === "radish" || entry.id === "electric-mushroom"), false);
});
