import test from "node:test";
import assert from "node:assert/strict";
import { canonicalPlantId, mergePlantLibraryEntries } from "../game/studio/plantIdentity.mjs";

const builtIns = [
  { id: "mushroom", name: "فطر الطاقة" },
  { id: "pumpkin", name: "اليقطين" },
  { id: "pineapple", name: "الأناناس", spriteSheet: true, rows: 3, columns: 3, frameCount: 9 },
  { id: "hazelnut", name: "البندق", spriteSheet: true, rows: 3, columns: 3, frameCount: 9 },
  { id: "mango", name: "المانجو", spriteSheet: true, rows: 3, columns: 3, frameCount: 9 },
  { id: "snow-thrower", name: "قاذف الثلج", spriteSheet: true, rows: 3, columns: 3, frameCount: 9 },
];

test("level-suffixed built-in plant IDs resolve to one canonical plant identity", () => {
  const aliases = {
    "energy-mushroom": "mushroom",
    "pumpkin-level-1": "pumpkin",
    "pineapple-level-1": "pineapple",
    "hazelnut-level-1": "hazelnut",
    "mango-level-1": "mango",
    "snow-thrower-level-1": "snow-thrower",
  };
  for (const [alias, canonical] of Object.entries(aliases)) {
    assert.equal(canonicalPlantId(alias), canonical);
  }
});

test("Studio plant library merges Arabic built-ins and English asset IDs into one card", () => {
  const assets = [
    { id: "hazelnut-level-1", name: "hazelnut-level-1", type: "plant", status: "testing", path: "/assets/plants/hazelnut-level-1.png" },
    { id: "bamboo-level-1", name: "bamboo-level-1", type: "plant", status: "published", path: "/assets/plants/bamboo-level-1.png" },
  ];
  const entries = mergePlantLibraryEntries(builtIns, assets);
  const hazelnuts = entries.filter(entry => ["hazelnut", "hazelnut-level-1"].includes(entry.id));

  assert.equal(hazelnuts.length, 1);
  assert.equal(hazelnuts[0].id, "hazelnut");
  assert.equal(hazelnuts[0].name, "البندق");
  assert.equal(hazelnuts[0].path, "/assets/plants/hazelnut-level-1.png");
  assert.equal(hazelnuts[0].spriteSheet, true);
  assert.equal(hazelnuts[0].frameCount, 9);
  assert.equal(entries.some(entry => entry.id === "bamboo-level-1"), true);
});

test("legacy stage entries using an asset alias still resolve to the canonical plant", () => {
  const entries = mergePlantLibraryEntries(builtIns, [
    { id: "hazelnut-level-1", name: "hazelnut-level-1", type: "plant", status: "testing" },
  ]);
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  byId.set("hazelnut-level-1", byId.get(canonicalPlantId("hazelnut-level-1")));
  assert.equal(byId.get("hazelnut-level-1").name, "البندق");
  assert.equal(byId.get("hazelnut-level-1").id, "hazelnut");
});

import { readFileSync } from "node:fs";
const battleSceneSource = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("BattleScene resolves Studio asset IDs and stage roster aliases through the shared identity map", () => {
  assert.match(battleSceneSource, /import \{ canonicalPlantId \} from "\.\.\/studio\/plantIdentity\.mjs"/);
  assert.doesNotMatch(battleSceneSource, /STAGE_PLANT_ALIASES/);
  assert.match(battleSceneSource, /studioPlantMap\.set\(runtimeType/);
  assert.match(battleSceneSource, /canonicalPlantId\(entry\.id\)/);
  assert.match(battleSceneSource, /plant\.runtimeType \|\| canonicalPlantId\(plant\.id\)/);
});
