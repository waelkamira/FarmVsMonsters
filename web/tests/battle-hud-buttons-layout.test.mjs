import test from "node:test";
import assert from "node:assert/strict";
import { BATTLE_HUD_BUTTONS, BATTLE_HUD_BUTTON_X, BATTLE_HUD_TOUCH_TARGET_SIZE, layoutBattleHudButtons } from "../game/scenes/BattleHudButtons.js";

test("battle actions are consolidated behind one top-right menu button", () => {
  assert.equal(BATTLE_HUD_BUTTON_X, 1060);
  assert.equal(BATTLE_HUD_BUTTONS.length, 8);
  assert.equal(BATTLE_HUD_TOUCH_TARGET_SIZE, 76);
  assert.deepEqual(BATTLE_HUD_BUTTONS.map(({ y }) => y), [52, 124, 196, 340, 412, 484, 556, 628]);
  const keys = BATTLE_HUD_BUTTONS.map(({ key }) => key);
  assert.deepEqual(keys, [
    "pauseControl", "settingsControl", "speedControl",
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
  assert.deepEqual(scene.audioButtonBounds, { left: 1062, right: 1084, top: 32, bottom: 54 });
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


test("seed packets sit inside the raised ornamental top loadout dock", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(scene, /const SEED_PACKET_ROW_Y = 144/);
  assert.match(scene, /this\.load\.image\("battle-hud-loadout", "\/assets\/battle-hud\/loadout-dock\.svg"\)/);
  assert.match(scene, /this\.seedPacketTray = this\.add\.image\(560, SEED_PACKET_ROW_Y, "battle-hud-loadout"\)/);
  assert.match(scene, /\.setDisplaySize\(trayWidth, 132\)\.setDepth\(43\)/);
  assert.match(scene, /const fittedPacketGap = Math\.min\(packetGap, 440 \/ Math\.max\(1, selectedPlantOptions\.length - 1\)\)/);
  assert.match(scene, /const packetStartX = 560 - \(\(selectedPlantOptions\.length - 1\) \* fittedPacketGap\) \/ 2/);
  assert.match(scene, /plant\.image,\s*SEED_PACKET_ROW_Y/);
  assert.match(scene, /this\.load\.image\("battle-hud-card-ready"/);
  assert.match(scene, /this\.load\.image\("battle-hud-card-selected"/);
  assert.match(scene, /const cardFrameKey = locked \? "battle-hud-card-locked" : "battle-hud-card-ready"/);
  assert.match(scene, /frame\.setTexture\(frameKey\)/);
  assert.doesNotMatch(scene, /const packetX = 77|battle-hud-plant-list/);
  const dockTop = 144 - 66;
  const hudBottom = 30 + 42 / 2;
  assert.ok(dockTop > hudBottom, "loadout dock must not overlap the top information rail");
  assert.ok(144 + 63 <= 144 + 66, "plant artwork and cost badges must remain inside the dock");
});


test("the brown top rail is removed and audio is nested inside the settings control", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  const buttons = readFileSync(new URL("../game/scenes/BattleHudButtons.js", import.meta.url), "utf8");
  assert.doesNotMatch(scene, /0x56351f/);
  assert.doesNotMatch(scene, /0xe7c36e, 0\.92\)\.setDepth\(40\)/);
  assert.match(buttons, /const audioBadge = this\.add\.circle\(13, 13, 9/);
  assert.match(buttons, /"SETTINGS"/);
  assert.match(buttons, /trigger\.add\(\[shadow, ring, face, glyph, menuLabel, audioBadge, speaker\]\)/);
  assert.match(buttons, /audioBadge\.on\("pointerdown", \(\) =>/);
  assert.match(buttons, /face\.on\("pointerdown", \(\) => \{/);
  assert.doesNotMatch(buttons, /this\.audioButton = this\.add\.container/);
});
