import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getStageMonsterReferences, getStageAssetReferences, validateStageMonsterReferences } from "../game/studio/stageMonsterReferences.mjs";
import { createStudioMonsterProfile } from "../game/studio/monsterProfiles.mjs";

const stages = {
  version: 1,
  stages: {
    "1": { monsters: [{ key: "stage-one", id: "01", wave: 1, enabled: true }] },
    "2": { monsters: [{ key: "stage-two", id: "01", wave: 2, enabled: true }, { key: "custom-a", id: "forest-brute", wave: 3, enabled: true }, { key: "custom-b", id: "forest-brute", wave: 4, enabled: false }] }
  }
};
const profile = createStudioMonsterProfile({ hp: 175, speed: 8, plantDamage: 16, attackIntervalMs: 1150 });

test("stage monster validation accepts only exact registered Studio monster IDs", () => {
  const assets = [
    { id: "01", type: "monster", status: "draft", monsterProfile: profile },
    { id: "forest-brute", type: "monster", status: "draft", monsterProfile: profile }
  ];
  assert.deepEqual(validateStageMonsterReferences(stages, assets), []);
  assert.deepEqual(validateStageMonsterReferences(stages, [{ id: "01", type: "monster", status: "draft" }]).map(item => item.id), ["01", "01", "forest-brute", "forest-brute"]);
});

test("stage monster validation rejects missing and archived monsters, including disabled entries", () => {
  const invalid = { version: 1, stages: { "4": { monsters: [
    { id: "deleted-monster", wave: 2, enabled: true },
    { id: "archived-monster", wave: 3, enabled: false }
  ] } } };
  const issues = validateStageMonsterReferences(invalid, [{ id: "archived-monster", type: "monster", status: "archived", monsterProfile: profile }]);
  assert.deepEqual(issues.map(item => [item.stageId, item.wave, item.id, item.enabled]), [
    ["4", 2, "deleted-monster", true],
    ["4", 3, "archived-monster", false]
  ]);
});

test("Monster 01 reference lookup uses its exact Studio asset ID without aliases", () => {
  const references = getStageMonsterReferences(stages, "01");
  assert.deepEqual(references.map(item => [item.stageId, item.wave, item.enabled]), [["1", 1, true], ["2", 2, true]]);
  assert.deepEqual(getStageMonsterReferences(stages, "monster-01"), []);
  assert.deepEqual(getStageAssetReferences(stages, "01").map(item => [item.stageId, item.kind, item.wave]), [["1", "monster", 1], ["2", "monster", 2]]);
});

test("monster deletion dependency lookup finds every stage and wave even when a reference is disabled", () => {
  const references = getStageMonsterReferences(stages, "FOREST-BRUTE");
  assert.deepEqual(references.map(item => [item.stageId, item.wave, item.enabled]), [["2", 3, true], ["2", 4, false]]);
});

test("Studio stage save validates references and asset deletion checks stage dependencies in both storage modes", () => {
  const stageRoute = readFileSync(new URL("../app/api/studio/stage-encounters/route.js", import.meta.url), "utf8");
  const assetRoute = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
  assert.match(stageRoute, /validateStageMonsterReferences\(config,await readMonsterAssets\(\)\)/);
  assert.ok(stageRoute.includes('PUBLISHED_MONSTER_CATALOG_PATH="web/public/assets/studio-monster-catalog.json"'));
  assert.ok(stageRoute.includes("catalog.monsters"));
  assert.match(stageRoute, /status:409/);
  assert.match(assetRoute, /getStageAssetReferences\(config,id\)/);
  assert.match(assetRoute, /asset\.type==="monster"/);
  assert.match(assetRoute, /backgroundStages/);
  const catalog = JSON.parse(readFileSync(new URL("../public/assets/studio-monster-catalog.json", import.meta.url), "utf8"));
  assert.equal(catalog.monsters[0].id, "01");
  assert.equal(catalog.monsters[0].monsterProfile.hp, 175);
  assert.equal(catalog.monsters[0].path, "/assets/characters/monsters/01/01.png");
});
