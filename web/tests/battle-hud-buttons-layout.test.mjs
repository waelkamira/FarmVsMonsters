import test from "node:test";
import assert from "node:assert/strict";
import { BATTLE_HUD_BUTTONS, BATTLE_HUD_BUTTON_X, BATTLE_HUD_TOUCH_TARGET_SIZE, layoutBattleHudButtons } from "../game/scenes/BattleHudButtons.js";

test("the battle HUD exposes only the independent Menu hit target", () => {
  assert.equal(BATTLE_HUD_BUTTON_X, 1060);
  assert.equal(BATTLE_HUD_BUTTONS.length, 1);
  assert.equal(BATTLE_HUD_TOUCH_TARGET_SIZE, 76);
  assert.deepEqual(BATTLE_HUD_BUTTONS, [{ key: "battleMenuControl", label: "menu", y: 30 }]);
});
test("the layout positions only the Menu control and keeps audio inside its popup", () => {
  const makeControl = () => ({
    active: true, visible: true,
    setPosition(x, y) { this.x = x; this.y = y; return this; },
    setDepth(depth) { this.depth = depth; return this; },
    setVisible(value) { this.visible = value; return this; },
    disableInteractive() { this.interactive = false; this.disabled = true; return this; }
  });
  const scene = { battleMenuControl: makeControl(), audioMenu: makeControl() };
  const result = layoutBattleHudButtons(scene);
  assert.deepEqual(result, ["battleMenuControl"]);
  assert.deepEqual([scene.battleMenuControl.x, scene.battleMenuControl.y, scene.battleMenuControl.depth, scene.battleMenuControl.visible], [1060, 30, 82, true]);
  assert.equal(scene.battleMenuControl.disabled, undefined, "Menu hit target must remain interactive");
  assert.deepEqual(scene.audioMenuBounds, { left: 770, right: 1080, top: 190, bottom: 480 });
});
test("layout tolerates controls that are not present yet", () => {
  const scene = {};
  assert.deepEqual(layoutBattleHudButtons(scene), []);
  assert.deepEqual(scene.audioButtonBounds, { left: 1022, right: 1098, top: -8, bottom: 68 });
});


test("battle HUD values stay text-only while the wave bar is generated with Phaser graphics", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(scene, /const barY = 30/);
    assert.match(scene, /energyValueText = this\.add\.text\(82, barY/);
  assert.match(scene, /waveProgressLabel = this\.add\.text\(680, barY/);
  assert.match(scene, /waveText = this\.add\.text\(890, barY/);
  assert.match(scene, /this\.hudLabelTexts = \[\]/);
  assert.match(scene, /battleInstructionHint = this\.add\.text/);
  assert.match(scene, /اختر بطاقة نبتة/);
  assert.match(scene, /plantCardsByType/);
  for (const obsolete of ["hud-wave-frame", "hud-wave-fill", "hud-wave-marker", "hud-wave-icon", "hud-wave-badge", "hud-pause-button", "hud-settings-button", "hud-speed-button"]) {
    assert.equal(scene.includes(obsolete), false, obsolete);
  }
  assert.match(scene, /waveProgressGraphics = this\.add\.graphics\(\)\.setDepth\(47\)/);
  assert.match(scene, /refreshWaveProgressBar\(\)/);
  assert.match(scene, /fillRoundedRect\(trackX, trackY, trackWidth, trackHeight/);
  assert.match(scene, /fillTriangle\(markerX, markerTop/);
  assert.doesNotMatch(scene, /waveProgressTrack = this\.add\.rectangle/);
  assert.doesNotMatch(scene, /waveProgressFill = this\.add\.image/);
});

test("plant cards keep live plant artwork, values, cooldown and click behavior without decorative UI", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(scene, /const SEED_PACKET_ROW_Y = 144/);
  assert.match(scene, /this\.plantCardsByType\[plant\.type\] = this\.createPlantCard/);
  assert.match(scene, /plant\.image,\s*SEED_PACKET_ROW_Y/);
  assert.match(scene, /const panel = this\.add\.zone\(0, 0, 88, 112\)/);
  assert.match(scene, /panel\.on\("pointerdown", \(\) =>/);
  assert.match(scene, /const cost = this\.add\.text/);
  assert.match(scene, /const cooldownLabel = this\.add\.text/);
  assert.doesNotMatch(scene, /battle-hud-card-(ready|selected|locked)/);
  assert.doesNotMatch(scene, /costBadge|cooldownOverlay|frameArtwork/);
  assert.match(scene, /panel\.on\("pointerover"/);
  assert.match(scene, /panel\.on\("pointerout"/);
});

test("the brown top rail is removed and audio is nested inside the settings control", async () => {
  const { readFileSync } = await import("node:fs");
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  const buttons = readFileSync(new URL("../game/scenes/BattleHudButtons.js", import.meta.url), "utf8");
  assert.doesNotMatch(scene, /0x56351f/);
  assert.doesNotMatch(scene, /0xe7c36e, 0\.92\)\.setDepth\(40\)/);
  assert.match(buttons, /const hit = this\.add\.zone\(0, 0, 76, 76\)/);
  assert.match(buttons, /hit\.on\("pointerdown", \(\) => \{/);
  assert.doesNotMatch(buttons, /const ring = this\.add\.circle/);
  assert.doesNotMatch(buttons, /const glyph = this\.add\.text/);
  assert.doesNotMatch(buttons, /this\.audioButton = this\.add\.container/);
});
