import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("the uploaded wood frame is loaded and used by a dedicated inventory control", () => {
  assert.match(scene, /inventory-wood-frame", "\/assets\/items\/ui\/ui-inventory-wood-fram\.png"/);
  const hud = readFileSync(new URL("../game/scenes/BattleHudButtons.js", import.meta.url), "utf8");
  assert.match(hud, /function createInventoryControl\(\)/);
  assert.match(hud, /this\.add\.container\(920, 27\)\.setDepth\(52\)/);
  assert.match(scene, /this\.add\.image\(0, 0, "inventory-wood-frame"\)\.setDisplaySize\(570, 620\)/);
  assert.match(scene, /const sheet = Boolean\(plant\.studioPlant\?\.spriteSheet && plant\.studioPlant\.frameCount > 1\)/);
  assert.match(scene, /this\.add\.sprite\(x, y - 12, plant\.image, 0\)/);
});

test("battle menu hit target is positioned by the centralized layout without built-in artwork",()=>{
  const hud = readFileSync(new URL("../game/scenes/BattleHudButtons.js", import.meta.url), "utf8");
  assert.match(scene, /createBattleHudButtons\(this,\s*translate\)/);
  assert.match(hud, /BATTLE_HUD_BUTTONS/);
  for (const key of ["pauseControl", "settingsControl", "speedControl", "collectionMenuControl", "inventoryControl", "quickPlantsButton", "quickAdventuresButton", "quickMonstersButton"]) {
    assert.match(hud, new RegExp(`key: "${key}"`));
  }
  assert.match(hud, /BATTLE_HUD_BUTTON_X = 1060/);
  assert.match(hud, /function createBattleMenuControl\(\)/);
  assert.match(hud, /function openBattleMenu\(\)/);
  assert.match(hud, /const hit = this\.add\.zone\(0, 0, 76, 76\)/);
  assert.doesNotMatch(hud, /const audioBadge = this\.add\.circle/);
  assert.doesNotMatch(hud, /const ring = this\.add\.circle/);
  assert.match(hud, /scene\.createBattleMenuControl\(\)/);
});
test("inventory shows saved plant unlocks, seed-bar membership, field counts, and live resources", () => {
  assert.match(scene, /const catalog = \(this\.studioPlants \|\| \[\]\)\.map\(\(asset\) =>/);
  assert.match(scene, /farmVsMonsters\.selectedPlants\.stage\./);
  assert.match(scene, /this\.plants\.filter\(\(item\) => item\.alive && item\.type === plant\.id\)/);
  assert.match(scene, /this\.coins\.toLocaleString\(\)/);
  assert.match(scene, /this\.totalDefeatedMonsters/);
});

test("opening inventory pauses the battle and prevents clicks from reaching battlefield planting", () => {
  assert.match(scene, /this\.gameOver \|\| this\.isPaused \|\| this\.collectionMenuOpen \|\| this\.inventoryOpen/);
  assert.match(scene, /this\.gameOver \|\| this\.storySequenceActive \|\| this\.inventoryOpen/);
  assert.match(scene, /this\.collectionMenuOpen \|\|\r?\n\s*this\.inventoryOpen \|\|/);
  assert.match(scene, /closeInventory\(\)/);
});

test("inventory is a read-only collection view and does not invent item purchase or consumption", () => {
  const inventoryStart = scene.indexOf("  openInventory() {");
  const inventoryEnd = scene.indexOf("  openSettingsMenu() {", inventoryStart);
  assert.ok(inventoryStart >= 0 && inventoryEnd > inventoryStart);
  const inventoryCode = scene.slice(inventoryStart, inventoryEnd);
  assert.doesNotMatch(inventoryCode, /purchasePlant\(|saveCoins\(|this\.coins\s*[-+]=|unlockPlantReward\(/);
});

test("battle plant cards contain no decorative frame or badge, only sprite, values and interaction",()=>{
  assert.doesNotMatch(scene, /seed-card-frame|cardArtworkKey|seedFrame|cardGlass|costBadge|cooldownOverlay|frameArtwork/);
  assert.match(scene, /card\.add\(\[panel, icon, cost, cooldownLabel\]\)/);
  assert.match(scene, /const cost = this\.add\.text/);
  assert.match(scene, /const cooldownLabel = this\.add\.text/);
  assert.match(scene, /panel\.on\("pointerdown"/);
});
test("collection-only locked seed artwork remains separate from battle card rendering",()=>{
  assert.match(scene, /!unlocked && this\.textures\.exists\("seed-card-locked"\)/);
  assert.doesNotMatch(scene, /this\.load\.image\("seed-card-locked"/);
});
test("the battle seed bar renders only equipped plant cards without empty placeholder cards", () => {
  assert.doesNotMatch(scene, /seed-slot-empty/);
  assert.doesNotMatch(scene, /packetSlotCount/);
  assert.doesNotMatch(scene, /Empty slots remain visible/);
  assert.match(scene, /plantOptions\.filter\(\(plant\) => selectedTypes\.includes\(plant\.type\)\)/);
});


test("battlefield fallback does not paint a full-screen green background wash", () => {
  const drawField = scene.match(/drawField\(\)\s*\{([\s\S]*?)\r?\n  \}\r?\n\r?\n  createFarmBackground/);
  assert.ok(drawField, "drawField implementation exists");
  assert.doesNotMatch(drawField[1], /fillGradientStyle\(0xb9d98a|fillRect\(0, 0, 1120, 680\)/);
  assert.match(drawField[1], /fillRoundedRect\(185, 115, 690, 500/);
});


test("battle HUD installs stable named scene methods without relying on minifier-sensitive Function.name", () => {
  const hud = readFileSync(new URL("../game/scenes/BattleHudButtons.js", import.meta.url), "utf8");
  assert.match(hud, /const methods = \{[\s\S]*?createAudioControls,[\s\S]*?createQuickCollectionButtons[\s\S]*?\};/);
  assert.match(hud, /for \(const \[name, method\] of Object\.entries\(methods\)\)\s*\{\s*scene\[name\] = method\.bind\(scene\);/);
  assert.doesNotMatch(hud, /scene\[method\.name\]/);
  assert.match(hud, /scene\.createAudioControls\(\)/);
});

test("sprite-sheet frame registration does not request missing Phaser frames", () => {
  assert.match(scene, /const existing = texture\.has\(name\) \? texture\.get\(name\) : null/);
});
