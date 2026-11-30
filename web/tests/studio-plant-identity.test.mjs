import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canonicalPlantId, mergePlantLibraryEntries } from "../game/studio/plantIdentity.mjs";

test("Studio plant identity preserves the exact authored asset ID", () => {
  for (const id of ["mushroom", "hazelnut-level-1", "corn-monster", "custom-plant"]) {
    assert.equal(canonicalPlantId(id), id);
  }
  assert.equal(canonicalPlantId(" Hazelnut-Level-1 "), "hazelnut-level-1");
});

test("Studio plant library ignores built-in entries and exposes only registered Studio assets", () => {
  const builtIns = [{ id: "mushroom", name: "فطر الطاقة" }];
  const assets = [
    { id: "hazelnut-level-1", name: "Hazelnut", type: "plant", status: "testing", path: "/assets/plants/hazelnut-level-1.png", spriteSheet: true, rows: 3, columns: 3, frameCount: 9 },
    { id: "bamboo-level-1", name: "Bamboo", type: "plant", status: "published", path: "/assets/plants/bamboo-level-1.png" },
    { id: "01", name: "Monster", type: "monster", status: "published" }
  ];
  const entries = mergePlantLibraryEntries(builtIns, assets);
  assert.deepEqual(entries.map(entry => entry.id), ["hazelnut-level-1", "bamboo-level-1"]);
  assert.equal(entries.every(entry => entry.builtin === false), true);
  assert.equal(entries[0].frameCount, 9);
});

import { readFile } from "node:fs/promises";
test("Studio stage roster manager contains no built-in plant or monster source", async () => {
  const manager = await readFile(new URL("../app/studio/StageRosterManager.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(manager, /BUILT_INS|BUILTIN_IMAGES|BUILTIN_SHEETS|BUILTIN_MONSTER_SHEETS/);
  assert.match(manager, /mergePlantLibraryEntries\(\[\],available\)/);
  assert.match(manager, /const \[selectedId,setSelectedId\]=useState\(""\)/);
});

const battleSceneSource = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
test("BattleScene resolves Studio plant assets through the shared identity function", () => {
  assert.match(battleSceneSource, /import \{ canonicalPlantId \} from "\.\.\/studio\/plantIdentity\.mjs"/);
  assert.match(battleSceneSource, /studioPlantMap\.set\(runtimeType/);
  assert.match(battleSceneSource, /canonicalPlantId\(entry\.id\)/);
});
