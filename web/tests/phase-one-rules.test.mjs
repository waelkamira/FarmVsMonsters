import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { selectLaneBlocker } from "../game/rules/combatSimulation.mjs";
import { PHASE_ONE_MONSTERS, PHASE_ONE_REWARDS, getMonsterIncomingDamageMultiplier } from "../game/rules/phaseOneCombatContract.mjs";
import { dirname, resolve } from "node:path";
import {
  INITIAL_ENERGY,
  MAX_ENERGY,
  MONSTER_KILL_COIN_REWARD,
  ENERGY_PICKUP_TTL_MS,
  PROGRESSION_STORAGE_KEY,
  normalizeCoins,
  loadSavedCoins,
  saveCoins,
  collectEnergy,
  isWaveComplete,
  isPhaseOneVictory,
  purchasePlant,
  CAMPAIGN_PROGRESS_KEY,
  CAMPAIGN_STAGE_COUNT,
  loadUnlockedStage,
  unlockNextStage
} from "../game/rules/phaseOneRules.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const scene = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
const soundAssets = JSON.parse(readFileSync(resolve(here, "../game/data/sound-assets.json"), "utf8"));
const pauseScene = readFileSync(resolve(here, "../game/scenes/PauseScene.js"), "utf8");
const guide = readFileSync(resolve(here, "../app/how-to-play/page.js"), "utf8");
const gamePage = readFileSync(resolve(here, "../app/game/page.js"), "utf8");
const homePage = readFileSync(resolve(here, "../app/page.js"), "utf8");
const roadmap = readFileSync(resolve(here, "../../Documentation/GAME_DEVELOPMENT_ROADMAP.md"), "utf8");

test("CC0 Kenney sound assets are bundled locally and mapped to gameplay events", () => {
  assert.equal(soundAssets.license, "CC0-1.0");
  assert.equal(soundAssets.creator, "Kenney");
  assert.ok(soundAssets.assets.length >= 10);
  assert.equal(soundAssets.assets.find((asset) => asset.key === "sfx-monster-jump").sourcePack, "512 Sound Effects (8-bit style)");
  for (const asset of soundAssets.assets) {
    assert.ok(asset.key.startsWith("sfx-"));
    assert.ok(asset.path.startsWith("/assets/audio/sfx/"));
    assert.ok(existsSync(resolve(here, "../public", asset.path.slice(1))), `missing sound file: ${asset.path}`);
    assert.ok(
      asset.sourceUrl.startsWith("https://kenney.nl/assets/") ||
      asset.sourceUrl === "https://opengameart.org/content/512-sound-effects-8-bit-style"
    );
  }
  assert.match(scene, /for \(const asset of soundAssets\.assets\) \{\s*this\.load\.audio\(asset\.key, asset\.path\);/);
  assert.match(scene, /this\.sound\.play\(key, \{[\s\S]*volume: PhaserMath\.Clamp\(volume \/ 100, 0, 1\),[\s\S]*rate: PhaserMath\.FloatBetween\(0\.9, 1\.1\)/);
  assert.match(scene, /playFarmerFootsteps\(dt\)/);
  assert.match(scene, /playMonsterJumpSound\(\)/);
  assert.match(scene, /playSfx\("sfx-monster-jump"/);
  assert.match(scene, /playMonsterLandSound\(\)/);
  assert.match(scene, /playMonsterBiteSound\(\)/);
  assert.match(scene, /playMonsterHitSound\(\)/);
  assert.match(scene, /playMonsterDefeatSound\(\)/);
  assert.match(scene, /playCoinRewardSound\(\)/);
  assert.match(scene, /playThornImpactSound\(\)/);
  assert.match(scene, /playVictoryMusic\(\) \{\s*this\.playSfx\("sfx-victory"/);
  assert.match(scene, /playDefeatMusic\(\) \{\s*this\.playSfx\("sfx-defeat"/);
});

test("global energy and reward values are centralized without built-in plant defaults", () => {
  assert.equal(INITIAL_ENERGY, 150);
  assert.equal(MAX_ENERGY, 300);
  assert.equal(MONSTER_KILL_COIN_REWARD, 8);
  assert.equal(ENERGY_PICKUP_TTL_MS, 12_000);
});


test("client-controlled storage cannot create or restore an authoritative coin balance", () => {
  const values = new Map([[PROGRESSION_STORAGE_KEY, JSON.stringify({ version: 1, coins: 999999 })]]);
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); }
  };
  assert.equal(loadSavedCoins(storage), 0);
  assert.equal(saveCoins(storage, 24), false);
  assert.equal(loadSavedCoins(storage), 0);
  assert.equal(normalizeCoins(-1), 0);
  assert.equal(normalizeCoins(1.5), 0);
  assert.equal(normalizeCoins(Number.MAX_SAFE_INTEGER + 1), 0);
});

test("coin progression rejects malformed, outdated, and inaccessible storage", () => {
  const malformed = { getItem() { return "{not-json"; } };
  const outdated = { getItem() { return JSON.stringify({ version: 0, coins: 900 }); } };
  const inaccessible = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(loadSavedCoins(malformed), 0);
  assert.equal(loadSavedCoins(outdated), 0);
  assert.equal(loadSavedCoins(inaccessible), 0);
  assert.equal(saveCoins(inaccessible, 8), false);
  assert.equal(saveCoins(null, 8), false);
});


test("plant purchase deducts the exact approved price and unlocks once", () => {
  const result = purchasePlant({ coins: 80, plantId: "pea-shooter", price: 60, unlockedPlantIds: ["pineapple", "mushroom"] });
  assert.deepEqual(result, {
    ok: true,
    reason: "purchased",
    coins: 20,
    unlockedPlantIds: ["pineapple", "mushroom", "pea-shooter"]
  });
});

test("plant purchase rejects missing prices, invalid values, duplicates, and insufficient funds without charging", () => {
  const base = { coins: 40, plantId: "ice-bloom", unlockedPlantIds: ["pineapple"] };
  assert.equal(purchasePlant(base).reason, "invalid-price");
  assert.equal(purchasePlant({ ...base, price: 0 }).reason, "invalid-price");
  assert.equal(purchasePlant({ ...base, price: 1.5 }).reason, "invalid-price");
  assert.equal(purchasePlant({ ...base, price: 50 }).reason, "insufficient-coins");
  assert.equal(purchasePlant({ ...base, price: 20, unlockedPlantIds: ["pineapple", "ice-bloom"] }).reason, "already-unlocked");
  assert.equal(purchasePlant({ ...base, plantId: "  ", price: 20 }).reason, "invalid-plant");
  assert.equal(purchasePlant({ ...base, unlockedPlantIds: null, price: 20 }).reason, "invalid-unlocks");
  const unchanged = purchasePlant({ ...base, price: 50 });
  assert.equal(unchanged.coins, 40);
  assert.deepEqual(unchanged.unlockedPlantIds, ["pineapple"]);
});

test("energy collection never exceeds 300 and never grants negative energy", () => {
  assert.deepEqual(collectEnergy(100, 15), { energy: 115, collected: 15 });
  assert.deepEqual(collectEnergy(299, 15), { energy: 300, collected: 1 });
  assert.deepEqual(collectEnergy(300, 15), { energy: 300, collected: 0 });
  assert.deepEqual(collectEnergy(120, -20), { energy: 120, collected: 0 });
  assert.deepEqual(collectEnergy(-10, 15), { energy: 15, collected: 15 });
  assert.deepEqual(collectEnergy(400, 15), { energy: 300, collected: 0 });
});

test("Studio-authored blocker profiles stop monsters and energy pickups expire", () => {
  assert.match(scene, /livingPlantCount\(\) \{ return this\.plants\.filter\(\(p\) => p\.alive && \(p\.studioPlant\?\.combat\?\.mode === "blocker"/);
  assert.match(scene, /if \(studioProfile\.mode === "blocker" \|\| studioProfile\.blocksMonsters === true\) this\.hasPlantedDefender = true/);
  assert.match(scene, /this\.hasPlantedDefender && this\.livingPlantCount\(\) === 0/);
  assert.match(scene, /this\.time\.delayedCall\(ENERGY_PICKUP_TTL_MS/);
});

test("Studio energy production creates an authored collectible; the energy cap is applied at pickup", () => {
  const energyStart = scene.indexOf("spawnStudioEnergy(plant, amount) {");
  const production = scene.slice(energyStart, scene.indexOf("fireThorn(plant", energyStart));
  assert.match(production, /this\.energyPickups\.push\(token\)/);
  assert.match(production, /collectEnergy\(this\.energy, amount\)/);
  assert.match(production, /recordCombatEvent\("energy_spawned"/);
  assert.doesNotMatch(production, /MUSHROOM_CONFIG/);
});

test("energy HUD and field guide are independent of retired plant assets and rosters", () => {
  assert.match(scene, /this\.energyValueText = this\.add\.text/);
  assert.match(scene, /createBattleHudButtons|this\.energyValueText|energyHud/);
  assert.doesNotMatch(scene, /mushroomBank|mushroom-character|mushroom-card|hud-currency-frame|mushroomAssetFailed|optionalPlantAssetFailures/);
  assert.match(guide, /plant and monster roster and wave timing are configured in Studio/);
  assert.doesNotMatch(guide, /PHASE_ONE_WAVE_SIZES|Energy Mushroom|Pumpkin|Pineapple|Hazelnut|Mango|Snow Thrower|Monster 01|mushroom/i);
});

test("battle collection and inventory content comes only from Studio catalogs", () => {
  const collectionStart = scene.indexOf("  renderCollectionMenu() {");
  const collectionEnd = scene.indexOf("  openInventory() {", collectionStart);
  const collection = scene.slice(collectionStart, collectionEnd);
  const inventoryStart = scene.indexOf("  renderInventory() {");
  const inventoryEnd = scene.indexOf("  openSettingsMenu() {", inventoryStart);
  const inventory = scene.slice(inventoryStart, inventoryEnd);
  assert.match(collection, /this\.studioPlants/);
  assert.match(collection, /this\.studioMonsters/);
  assert.doesNotMatch(collection, /Energy Mushroom|Monster 01|Pumpkin Guard|Hazelnut Level 1/);
  assert.match(inventory, /const catalog = \(this\.studioPlants \|\| \[\]\)/);
  assert.doesNotMatch(scene, /this\.inventorySelectedPlant = "mushroom"/);
});

test("plant rendering and projectile creation have no built-in plant implementation branches", () => {
  const draw = scene.slice(scene.indexOf("  drawCatalogPlant("), scene.indexOf("  updatePlantIdleMotion("));
  const thrower = scene.slice(scene.indexOf("  fireThorn(plant, target) {"), scene.indexOf("  effectIdsForPlantType(type) {"));
  assert.match(draw, /drawStudioCatalogPlant/);
  assert.doesNotMatch(draw + thrower, /mushroom|pumpkin|pineapple|hazelnut|mango|snow-thrower|PINEAPPLE_CONFIG|MUSHROOM_CONFIG/);
});

test("only Studio-authored defensive profiles are selected as monster blockers by the unified engine", () => {
  const updateUnified = scene.slice(scene.indexOf("  updateUnifiedCombatMonster(monster"), scene.indexOf("  updateMonsters(dt, delta) {"));
  assert.match(updateUnified, /profile\.targeting\?\.blockersOnly === false/);
  assert.match(updateUnified, /plant\.studioPlant\?\.combat\?\.mode === "blocker"/);
  assert.match(updateUnified, /plant\.studioPlant\?\.combat\?\.blocksMonsters === true/);
  const guard = { type: "studio-guard", row: 1, alive: true, studioPlant: { combat: { mode: "blocker" } } };
  assert.equal(selectLaneBlocker({
    plants: [{ plant: guard, localX: -1 }],
    row: 1, monsterLocalX: 0
  }), guard);
  for (const mode of ["energy", "projectile", "contact"]) {
    assert.equal(selectLaneBlocker({
      plants: [{ plant: { type: "studio-" + mode, row: 1, alive: true, studioPlant: { combat: { mode } } }, localX: -1 }],
      row: 1, monsterLocalX: 0
    }), null);
  }
});

test("the unified monster engine ends the run when an unblocked monster crosses the final line", () => {
  const updateUnified = scene.slice(scene.indexOf("  updateUnifiedCombatMonster(monster"), scene.indexOf("  updateMonsters(dt, delta) {"));
  assert.match(updateUnified, /if \(!isCharmed && !target && !monster\.testArenaSuppressAttacks &&\s*monster\.localX <= this\.homeLocalX\)\s*\{\s*this\.endGame\(false\);\s*return;/);
  assert.doesNotMatch(updateUnified, /houseHealth\s*=\s*Math\.max/);
});

test("uprooting a plant does not switch the stationary farmer to an action animation", () => {
  const uproot = scene.slice(scene.indexOf("  uprootPlant(plant) {"), scene.indexOf("  destroyPlant(plant) {"));
  assert.doesNotMatch(uproot, /playFarmerAction|setFarmerAnimation|farmer-uproot/);
  assert.match(uproot, /this\.playUprootSound\(\)/);
});

test("a farmhouse defeat aborts the rest of the current simulation frame", () => {
  const update = scene.slice(scene.indexOf("  update(_time, delta) {"), scene.indexOf("  showWaveAnnouncement(wave) {"));
  assert.match(update, /this\.updateMonsters\(dt, deltaMs\);\s*if \(this\.gameOver\) return;[\s\S]*?this\.updateDepthSorting\(\);/);
});

test("terminal results clean up pending Studio energy pickups and their expiry timers", () => {
  const create = scene.slice(scene.indexOf("  create() {"), scene.indexOf("  drawField() {"));
  const energyStart = scene.indexOf("  spawnStudioEnergy(plant, amount) {");
  const production = scene.slice(energyStart, scene.indexOf("  fireThorn(plant", energyStart));
  const endGame = scene.slice(scene.indexOf("  endGame(won) {"), scene.indexOf("  createGameOverButton("));
  assert.match(create, /this\.energyPickups = \[\]/);
  assert.match(production, /this\.energyPickups\.push\(token\)/);
  assert.match(production, /this\.energyPickups = this\.energyPickups\.filter\(\(pickup\) => pickup !== token\)/);
  assert.match(endGame, /token\.expiryTimer\.remove\(false\)/);
  assert.match(endGame, /this\.tweens\.killTweensOf\(token\)/);
  assert.match(endGame, /this\.energyPickups = \[\]/);
});

test("monster artwork is provided by Studio without a Monster 01 asset fallback", () => {
  assert.equal(scene.includes("/assets/characters/monsters/01/01.png"), false);
  assert.ok(scene.includes("studioMonster.flipX"));
  for (const retiredId of [String.fromCharCode(104,121,101,110,97), String.fromCharCode(99,97,118,101,45,98,114,117,116,101), String.fromCharCode(100,117,115,116,45,115,107,105,116,116,101,114), String.fromCharCode(115,116,111,110,101,104,105,100,101), String.fromCharCode(97,108,112,104,97,45,98,114,117,116,101)]) assert.equal(scene.includes(retiredId), false);
});

test("shared monster profiles cover only implemented archetypes", () => {
  assert.ok(PHASE_ONE_MONSTERS.standard);
  assert.deepEqual(Object.keys(PHASE_ONE_MONSTERS), ["standard","tank","fast","ranged","armored","boss"]);
  assert.equal(getMonsterIncomingDamageMultiplier(), 1);
});

test("requestPlant uses only Studio-authored plant combat profiles", () => {
  const requestPlant = scene.slice(scene.indexOf("requestPlant(col, row) {"), scene.indexOf("updatePlantingMovement(dt) {"));
  assert.ok(requestPlant.includes("const studioPlant = this.studioPlantsByType?.[this.selectedPlant]"));
  assert.ok(requestPlant.includes("const plantConfig = studioPlant ?"));
  assert.ok(requestPlant.includes("studioPlant.combat?.energyCost"));
  assert.doesNotMatch(requestPlant, /plantConfigs/);
});

test("the clean-slate battle entry does not advertise retired built-in plant content", () => {
  assert.doesNotMatch(gamePage, /Gather mushroom energy/i);
  assert.ok(scene.includes("studioMonster.flipX"));
  assert.match(scene, /queueStudioCharacterTexture\(entry, monsterTextureKey\)/);
  assert.equal(scene.includes("/assets/characters/monsters/01/01.png"), false);
});


test("browser storage and client victory claims cannot unlock campaign stages", () => {
  const values = new Map([[CAMPAIGN_PROGRESS_KEY, JSON.stringify({ version: 1, unlockedStage: 10, completedStages: [1,2,3,4,5,6,7,8,9] })]]);
  const storage = {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value)
  };
  assert.equal(loadUnlockedStage(storage), 1);
  assert.equal(unlockNextStage(storage, 1), false);
  assert.equal(loadUnlockedStage(storage), 1);
  assert.equal(unlockNextStage(storage, CAMPAIGN_STAGE_COUNT), false);
  assert.equal(loadUnlockedStage(storage), 1);
});

test("campaign progression safely falls back to stage one for corrupt or unavailable storage", () => {
  assert.equal(loadUnlockedStage(null), 1);
  assert.equal(loadUnlockedStage({ getItem: () => "not-json" }), 1);
  assert.equal(loadUnlockedStage({ getItem: () => JSON.stringify({ version: 9, unlockedStage: 8 }) }), 1);
  assert.equal(loadUnlockedStage({ getItem: () => JSON.stringify({ version: 1, unlockedStage: 999 }) }), 1);
  assert.equal(unlockNextStage({ getItem: () => null, setItem: () => { throw new Error("quota"); } }, 1), false);
});

test("campaign map dynamically lists published worlds and keeps player progression separate", () => {
  const stagePage = readFileSync(resolve(here, "../app/stages/page.js"), "utf8");
  const campaign = readFileSync(resolve(here, "../game/data/campaignWorldMap.mjs"), "utf8");
  assert.match(stagePage, /getPublishedCampaignStages\(config\)/);
  assert.match(stagePage, /published && id <= unlockedStage/);
  assert.match(stagePage, /router\.push\("\/stage\/" \+ id\)/);
  assert.match(campaign, /CAMPAIGN_WORLD_NODES/);
  assert.match(campaign, /stage\?\.published === true/);
  assert.match(stagePage, /loadUnlockedStage\(window\.localStorage\)/);
  assert.match(scene, /won = Boolean\(won\)/);
  assert.doesNotMatch(scene, /unlockNextStage\(window\.localStorage/);
});


test("wave transitions use only configured Studio groups and never restore a built-in schedule", () => {
  const create = scene.slice(scene.indexOf("  create() {"), scene.indexOf("  drawField() {"));
  const update = scene.slice(scene.indexOf("  update(_time, delta) {"), scene.indexOf("  showWaveAnnouncement(wave) {"));
  const progress = scene.slice(scene.indexOf("  checkWaveProgress() {"), scene.indexOf("  playVictoryMusic() {"));
  assert.match(create, /this\.waveIntermissionMs = 0/);
  assert.match(create, /this\.wave = findNextConfiguredMonsterWave\(this\.stageMonsterEntries, 1, this\.stageWaveCount\)/);
  assert.match(update, /resolveStageMonsterGroupSpawnStep\(/);
  assert.doesNotMatch(update, /resolveWaveSpawnStep|spawnTimer|firstMonsterSpawnDelayMs|nextWaveSpawnDelayMs/);
  assert.match(progress, /findNextConfiguredMonsterWave\(this\.stageMonsterEntries, this\.wave \+ 1, this\.totalWaves\)/);
  assert.match(progress, /if \(!nextConfiguredWave\) \{\s*this\.endGame\(true\)/);
  assert.match(progress, /this\.waveIntermissionMs = PHASE_ONE_TIMING\.waveIntermissionMs/);
  assert.doesNotMatch(progress, /nextWaveSpawnDelayMs/);
  assert.doesNotMatch(scene, /PHASE_ONE_WAVE_SIZES|PHASE_ONE_TOTAL_MONSTERS|resolveWaveSpawnStep|spawnTimer/);
  assert.match(scene, /stageMonsterRosterConfigured = true/);
  assert.match(scene, /if \(this\.gameOver \|\| this\.isPaused \|\| this\.collectionMenuOpen \|\| this\.inventoryOpen\) return/);
});


test("stage two intro checks publication and restores signed-in cloud progress before redirecting", () => {
  const stageTwoPage = readFileSync(resolve(here, "../app/stage/2/page.js"), "utf8");
  assert.match(stageTwoPage, /getPlayerSession, readLocalPlayerProgress, restoreOrInitializeCloudProgress/);
  assert.match(stageTwoPage, /let unlocked = readLocalPlayerProgress\(\)\.unlockedStage/);
  assert.match(stageTwoPage, /getPlayerSession\(\)\.catch/);
  assert.match(stageTwoPage, /await restoreOrInitializeCloudProgress\(\)/);
  assert.match(stageTwoPage, /progress\?\.progress\?\.unlockedStage/);
  assert.match(stageTwoPage, /published !== true/);
  assert.match(stageTwoPage, /if \(unlocked >= 2\)/);
  assert.match(stageTwoPage, /router\.replace\("\/stages"\)/);
  assert.match(stageTwoPage, /return \(\) => \{\s*active = false;/);
  assert.match(stageTwoPage, /Choose Plants & Begin|اختر النباتات وابدأ/);
});


test("stage plant selection honors local unlock progress for signed-out players", () => {
  const selectionPage = readFileSync(resolve(here, "../app/stage/1/select/page.js"), "utf8");
  assert.match(selectionPage, /getPlayerSession, readLocalPlayerProgress, restoreOrInitializeCloudProgress/);
  assert.match(selectionPage, /let unlockedStage = readLocalPlayerProgress\(\)\.unlockedStage/);
});

test("farmer planting waits for its own animation completion before returning to the saved start position", () => {
  const action = scene.slice(scene.indexOf("  playFarmerAction(key"), scene.indexOf("  createStoryFarmerAnimations()"));
  const plantingStart = scene.indexOf("  plantSelected(col, row, type, returnPosition = null) {");
  const plantingEnd = scene.indexOf("  playPlantingArrivalEffect(", plantingStart);
  const planting = scene.slice(plantingStart, plantingEnd);
  assert.match(action, /once\("animationcomplete-" \+ key/);
  assert.match(action, /if \(typeof onComplete === "function"\) onComplete\(\)/);
  assert.match(planting, /this\.playFarmerAction\("farmer-plant", beginReturnSprint\)/);
  assert.match(planting, /this\.returnTarget = \{ x: safePosition\.x, y: safePosition\.y, facing: safePosition\.facing \}/);
  assert.doesNotMatch(planting, /once\("animationcomplete", \(animation\)/);
});
