import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createStudioMonsterProfile } from "../game/studio/monsterProfiles.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const studioPage = readFileSync(path.join(root, "app/studio/page.js"), "utf8");
const assetsRoute = readFileSync(path.join(root, "app/api/studio/assets/route.js"), "utf8");
const battleScene = readFileSync(path.join(root, "game/scenes/BattleScene.js"), "utf8");
const detailsPage = readFileSync(path.join(root, "app/studio/assets/[id]/page.js"), "utf8");
const sourceSyncScript = readFileSync(path.join(root, "scripts/sync-studio-source-assets.mjs"), "utf8");
const catalogRecords = readFileSync(path.join(root, "game/studio/catalogRecords.mjs"), "utf8");

test("new Studio monsters use the supported standard combat baseline", () => {
  assert.ok(studioPage.includes('function defaultStudioMonsterProfile(){return {baseArchetype:"standard"'));
  assert.equal(createStudioMonsterProfile().baseArchetype, "standard");
  assert.equal(createStudioMonsterProfile({ baseArchetype: "generic" }).baseArchetype, "standard");
});

test("Studio monster profiles are saved and source sync exports tested monsters to the game catalog", () => {
  assert.match(studioPage, /studio-monster-settings/);
  assert.match(studioPage, /خصائص الوحش وسلوكه في المعركة/);
  assert.match(studioPage, /monsterProfile:JSON\.stringify\(monsterProfile\)/);
  assert.match(studioPage, /اختبار الوحش داخل اللعبة/);
  assert.doesNotMatch(studioPage, /نشر الوحش الآن/);
  assert.match(assetsRoute, /createStudioMonsterProfile/);
  assert.match(assetsRoute, /catalog==="testing-monsters"/);
  assert.match(assetsRoute, /PUBLISHED_MONSTER_CATALOG_PATH/);
  assert.match(sourceSyncScript, /monster: \{ path: "web\/public\/assets\/studio-monster-catalog\.json", key: "monsters" \}/);
  assert.match(sourceSyncScript, /createStudioCatalogRecord/);
  assert.match(catalogRecords, /monsterProfile: asset\.monsterProfile/);
  assert.doesNotMatch(assetsRoute, /beginProductionRelease\(token,id,"publish"/);
});

test("Phaser loads Studio monster catalogs and uses saved profiles for real wave spawns", () => {
  assert.match(battleScene, /studio-published-monster-catalog/);
  assert.match(battleScene, /studio-test-monster-catalog/);
  assert.match(battleScene, /this\.stageMonsterEntries = \(this\.stageEncounterConfig\?\.monsters \|\| \[\]\)\.filter/);
  assert.match(battleScene, /getStageMonsterEntry/);
  assert.match(battleScene, /if \(!stageEntry\)/);
  assert.match(battleScene, /const studioMonster = this\.studioMonstersById\?\.\[stageEntry\.id\] \|\| null/);
  assert.match(battleScene, /resolveStudioMonsterRuntimeProfile/);
  assert.match(battleScene, /customMonsterTexture/);
  assert.match(battleScene, /studioMonster,/);
  assert.match(battleScene, /selectWeightedStudioMonster/);
  assert.doesNotMatch(battleScene, /createMonster01Animations|monster01AnimationsReady/);
});

test("Unified asset details show the monster combat and animation profiles", () => {
  assert.match(detailsPage, /asset\.monsterProfile/);
  assert.match(detailsPage, /asset\.type === "monster"/);
  assert.match(detailsPage, /asset\.animationProfile/);
});
