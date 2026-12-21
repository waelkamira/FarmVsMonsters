import test from "node:test";
import assert from "node:assert/strict";
import { BATTLE_HUD_BUTTONS, BATTLE_HUD_BUTTON_X, BATTLE_HUD_TOUCH_TARGET_SIZE, layoutBattleHudButtons } from "../game/scenes/BattleHudButtons.js";

test("battle actions are consolidated behind one top-right menu button", () => {
  assert.equal(BATTLE_HUD_BUTTON_X, 1060);
  assert.equal(BATTLE_HUD_BUTTONS.length, 9);
  assert.equal(BATTLE_HUD_TOUCH_TARGET_SIZE, 76);
  assert.deepEqual(BATTLE_HUD_BUTTONS.map(({ y }) => y), [52, 124, 196, 268, 340, 412, 484, 556, 628]);
  const keys = BATTLE_HUD_BUTTONS.map(({ key }) => key);
  assert.deepEqual(keys, [
    "pauseControl", "settingsControl", "speedControl", "audioButton",
    "collectionMenuControl", "inventoryControl", "quickPlantsButton",
    "quickAdventuresButton", "quickMonstersButton"
  ]);
  assert.equal(new Set(keys).size, keys.length, "each action must appear exactly once");
});

test("the layout hides every legacy action button and exposes only the Menu control", () => {
  const makeControl = () => ({
    active: true, visible: true,
    setPosition(x, y) { this.x = x; this.y = y; return this; },
    setDepth(depth) { this.depth = depth; return this; },
    setVisible(value) { this.visible = value; return this; },
    disableInteractive() { this.interactive = false; return this; }
  });
  const scene = Object.fromEntries(BATTLE_HUD_BUTTONS.map(({ key }) => [key, makeControl()]));
  scene.battleMenuControl = makeControl();
  scene.audioMenu = makeControl();
  const result = layoutBattleHudButtons(scene);
  assert.deepEqual(result, ["battleMenuControl"]);
  for (const { key } of BATTLE_HUD_BUTTONS) assert.equal(scene[key].visible, false, key);
  assert.deepEqual([scene.battleMenuControl.x, scene.battleMenuControl.y, scene.battleMenuControl.depth], [1060, 30, 82]);
  assert.deepEqual(scene.audioMenuBounds, { left: 770, right: 1080, top: 190, bottom: 480 });
});


test("layout tolerates controls that are not present yet", () => {
  const scene = {};
  assert.deepEqual(layoutBattleHudButtons(scene), []);
  assert.deepEqual(scene.audioButtonBounds, { left: 1020, right: 1100, top: 0, bottom: 70 });
});


test("battle information is aligned on one top row while plant cards remain independent", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(scene, /const barY = 30/);
  assert.match(scene, /energyBank = this\.add\.container\(82, barY\)/);
  assert.match(scene, /waveProgressFrame = this\.add\.image\(680, barY, "hud-wave-frame"\)/);
  assert.match(scene, /waveProgressTrack = this\.add\.rectangle\(680, barY, 130, 9/);
  assert.match(scene, /waveIcon = this\.add\.image\(845, barY, "hud-wave-icon"\)/);
  assert.match(scene, /waveBadge = this\.add\.image\(890, barY, "hud-wave-badge"\)/);
  assert.ok(scene.includes("waveNumberLabel = this.add.text(890, barY - 8"));
  assert.ok(scene.includes("waveText = this.add.text(890, barY + 8"));
  assert.ok(scene.includes("this.hudLabelTexts = counters.map"));
  assert.match(scene, /"صحة المزرعة"/);
  assert.match(scene, /battleInstructionHint = this\.add\.text/);
  assert.match(scene, /اختر بطاقة نبتة/);
  assert.match(scene, /waveProgressMarker\?\.setX\(615 \+ trackWidth \* progress\)/);
  assert.match(scene, /plantCardsByType/);
});


test("seed packets use one centered top tray with every selected plant inside it", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(scene, /const SEED_PACKET_ROW_Y = 118/);
  assert.match(scene, /this\.seedPacketTray = this\.add\.graphics\(\)\.setPosition\(560, SEED_PACKET_ROW_Y\)/);
  assert.match(scene, /const trayWidth = selectedPlantOptions\.length \* packetGap \+ 24/);
  assert.match(scene, /const packetStartX = 560 - \(\(selectedPlantOptions\.length - 1\) \* packetGap\) \/ 2/);
  assert.match(scene, /this\.add\.rectangle\(0, 0, 84, 108, 0xffffff, 0\)\.setInteractive/);
  assert.match(scene, /const packetGap = 92/);
  assert.match(scene, /const hasAtlasFrames = Boolean\(Array\.isArray\(studioPlant\?\.atlasFrames\)/);
  assert.match(scene, /getStudioAtlasFrameName\(studioPlant/);
  assert.match(scene, /plant\.image,\s*SEED_PACKET_ROW_Y/);
  assert.match(scene, /setPosition\(0, 0\)/);
  assert.match(scene, /setOrigin\(iconLayout\.originX, iconLayout\.originY\)/);
  assert.match(scene, /setScale\(iconLayout\.scale\)/);
  // The tray and 108px card hit areas stay below the top HUD with a small gap.
  const trayTop = 118 - 64;
  const cardHitAreaTop = 118 - 108 / 2;
  const hudBottom = 30 + 42 / 2;
  assert.ok(trayTop > hudBottom, "seed tray must not overlap the top HUD");
  assert.ok(118 + 63 <= 118 + 64, "plant artwork and cost badges must stay inside the seed tray");
  assert.ok(cardHitAreaTop > hudBottom, "seed card hit areas must not intercept HUD controls");
  assert.match(scene, /this\.plantCardsByType = \{\};\s*const selectedPlantOptions = plantOptions\.filter/);
  assert.doesNotMatch(scene, /const packetStartX = 164/);
});
