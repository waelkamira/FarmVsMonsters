import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { selectLaneBlocker } from "../game/rules/combatSimulation.mjs";
import { PHASE_ONE_MONSTERS, PHASE_ONE_REWARDS, getMonsterIncomingDamageMultiplier } from "../game/rules/phaseOneCombatContract.mjs";
import { dirname, resolve } from "node:path";
import {
  PHASE_ONE_WAVE_SIZES,
  PHASE_ONE_TOTAL_MONSTERS,
  ordinaryMonsterCountForStage,
  INITIAL_ENERGY,
  MAX_ENERGY,
  MONSTER_KILL_COIN_REWARD,
  MUSHROOM_PICKUP_TTL_MS,
  PROGRESSION_STORAGE_KEY,
  normalizeCoins,
  loadSavedCoins,
  saveCoins,
  PUMPKIN_CONFIG,
  MUSHROOM_CONFIG,
  collectEnergy,
  isWaveComplete,
  isPhaseOneVictory,
  monsterArchetypeFor,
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

test("five Phase 1 waves are gently increasing and total exactly 30 ordinary monsters", () => {
  assert.deepEqual(PHASE_ONE_WAVE_SIZES, [3, 5, 6, 7, 9]);
  assert.equal(PHASE_ONE_TOTAL_MONSTERS, 30);
  assert.ok(PHASE_ONE_WAVE_SIZES.every((count, index) => index === 0 || count > PHASE_ONE_WAVE_SIZES[index - 1]));
});

test("campaign stage counts increase by one ordinary monster per stage", () => {
  assert.deepEqual(Array.from({ length: 10 }, (_, i) => ordinaryMonsterCountForStage(i + 1)), [30,31,32,33,34,35,36,37,38,39]);
  assert.equal(ordinaryMonsterCountForStage(0), 0);
  assert.equal(ordinaryMonsterCountForStage(11), 0);
});

test("initial energy, plant costs, HP and mushroom production are centralized", () => {
  assert.equal(INITIAL_ENERGY, 150);
  assert.equal(MAX_ENERGY, 300);
  assert.equal(MONSTER_KILL_COIN_REWARD, 8);
  assert.deepEqual(
    { cost: PUMPKIN_CONFIG.cost, hp: PUMPKIN_CONFIG.hp },
    { cost: 75, hp: 520 }
  );
  assert.deepEqual(
    { cost: MUSHROOM_CONFIG.cost, hp: MUSHROOM_CONFIG.hp, energy: MUSHROOM_CONFIG.energy, interval: MUSHROOM_CONFIG.productionInterval },
    { cost: 50, hp: 85, energy: 15, interval: 12_000 }
  );
  assert.equal(MUSHROOM_PICKUP_TTL_MS, 12_000);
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

test("pumpkin is the defensive blocker and mushroom pickups expire after 12 seconds", () => {
  assert.match(scene, /livingPlantCount\(\) \{ return this\.plants\.filter\(\(p\) => p\.alive && \(p\.studioPlant\?\.combat\?\.mode === "blocker"/);
  assert.match(scene, /if \(studioProfile\.mode === "blocker" \|\| studioProfile\.blocksMonsters === true\) this\.hasPlantedDefender = true/);
  assert.match(scene, /this\.hasPlantedDefender && this\.livingPlantCount\(\) === 0/);
  assert.match(scene, /this\.time\.delayedCall\(MUSHROOM_PICKUP_TTL_MS/);
});

test("Mushroom production always creates a full collectible; the energy cap is applied at pickup", () => {
  const mushroomStart = scene.indexOf("spawnMushroomEnergy(plant) {");
  const production = scene.slice(mushroomStart, scene.indexOf("fireThorn(plant", mushroomStart));
  assert.match(production, /const amount = MUSHROOM_CONFIG\.energy;/);
  assert.doesNotMatch(production, /Math\.min\(MUSHROOM_CONFIG\.energy, MAX_ENERGY - this\.energy\)/);
  assert.match(production, /collectEnergy\(this\.energy, amount\)/);
});

test("only plants marked as defensive blockers stop monsters in their lane", () => {
  const updateMonsters = scene.slice(scene.indexOf("  updateMonsters(dt, delta) {"), scene.indexOf("  updateProjectiles(dt) {"));
  assert.match(updateMonsters, /selectLaneBlocker\(/);
  for (const type of ["pumpkin"]) {
    assert.equal(selectLaneBlocker({
      plants: [{ plant: { type, row: 1, alive: true }, localX: -1 }],
      row: 1, monsterLocalX: 0
    }).type, type);
  }
  for (const type of ["mushroom", "hazelnut", "pineapple"]) {
    assert.equal(selectLaneBlocker({
      plants: [{ plant: { type, row: 1, alive: true }, localX: -1 }],
      row: 1, monsterLocalX: 0
    }), null);
  }
});

test("the first monster crossing the final line ends the game immediately", () => {
  const updateMonsters = scene.slice(scene.indexOf("  updateMonsters(dt, delta) {"), scene.indexOf("  updateProjectiles(dt) {"));
  assert.match(updateMonsters, /if \(!blocker && monster\.localX <= HOME_LOCAL_X \+ 34\) \{\s*\/\/ The first monster to cross the final line ends the run immediately\.[\s\S]*?this\.endGame\(false\);\s*return;/);
  assert.doesNotMatch(updateMonsters, /houseHealth\s*=\s*Math\.max/);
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

test("terminal results clean up pending Mushroom pickups and their expiry timers", () => {
  const create = scene.slice(scene.indexOf("  create() {"), scene.indexOf("  drawField() {"));
  const mushroomStart = scene.indexOf("  spawnMushroomEnergy(plant) {");
  const production = scene.slice(mushroomStart, scene.indexOf("  fireThorn(plant", mushroomStart));
  const endGame = scene.slice(scene.indexOf("  endGame(won) {"), scene.indexOf("  createGameOverButton("));
  assert.match(create, /this\.energyPickups = \[\]/);
  assert.match(production, /this\.energyPickups\.push\(token\)/);
  assert.match(production, /this\.energyPickups = this\.energyPickups\.filter\(\(pickup\) => pickup !== token\)/);
  assert.match(endGame, /token\.expiryTimer\.remove\(false\)/);
  assert.match(endGame, /this\.tweens\.killTweensOf\(token\)/);
  assert.match(endGame, /this\.energyPickups = \[\]/);
});

test("all ordinary waves use the single approved Monster 01 archetype", () => {
  for (let wave = 1; wave <= 5; wave += 1) for (let i = 0; i < 30; i += 1) assert.equal(monsterArchetypeFor(wave, i), "monster-01");
});

test("Monster 01 uses the approved single-image artwork without retired variant logic", () => {
  assert.match(scene, /\/assets\/characters\/monsters\/01\/01\.png/);
  for (const retiredId of [String.fromCharCode(104,121,101,110,97), String.fromCharCode(99,97,118,101,45,98,114,117,116,101), String.fromCharCode(100,117,115,116,45,115,107,105,116,116,101,114), String.fromCharCode(115,116,111,110,101,104,105,100,101), String.fromCharCode(97,108,112,104,97,45,98,114,117,116,101)]) assert.equal(scene.includes(retiredId), false);
});

test("the only implemented monster profile is Monster 01", () => {
  assert.ok(PHASE_ONE_MONSTERS["monster-01"]);
  assert.equal(Object.keys(PHASE_ONE_MONSTERS).length, 1);
  assert.equal(getMonsterIncomingDamageMultiplier(), 1);
});

test("requestPlant uses the imported centralized plant configs", () => {
  const requestPlant = scene.slice(scene.indexOf("requestPlant(col, row) {"), scene.indexOf("updatePlantingMovement(dt) {"));
  assert.match(requestPlant, /const plantConfigs = \{/);
  assert.doesNotMatch(requestPlant, /electric-mushroom|ELECTRIC_MUSHROOM_CONFIG/);
  assert.match(requestPlant, /const plantConfig = plantConfigs\[this\.selectedPlant\]/);
});

test("planting validates occupancy and energy before charging", () => {
  const requestPlant = scene.slice(scene.indexOf("requestPlant(col, row) {"), scene.indexOf("updatePlantingMovement(dt) {"));
  assert.match(requestPlant, /const existingPlant = this\.plants\.find\(\(plant\) => plant\.alive && plant\.col === col && plant\.row === row\)/);
  assert.match(requestPlant, /if \(this\.energy < plantConfig\.cost\)/);
  assert.match(scene, /resolvePlantPlacement\(/);
  assert.match(scene, /this\.totalPlantsPlanted \+= 1/);
});

test("monster defeat is guarded against duplicate kill counts and never grants client currency", () => {
  assert.match(scene, /if \(monster\.hp > 0 \|\| !monster\.alive\) return/);
  assert.match(scene, /monster\.alive = false/);
  assert.match(scene, /this\.totalDefeatedMonsters \+= 1/);
  assert.doesNotMatch(scene, /this\.coins \+= PHASE_ONE_REWARDS/);
  assert.match(scene, /Local combat is a playtest sandbox/);
});

test("a wave clears only after all scheduled monsters spawn and all living monsters die", () => {
  assert.equal(isWaveComplete(9, 10, 0), false);
  assert.equal(isWaveComplete(10, 10, 1), false);
  assert.equal(isWaveComplete(10, 10, 0), true);
  assert.equal(isWaveComplete(11, 10, 0), true);
});

test("victory is impossible before the final wave or before its last enemy is defeated", () => {
  assert.equal(isPhaseOneVictory(4, 5, 30, 30, 0), false);
  assert.equal(isPhaseOneVictory(5, 5, 29, 30, 0), false);
  assert.equal(isPhaseOneVictory(5, 5, 30, 30, 1), false);
  assert.equal(isPhaseOneVictory(5, 5, 30, 30, 0), true);
});

test("battle scene uses the shared pure rules rather than duplicate balancing constants", () => {
  assert.match(scene, /from "\.\.\/rules\/phaseOneRules\.mjs"/);
  assert.match(scene, /isPhaseOneVictory\(this\.wave, this\.totalWaves/);
  assert.match(scene, /resolveMonsterArchetype\(this\.wave, spawnIndex\)/);
  assert.match(scene, /collectEnergy\(this\.energy, amount\)/);
});

test("pause, terminal-state and retry guards remain present", () => {
  assert.match(scene, /if \(this\.gameOver \|\| this\.isPaused \|\| this\.collectionMenuOpen \|\| this\.inventoryOpen\) return/);
  assert.match(scene, /if \(this\.gameOver \|\| this\.isPaused \|\| !this\.scene\.isActive\(\)\) return/);
  assert.match(scene, /this\.scene\.restart\(\)/);
  assert.match(scene, /this\.stopBackgroundMusic\(\)/);
});

test("pause scene resumes, restarts and removes its keyboard listeners safely", () => {
  assert.match(pauseScene, /this\.scene\.resume\("BattleScene"\)/);
  assert.match(pauseScene, /battle\.resumeFromPause\(\)/);
  assert.match(pauseScene, /this\.scene\.start\("BattleScene"\)/);
  assert.match(pauseScene, /this\.input\.keyboard\.off\("keydown-ESC", this\.resumeBattle, this\)/);
  assert.match(pauseScene, /this\.input\.keyboard\.off\("keydown-P", this\.resumeBattle, this\)/);
  assert.match(scene, /this\.events\.once\("shutdown", \(\) => this\.input\.keyboard\.off\("keydown-P", this\.pauseGame, this\)\)/);
});

test("home menu restores authenticated cloud progress and keeps guest entry", () => {
  assert.match(homePage, /getPlayerSession\(\)/);
  assert.match(homePage, /restoreOrInitializeCloudProgress\(\)/);
  assert.match(homePage, /router\.push\("\/game"\)/);
});

test("player guidance and roadmap match the current Phase 1 balance", () => {
  assert.match(guide, /15-energy collectible every 12 seconds/);
  assert.match(gamePage, /Gather mushroom energy/);
  assert.match(scene, /this\.toggleCollectionMenu\(\)/);
  assert.match(scene, /this\.collectionMenuTab = "phases"/);
  assert.match(scene, /"treasure-cave-menu"/);
  assert.match(scene, /this\.playMonster01Animation\(monster, "monster-01-bite"\)/);
  for (const retiredId of [String.fromCharCode(104,121,101,110,97), String.fromCharCode(99,97,118,101,45,98,114,117,116,101), String.fromCharCode(100,117,115,116,45,115,107,105,116,116,101,114), String.fromCharCode(115,116,111,110,101,104,105,100,101), String.fromCharCode(97,108,112,104,97,45,98,114,117,116,101)]) assert.equal(scene.includes(retiredId), false);
  assert.match(roadmap, /Monster 01/);
  assert.doesNotMatch(roadmap, /25 collectible energy per Mushroom every 8 seconds/i);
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

test("stage selection reflects saved unlocks without linking unfinished stages into gameplay", () => {
  const stagePage = readFileSync(resolve(here, "../app/stages/page.js"), "utf8");
  assert.match(stagePage, /loadUnlockedStage\(window\.localStorage\)/);
  assert.match(stagePage, /unlockedStage >= 2/);
  assert.match(stagePage, /UNLOCKED · INTRO/);
  assert.match(stagePage, /href="\/stage\/1"/);
  assert.match(scene, /won = Boolean\(won\)/);
  assert.doesNotMatch(scene, /unlockNextStage\(window\.localStorage/);
});


test("wave transitions include a pausable five-second preparation window without changing wave sizes", () => {
  const create = scene.slice(scene.indexOf("  create() {"), scene.indexOf("  drawField() {"));
  const update = scene.slice(scene.indexOf("  update(_time, delta) {"), scene.indexOf("  showWaveAnnouncement(wave) {"));
  const progress = scene.slice(scene.indexOf("  checkWaveProgress() {"), scene.indexOf("  playVictoryMusic() {"));
  assert.match(create, /this\.waveIntermissionMs = 0/);
  assert.match(update, /resolveWaveSpawnStep\(/);
  assert.match(update, /this\.waveIntermissionMs = spawnStep\.intermissionMs/);
  assert.match(update, /if \(spawnStep\.shouldSpawn\)/);
  assert.match(update, /this\.spawnMonster\(this\.spawnedThisWave(?:,\s*stageEntry)?\)/);
  assert.match(progress, /this\.waveIntermissionMs = PHASE_ONE_TIMING\.waveIntermissionMs/);
  assert.match(progress, /PHASE_ONE_TIMING\.nextWaveSpawnDelayMs/);
  assert.deepEqual(PHASE_ONE_WAVE_SIZES, [3, 5, 6, 7, 9]);
  assert.match(scene, /if \(this\.gameOver \|\| this\.isPaused \|\| this\.collectionMenuOpen \|\| this\.inventoryOpen\) return/);
});


test("stage two intro restores signed-in cloud progress before redirecting", () => {
  const stageTwoPage = readFileSync(resolve(here, "../app/stage/2/page.js"), "utf8");
  assert.match(stageTwoPage, /getPlayerSession, restoreOrInitializeCloudProgress/);
  assert.match(stageTwoPage, /await getPlayerSession\(\)/);
  assert.match(stageTwoPage, /await restoreOrInitializeCloudProgress\(\)/);
  assert.match(stageTwoPage, /restored\?\.progress\?\.unlockedStage/);
  assert.match(stageTwoPage, /if \(unlocked >= 2\)/);
  assert.match(stageTwoPage, /router\.replace\("\/stages"\)/);
  assert.match(stageTwoPage, /return \(\) => \{\s*active = false;/);
  assert.match(stageTwoPage, /battle waves are still being developed|موجات القتال ما زال قيد التطوير/);
});
