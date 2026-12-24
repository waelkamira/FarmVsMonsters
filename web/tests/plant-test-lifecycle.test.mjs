import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  REQUIRED_PLANT_TEST_SCENARIOS,
  computePlantTestConfigHash,
  createPlantTestRecord,
  isPlantTestRecordValidFor
} from "../game/studio/plantTestLifecycle.mjs";

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const plant = {
  id: "atlas-pea",
  type: "plant",
  status: "testing",
  path: "/assets/plants/atlas-pea-v2.png",
  frameCount: 4,
  rows: 2,
  columns: 2,
  combat: { mode: "projectile", damage: 28, projectileSpeed: 280 },
  animationProfile: { idle: { startFrame: 0, endFrame: 1 }, attack: { startFrame: 2, endFrame: 3 } },
  atlasAudioCues: [{ state: "attack", assetId: "atlas-pea-attack" }],
  fxProfile: { profile: { projectileAttachment: { assetId: "shared-seed" } } }
};

function passingRecord(asset = plant) {
  return createPlantTestRecord({
    asset,
    sessionId: "session-plant-1",
    observedScenarios: REQUIRED_PLANT_TEST_SCENARIOS,
    now: "2026-12-14T12:00:00.000Z"
  });
}

test("plant test configuration fingerprint covers runtime visuals, combat, animation, audio, and effects", () => {
  const original = computePlantTestConfigHash(plant);
  for (const [field, value] of [
    ["path", "/assets/plants/atlas-pea-v3.png"],
    ["combat", { ...plant.combat, projectileSpeed: 320 }],
    ["animationProfile", { ...plant.animationProfile, attack: { startFrame: 1, endFrame: 3 } }],
    ["atlasAudioCues", [{ state: "attack", assetId: "new-attack-sound" }]],
    ["fxProfile", { profile: { projectileAttachment: { assetId: "different-seed" } } }],
    ["flipX", true]
  ]) {
    assert.notEqual(computePlantTestConfigHash({ ...plant, [field]: value }), original, `${field} invalidates a passing test`);
  }
  assert.equal(computePlantTestConfigHash({ ...plant, status: "approved", plantTestProfile: { testRecord: passingRecord() } }), original);
});

test("plant test records are derived from all required scenarios and become stale after edits", () => {
  const record = passingRecord();
  assert.deepEqual(record.requiredScenarios, ["spawn", "idle", "attack", "hit", "death"]);
  assert.equal(record.passed, true);
  assert.equal(isPlantTestRecordValidFor(record, plant), true);
  assert.equal(isPlantTestRecordValidFor({ ...record, scenarios: record.scenarios.slice(1) }, plant), false);
  assert.equal(isPlantTestRecordValidFor({ ...record, passed: false }, plant), false);
  assert.equal(isPlantTestRecordValidFor(record, { ...plant, combat: { ...plant.combat, damage: 29 } }), false);
});

test("plant passes survive Studio record merging and exact source-branch sync", async () => {
  const recordMerge = await read("../game/studio/recordMerge.mjs");
  const sync = await read("../scripts/sync-studio-source-assets.mjs");
  assert.match(recordMerge, /"plantTestProfile"/);
  assert.match(sync, /plantTestProfile: includePlantTestProfile \? asset\?\.plantTestProfile : undefined/);
  assert.match(sync, /contentFingerprintChanged = JSON\.stringify\(fingerprint\(existing, false, false\)\)/);
  assert.match(sync, /const roots = [\s\S]*?asset\.status === "testing"/);
});

test("global publish checks the exact source SHA and blocks queued plants without a matching server pass", async () => {
  const route = await read("../app/api/studio/release-center/route.js");
  const registryCheck = route.indexOf('readGitHubFileContent(token,"web/game/data/studioAssetRegistry.json",inputs.source_sha)');
  const dispatch = route.indexOf("/actions/workflows/studio-release.yml/dispatches");
  assert.ok(registryCheck >= 0 && registryCheck < dispatch);
  assert.match(route, /encodeURIComponent\(ref\)/);
  assert.match(route, /\/git\/blobs\//);
  assert.match(route, /asset\.releaseRequest\?\.operation==="publish"/);
  assert.match(route, /isPlantTestRecordValidFor\(asset\.plantTestProfile\?\.testRecord,asset\)/);
  assert.match(route, /code:"PLANT_TEST_REQUIRED"/);
});

test("plant test API persists session observations and blocks approval without a current passing record", async () => {
  const route = await read("../app/api/studio/assets/route.js");
  const arena = await read("../app/fx-studio/CharacterTestArena.jsx");
  assert.match(route, /if\(operation==="begin-test-session"\)\{[\s\S]*?asset\.type==="plant"/);
  assert.match(route, /activeTestSession:\{id:sessionId,configHash,startedAt,observedScenarios:\[\]\}/);
  assert.match(route, /activeSession\.configHash!==configHash\|\|profile\.configHash!==configHash/);
  assert.match(route, /!REQUIRED_PLANT_TEST_SCENARIOS\.includes\(scenario\)/);
  assert.match(route, /body\.detail\?\.played!==true/);
  assert.match(route, /operation==="record-test"[\s\S]*?createPlantTestRecord\(\{asset,sessionId:activeSession\.id,observedScenarios:\[\.\.\.observed\]\}\)/);
  assert.match(route, /asset\.type==="plant"&&!plantReady[\s\S]*?PLANT_TEST_REQUIRED/);
  assert.match(route, /isPlantTestRecordValidFor\(asset\.plantTestProfile\?\.testRecord,asset\)/);
  assert.doesNotMatch(route, /createPlantTestRecord\(\{asset,sessionId:activeSession\.id,observedScenarios:body\./);
  assert.match(arena, /studioTestSession:sessionId/);
  assert.match(arena, /operation: "record-test-scenario", sessionId, scenario, detail: data\.detail/);
  assert.match(arena, /operation === "record-test" \? \{ sessionId \} : \{\}/);
  assert.match(arena, /isPlantTestRecordValidFor\(plantTestProfile\.testRecord, asset\)/);
});


test("plant test evidence requires successful engine execution and release fails closed when the registry is missing", async () => {
  const route = await read("../app/api/studio/assets/route.js");
  const release = await read("../app/api/studio/release-center/route.js");
  const battle = await read("../game/scenes/BattleScene.js");
  assert.ok(route.includes("body.detail?.played!==true"));
  assert.ok(release.includes('error.status===404') && release.includes("PLANT_TEST_REGISTRY_MISSING"));
  assert.ok(release.includes("if(typeof registryContent!==\"string\"||!registryContent.trim())") && release.includes("PLANT_TEST_REGISTRY_UNREADABLE"));
  assert.match(release, /readGitHubFileContent[\s\S]*?\/git\/blobs\//);
  assert.match(release, /encodeURIComponent\(ref\)/);
  assert.ok(battle.includes('recordStudioTestEvent("spawn", "plant", { played: Boolean(view.active) })'));
  assert.ok(battle.includes('if (played) this.recordStudioTestEvent("idle"'));
  assert.ok(battle.includes('if (!played) return false;'));
  assert.ok(battle.includes('recordStudioTestEvent("hit", "plant", { played: true })'));
  assert.ok(battle.includes('} else return false;'));
  assert.ok(battle.includes('recordStudioTestEvent("death", "plant", { played: true })'));
});
