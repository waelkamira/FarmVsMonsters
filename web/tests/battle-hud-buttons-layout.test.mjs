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
  assert.deepEqual(scene.audioButtonBounds, { left: 1062, right: 1084, top: 6, bottom: 28 });
});


test("battle HUD values render without decorative frames, images, or progress-bar shapes", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(scene, /const barY = 30/);
  assert.match(scene, /energyBank = this\\.add\\.container\\(82, barY\\)/);
  assert.match(scene, /waveProgressLabel = this\\.add\\.text\\(680, barY/);
  assert.match(scene, /waveText = this\\.add\\.text\\(890, barY/);
  assert.match(scene, /this\\.hudLabelTexts = \\[\\]/);
  assert.match(scene, /battleInstructionHint = this\\.add\\.text/);
  assert.match(scene, /اختر بطاقة نبتة/);
  assert.match(scene, /plantCardsByType/);
  for (const obsolete of ["hud-wave-frame", "hud-wave-fill", "hud-wave-marker", "hud-wave-icon", "hud-wave-badge", "hud-pause-button", "hud-settings-button", "hud-speed-button"]) {
    assert.equal(scene.includes(obsolete), false, obsolete);
  }
  assert.doesNotMatch(scene, /waveProgressTrack = this\\.add\\.rectangle/);
  assert.doesNotMatch(scene, /waveProgressFill = this\\.add\\.image/);
});

test("plant cards keep live plant artwork, values, cooldown and click behavior without decorative UI", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(scene, /const SEED_PACKET_ROW_Y = 144/);
  assert.match(scene, /this\\.plantCardsByType\\[plant\\.type\\] = this\\.createPlantCard/);
  assert.match(scene, /plant\\.image,\\s*SEED_PACKET_ROW_Y/);
  assert.match(scene, /const panel = this\\.add\\.zone\\(0, 0, 84, 108\\)/);
  assert.match(scene, /panel\\.on\\("pointerdown", \\(\\) =>/);
  assert.match(scene, /const cost = this\\.add\\.text/);
  assert.match(scene, /const cooldownLabel = this\\.add\\.text/);
  assert.doesNotMatch(scene, /battle-hud-card-(ready|selected|locked)/);
  assert.doesNotMatch(scene, /costBadge|cooldownOverlay|frameArtwork/);
  assert.doesNotMatch(scene, /panel\\.on\\("pointerover"/);
});

test("the brown top rail is removed and audio is nested inside the settings control", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  const buttons = readFileSync(new URL("../game/scenes/BattleHudButtons.js", import.meta.url), "utf8");
  assert.doesNotMatch(scene, /0x56351f/);
  assert.doesNotMatch(scene, /0xe7c36e, 0\.92\)\.setDepth\(40\)/);
  assert.match(buttons, /const hit = this\\.add\\.zone\\(0, 0, 76, 76\\)/);
  assert.match(buttons, /hit\\.on\\("pointerdown", \\(\\) => \\{/);
  assert.doesNotMatch(buttons, /const ring = this\\.add\\.circle/);
  assert.doesNotMatch(buttons, /const glyph = this\\.add\\.text/);
  assert.doesNotMatch(buttons, /this\.audioButton = this\.add\.container/);
});
