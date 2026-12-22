/**
 * Battle HUD button layout.
 *
 * Keep every in-battle action shortcut in this one registry so the right-side
 * column can be reordered or resized without hunting through BattleScene.
 * Coordinates are in the fixed 1120 × 680 Phaser game-space. The enlarged hit
 * areas preserve comfortable touch targets after Scale.FIT on landscape phones.
 */
export const BATTLE_HUD_BUTTONS = Object.freeze([
  { key: "pauseControl", label: "pause", y: 52 },
  { key: "settingsControl", label: "settings", y: 124 },
  { key: "speedControl", label: "speed", y: 196 },
  { key: "collectionMenuControl", label: "farm-journal", y: 340 },
  { key: "inventoryControl", label: "inventory", y: 412 },
  { key: "quickPlantsButton", label: "plants", y: 484 },
  { key: "quickAdventuresButton", label: "adventures", y: 556 },
  { key: "quickMonstersButton", label: "monsters", y: 628 }
]);

export const BATTLE_HUD_BUTTON_X = 1060;
export const BATTLE_HUD_TOUCH_TARGET_SIZE = 76;

function setTouchTarget(gameObject, width = BATTLE_HUD_TOUCH_TARGET_SIZE, height = BATTLE_HUD_TOUCH_TARGET_SIZE) {
  const hitArea = { x: -width / 2, y: -height / 2, width, height };
  gameObject.setInteractive({
    useHandCursor: true,
    hitArea,
    hitAreaCallback: (area, x, y) =>
      x >= area.x && x <= area.x + area.width &&
      y >= area.y && y <= area.y + area.height
  });
  return gameObject;
}

export function layoutBattleHudButtons(scene) {
  if (!scene) return [];
  for (const definition of BATTLE_HUD_BUTTONS) {
    const button = scene[definition.key];
    if (button?.active) button.setVisible(false).disableInteractive?.();
  }
  if (scene.battleMenuControl?.active) {
    scene.battleMenuControl.setPosition(BATTLE_HUD_BUTTON_X, 30).setDepth(82).setVisible(true);
  }
  if (scene.audioMenu?.active) scene.audioMenu.setPosition(930, 350);
  scene.audioMenuBounds = { left: 770, right: 1080, top: 190, bottom: 480 };
  return scene.battleMenuControl?.active ? ["battleMenuControl"] : [];
}

function createBattleMenuControl() {
  this.battleMenuOpen = false;
  this.battleMenuSuppressPointer = false;
  const root = this.add.container(930, 258).setDepth(90).setVisible(false);
  const glow = this.add.rectangle(0, 0, 350, 420, 0x9fe0a2, 0.18).setStrokeStyle(1.5, 0xf2fff1, 0.42);
  const panel = this.add.rectangle(0, 0, 340, 410, 0x153d29, 0.88).setStrokeStyle(1.5, 0xd8f3d4, 0.82);
  const inset = this.add.rectangle(0, 0, 326, 396, 0x78b987, 0.12).setStrokeStyle(1, 0xe8ffea, 0.34);
  root.add([glow, panel, inset]);
  const language = window.localStorage.getItem("farmVsMonsters.language") || "ar";
  const heading = this.add.text(0, -176, this.translate("BATTLE MENU", language), {
    fontFamily: "Arial", fontSize: "18px", color: "#f2fff1", fontStyle: "bold",
    stroke: "#123d28", strokeThickness: 3
  }).setOrigin(0.5).setData("localeKey", "BATTLE MENU");
  const hint = this.add.text(0, -151, this.translate("GAME CONTROLS", language), {
    fontFamily: "Arial", fontSize: "10px", color: "#cce8c9", letterSpacing: 1
  }).setOrigin(0.5).setData("localeKey", "GAME CONTROLS");
  root.add([heading, hint]);
  const items = [
    { icon: "Ⅱ", key: "PAUSE", action: () => this.pauseGame() },
    { icon: "⚙", key: "SETTINGS", action: () => this.openSettingsMenu(), secondaryIcon: "♫", secondaryAction: () => this.openAudioMenu() },
    { icon: "1×", key: "GAME SPEED", action: () => this.toggleBattleSpeed() },
    { icon: "▤", key: "FARM JOURNAL", action: () => this.toggleCollectionMenu() },
    { icon: "▣", key: "INVENTORY", action: () => this.openInventory() },
    { icon: "✿", key: "PLANTS", action: () => this.openCollectionMenuTab("plants") },
    { icon: "⚑", key: "ADVENTURES", action: () => this.openCollectionMenuTab("phases") },
    { icon: "♟", key: "MONSTERS", action: () => this.openCollectionMenuTab("monsters") }
  ];
  items.forEach((item, index) => {
    const x = index % 2 === 0 ? -82 : 82;
    const y = -108 + Math.floor(index / 2) * 68;
    const button = this.add.container(x, y);
    const face = this.add.rectangle(0, 0, 150, 54, 0x9ed6a3, 0.22).setStrokeStyle(1.2, 0xe4f7df, 0.62);
    const gloss = this.add.rectangle(0, -14, 144, 22, 0xffffff, 0.08);
    const icon = this.add.text(-58, 0, item.icon, { fontFamily: "Arial", fontSize: "20px", color: "#efffee", fontStyle: "bold" }).setOrigin(0.5);
    const label = this.add.text(10, 0, this.translate(item.key, language), {
      fontFamily: "Arial", fontSize: "12px", color: "#f4fff1", fontStyle: "bold",
      stroke: "#173d28", strokeThickness: 2, align: "center", wordWrap: { width: 94 }
    }).setOrigin(0.5).setData("localeKey", item.key);
    button.add([face, gloss, icon, label]);
    if (item.secondaryAction) {
      const audioBadge = this.add.circle(62, -15, 11, 0x397b4e, 0.96)
        .setStrokeStyle(1.2, 0xf2fff0, 0.9);
      const audioGlyph = this.add.text(62, -15, item.secondaryIcon, {
        fontFamily: "Arial", fontSize: "13px", color: "#efffee", fontStyle: "bold"
      }).setOrigin(0.5);
      button.add([audioBadge, audioGlyph]);
      setTouchTarget(audioBadge, 30, 30);
      audioBadge.on("pointerdown", (pointer) => {
        pointer.event?.stopPropagation?.();
        this.battleMenuSuppressPointer = true;
        this.closeBattleMenu();
        item.secondaryAction();
      });
    }
    setTouchTarget(face, 150, 54);
    face.on("pointerover", () => { face.setFillStyle(0xb7e6b5, 0.46); button.setScale(1.035); });
    face.on("pointerout", () => { face.setFillStyle(0x9ed6a3, 0.22); button.setScale(1); });
    face.on("pointerdown", () => {
      this.battleMenuSuppressPointer = true;
      this.closeBattleMenu();
      item.action();
    });
    root.add(button);
  });
  this.battleMenuLayer = root;
  const trigger = this.add.container(0, 0).setDepth(82);
  const shadow = this.add.circle(0, 3, 23, 0x0b2919, 0.34);
  const ring = this.add.circle(0, 0, 21, 0x8bcf91, 0.28).setStrokeStyle(1.5, 0xe7ffe5, 0.88);
  const face = this.add.circle(0, 0, 17, 0x397b4e, 0.92).setStrokeStyle(1, 0xc8edc6, 0.78);
  const glyph = this.add.text(0, -6, "☰", { fontFamily: "Arial", fontSize: "18px", color: "#f4fff1", fontStyle: "bold" }).setOrigin(0.5);
  const menuLabel = this.add.text(0, 12, "MENU", { fontFamily: "Arial", fontSize: "8px", color: "#f4fff1", fontStyle: "bold", letterSpacing: 1 }).setOrigin(0.5);
  trigger.add([shadow, ring, face, glyph, menuLabel]);
  setTouchTarget(face, 76, 76);
  face.on("pointerover", () => { face.setFillStyle(0x65a96f, 1); trigger.setScale(1.06); });
  face.on("pointerout", () => { face.setFillStyle(0x397b4e, 0.92); trigger.setScale(1); });
  face.on("pointerdown", () => {
    this.battleMenuSuppressPointer = true;
    if (this.battleMenuOpen) this.closeBattleMenu();
    else this.openBattleMenu();
  });
  this.battleMenuControl = trigger;
}

function openBattleMenu() {
  if (this.gameOver || !this.battleMenuLayer?.active) return;
  if (this.audioMenuOpen) this.closeAudioMenu();
  this.battleMenuOpen = true;
  this.battleMenuLayer.setVisible(true).setScale(0.96);
  this.tweens.add({ targets: this.battleMenuLayer, scale: 1, duration: 120, ease: "Back.Out" });
}

function closeBattleMenu() {
  if (!this.battleMenuOpen) return;
  this.battleMenuOpen = false;
  this.battleMenuLayer?.setVisible(false);
}

function toggleBattleMenu() {
  if (this.battleMenuOpen) this.closeBattleMenu();
  else this.openBattleMenu();
}

function toggleBattleSpeed() {
  this.gameSpeed = this.gameSpeed === 1 ? 1.5 : 1;
  if (this.game?.loop) this.game.loop.timeScale = this.gameSpeed;
  this.speedLabel?.setText(this.gameSpeed === 1 ? "1×" : "1.5×");
}

function createAudioControls() {
    // A single speaker button keeps the battle HUD clean. All audio options
    // live in one compact popover anchored to this button.
    this.audioMenuBounds = { left: 860, right: 1120, top: 66, bottom: 300 };
    this.audioMenuOpen = false;
    this.audioMenuDismissedOnPointerDown = false;

    this.audioMenu = this.add.container(990, 183).setDepth(70).setVisible(false);
    // Make the menu surface consume clicks so its empty areas never behave
    // like clicks on the battlefield underneath it.
    const panelGlow = this.add.rectangle(0, 0, 258, 228, 0x6fbd78, 0.22).setStrokeStyle(1, 0xf2fff0, 0.34);
    const panel = this.add.rectangle(0, 0, 250, 220, 0x286b43, 0.58).setStrokeStyle(1.5, 0xf4fff0, 0.78).setInteractive();
    const inset = this.add.rectangle(0, 0, 236, 206, 0x9fe0a2, 0.12).setStrokeStyle(1, 0xdffff0, 0.36);
    const heading = this.add.text(0, -91, this.translate("TRIBE SOUND", window.localStorage.getItem("farmVsMonsters.language") || "ar"), {
      fontFamily: "Arial", fontSize: "15px", color: "#f2fff1", fontStyle: "bold",
      stroke: "#17442d", strokeThickness: 2
    }).setOrigin(0.5).setData("localeKey", "TRIBE SOUND");
    this.audioMenu.add([panelGlow, panel, inset, heading]);

    this.musicAudioOption = this.createAudioVolumeSlider(-49, "Music", this.musicVolume, (value) => {
      this.musicVolume = value;
      this.musicEnabled = value > 0;
      if (this.musicEnabled) {
        this.startBackgroundMusic();
        this.resumeGameAudio();
      } else {
        this.stopBackgroundMusic();
      }
    });
    this.effectsAudioOption = this.createAudioVolumeSlider(17, "Effects", this.effectsVolume, (value) => {
      this.effectsVolume = value;
      this.effectsSoundEnabled = value > 0;
    });
    this.projectileAudioOption = this.createAudioVolumeSlider(83, "Projectiles", this.projectileVolume, (value) => {
      this.projectileVolume = value;
      this.projectileSoundEnabled = value > 0;
    });
    this.audioMenu.add([
      this.musicAudioOption.container,
      this.effectsAudioOption.container,
      this.projectileAudioOption.container
    ]);
    this.input.on("pointermove", (pointer) => {
      if (pointer.isDown && this.activeAudioSlider) this.activeAudioSlider(pointer);
    });
    this.input.on("pointerup", () => { this.activeAudioSlider = null; });

    // This compact speaker control is reparented into the settings button.
    this.audioButton = this.add.container(0, 0).setDepth(52);
    const buttonHalo = this.add.circle(0, 1, 10, 0x123b25, 0.3);
    const buttonBackground = this.add.circle(0, 0, 9, 0x65b77b, 1).setStrokeStyle(1.2, 0xf0fff0, 1);
    const buttonHighlight = this.add.arc(0, -1, 7, 205, 335, false, 0xffffff, 0.28).setStrokeStyle(1.5, 0xffffff, 0.34);
    const speaker = this.add.graphics();
    speaker.fillStyle(0x174b30, 1);
    speaker.fillRoundedRect(-6, -3, 4, 6, 1);
    speaker.fillTriangle(-3, -4, 3, -7, 3, 7);
    speaker.fillTriangle(-3, 4, 3, 7, 3, -7);
    speaker.lineStyle(1.2, 0x174b30, 1);
    speaker.beginPath();
    speaker.arc(2, 0, 5, -0.85, 0.85, false);
    speaker.strokePath();
    this.audioButton.add([buttonHalo, buttonBackground, buttonHighlight, speaker]);
    setTouchTarget(buttonBackground, 30, 30);
    buttonBackground.on("pointerover", () => buttonBackground.setFillStyle(0x9bdda7, 0.92));
    buttonBackground.on("pointerout", () => buttonBackground.setFillStyle(0x65b77b, 0.78));
    buttonBackground.on("pointerdown", () => {
      if (this.audioMenuOpen) this.closeAudioMenu();
      else this.openAudioMenu();
    });

    this.input.on("pointerdown", (pointer) => {
      if (!this.audioMenuOpen) return;
      const inMenu = pointer.x >= this.audioMenuBounds.left &&
        pointer.x <= this.audioMenuBounds.right &&
        pointer.y >= this.audioMenuBounds.top &&
        pointer.y <= this.audioMenuBounds.bottom;
      const buttonBounds = this.audioButton?.getBounds?.();
      const inButton = buttonBounds && pointer.x >= buttonBounds.left &&
        pointer.x <= buttonBounds.right && pointer.y >= buttonBounds.top &&
        pointer.y <= buttonBounds.bottom;
      if (!inMenu && !inButton) {
        // The same outside click must only dismiss the menu; it must not
        // also trigger planting or another battlefield action.
        this.audioMenuDismissedOnPointerDown = true;
        this.closeAudioMenu();
      }
    });

    if (this.musicEnabled) this.startBackgroundMusic();
  }

function createAudioVolumeSlider(y, title, initialValue, onChange) {
    const container = this.add.container(0, y);
    const label = this.add.text(-101, -10, this.translate(title, window.localStorage.getItem("farmVsMonsters.language") || "ar"), {
      fontFamily: "Arial", fontSize: "11px", color: "#efffef", fontStyle: "bold", stroke: "#17442d", strokeThickness: 1
    }).setOrigin(0, 0.5).setData("localeKey", title);
    const track = this.add.rectangle(5, 12, 132, 8, 0xdfffe1, 0.28).setStrokeStyle(1, 0xf2fff0, 0.58);
    setTouchTarget(track, 160, 44);
    const fill = this.add.rectangle(-61, 12, 0, 5, 0xa8e6a3, 0.96).setOrigin(0, 0.5);
    const knob = this.add.circle(-61, 12, 8, 0xdffff0, 0.96).setStrokeStyle(1.5, 0xffffff, 0.96);
    setTouchTarget(knob, 44, 44);
    const valueText = this.add.text(96, -10, Math.round(initialValue) + "%", {
      fontFamily: "Arial", fontSize: "11px", color: "#ffffff", fontStyle: "bold", stroke: "#17213d", strokeThickness: 2
    }).setOrigin(1, 0.5);
    container.add([label, track, fill, knob, valueText]);

    const setValue = (rawValue, persist = true) => {
      const value = Math.round(Math.max(0, Math.min(100, rawValue)));
      const knobX = -61 + value * 1.32;
      knob.setX(knobX);
      fill.width = value * 1.32;
      valueText.setText(value + "%");
      onChange(value);
      if (persist) {
        this.saveAudioPreferences();
        this.resumeGameAudio();
      }
    };
    const setFromPointer = (pointer) => setValue((pointer.x - (this.audioMenu.x - 61)) / 1.32);
    track.on("pointerdown", (pointer) => {
      this.activeAudioSlider = setFromPointer;
      setFromPointer(pointer);
    });
    knob.on("pointerdown", (pointer) => {
      this.activeAudioSlider = setFromPointer;
      setFromPointer(pointer);
    });
    track.on("pointerover", () => track.setFillStyle(0x9fe0a2, 0.5));
    setValue(initialValue, false);
    return { container };
  }

function openAudioMenu() {
    this.audioMenuOpen = true;
    this.audioMenu.setVisible(true);
    this.audioMenu.setScale(0.96);
    this.tweens.add({ targets: this.audioMenu, scale: 1, duration: 100, ease: "Back.Out" });
  }

function closeAudioMenu() {
    if (!this.audioMenuOpen) return;
    this.saveAudioPreferences();
    this.audioMenuOpen = false;
    this.audioMenu.setVisible(false);
  }

function createQuickCollectionButtons() {
    // Three independent floating shortcuts; deliberately no enclosing card or dock.
    const makeButton = (x, kind, _tint, tab) => {
      const button = this.add.container(x, 625).setDepth(51);
      const shadow = this.add.circle(0, 3, 24, 0x123b25, 0.22);
      const rim = this.add.circle(0, 0, 22, 0x2d7046, 0.62).setStrokeStyle(1.5, 0xf2fff0, 0.92);
      const face = this.add.circle(0, 0, 17.5, 0x72c58a, 0.78).setStrokeStyle(1, 0xffffff, 0.82);
      const highlight = this.add.arc(0, -1, 13.5, 205, 335, false, 0xffffff, 0.24).setStrokeStyle(2.5, 0xffffff, 0.34);
      setTouchTarget(face);
      const icon = this.add.graphics();
      icon.lineStyle(2.3, 0xf4fff2, 1);
      if (kind === "plants") {
        icon.lineBetween(0, 11, 0, -2);
        icon.lineBetween(0, 2, -8, -6);
        icon.lineBetween(0, -1, 8, -9);
        icon.strokeEllipse(-7, -7, 10, 7);
        icon.strokeEllipse(7, -10, 10, 7);
        icon.lineBetween(-9, 12, 9, 12);
      } else if (kind === "adventures") {
        icon.strokeRoundedRect(-10, -11, 20, 23, 3);
        icon.lineBetween(-5, -5, 5, -5);
        icon.lineBetween(-5, 0, 3, 0);
        icon.lineBetween(-5, 5, 5, 5);
        icon.fillStyle(0xffd66f, 1);
        icon.fillCircle(7, -8, 2.2);
      } else {
        icon.fillStyle(0xfff8e8, 1);
        icon.fillRoundedRect(-10, -8, 20, 17, 5);
        icon.fillCircle(-6, -9, 4);
        icon.fillCircle(0, -12, 4);
        icon.fillCircle(6, -9, 4);
        icon.fillStyle(0x56351f, 1);
        icon.fillCircle(-4, 0, 2);
        icon.fillCircle(4, 0, 2);
        icon.fillTriangle(-3, 5, 3, 5, 0, 8);
      }
      button.add([shadow, rim, face, highlight, icon]);
      face.on("pointerover", () => {
        face.setFillStyle(0xb4e9b5, 0.96);
        button.setScale(1.08);
      });
      face.on("pointerout", () => {
        face.setFillStyle(0x72c58a, 0.78);
        button.setScale(1);
      });
      face.on("pointerdown", () => this.openCollectionMenuTab(tab));
      return button;
    };

    this.quickPlantsButton = makeButton(958, "plants", 0x72c58a, "plants");
    this.quickAdventuresButton = makeButton(1028, "adventures", 0x72c58a, "phases");
    this.quickMonstersButton = makeButton(1098, "monsters", 0x72c58a, "monsters");
  }

function createCollectionMenuControl() {
    // Compact journal emblem matching the floating battle shortcuts.
    const button = this.add.container(956, 27).setDepth(52);
    const shadow = this.add.circle(0, 2, 19, 0x123b25, 0.2);
    const rim = this.add.circle(0, 0, 17, 0x2d7046, 0.64).setStrokeStyle(1.4, 0xf2fff0, 0.9);
    const face = this.add.circle(0, 0, 13, 0x72c58a, 0.82).setStrokeStyle(1, 0xffffff, 0.86);
    setTouchTarget(face);
    const book = this.add.graphics();
    book.lineStyle(1.8, 0xfff8e8, 1);
    book.strokeRoundedRect(-8, -7, 7, 14, 1.5);
    book.strokeRoundedRect(1, -7, 7, 14, 1.5);
    book.lineBetween(0, -6, 0, 7);
    book.lineBetween(-6, -3, -3, -3);
    book.lineBetween(3, -3, 6, -3);
    button.add([shadow, rim, face, book]);
    face.on("pointerover", () => {
      face.setFillStyle(0xa6e2ae, 0.96);
      button.setScale(1.07);
    });
    face.on("pointerout", () => {
      face.setFillStyle(0x72c58a, 0.82);
      button.setScale(1);
    });
    face.on("pointerdown", () => this.toggleCollectionMenu());
    this.collectionMenuControl = button;
    this.collectionMenuOpen = false;
  }

function createInventoryControl() {
    const button = this.add.container(920, 27).setDepth(52);
    const plate = this.add.circle(0, 0, 17, 0x72c58a, 0.82).setStrokeStyle(1.5, 0xf2fff0, 0.92);
    setTouchTarget(plate);
    const icon = this.add.graphics();
    icon.lineStyle(2.4, 0x174b30, 1);
    icon.strokeRoundedRect(-9, -7, 18, 18, 4);
    icon.lineBetween(-5, -7, -3, -13);
    icon.lineBetween(-3, -13, 3, -13);
    icon.lineBetween(3, -13, 5, -7);
    icon.lineBetween(-4, 0, 4, 0);
    button.add([plate, icon]);
    plate.on("pointerover", () => plate.setFillStyle(0xb4e9b5, 0.96).setScale(1.05));
    plate.on("pointerout", () => plate.setFillStyle(0x72c58a, 0.82).setScale(1));
    plate.on("pointerdown", () => this.openInventory());
    this.inventoryControl = button;
    this.inventoryOpen = false;
  }

function createPauseControl() {
    const button = this.add.container(1028, 27).setDepth(52);
    const glass = this.add.circle(0, 0, 20, 0x72c58a, 0.82).setStrokeStyle(1.5, 0xf2fff0, 0.92);
    const artwork = this.textures.exists("hud-pause-button")
      ? this.add.image(0, 0, "hud-pause-button").setDisplaySize(27, 27).setTint(0xf4fff2)
      : this.add.text(0, 0, "Ⅱ", { fontFamily: "Arial", fontSize: "20px", color: "#f4fff2", fontStyle: "bold" }).setOrigin(0.5);
    setTouchTarget(glass);
    button.add([glass, artwork]);
    glass.on("pointerover", () => button.setScale(1.07));
    glass.on("pointerout", () => button.setScale(1));
    glass.on("pointerdown", () => this.pauseGame());
    this.pauseControl = button;
  }

function createSettingsControl() {
    const button = this.add.container(1064, 27).setDepth(52);
    const glass = this.add.circle(0, 0, 20, 0x72c58a, 0.82).setStrokeStyle(1.5, 0xf2fff0, 0.92);
    const artwork = this.textures.exists("hud-settings-button")
      ? this.add.image(0, 0, "hud-settings-button").setDisplaySize(27, 27).setTint(0xf4fff2)
      : this.add.text(0, 0, "⚙", { fontFamily: "Arial", fontSize: "20px", color: "#f4fff2", fontStyle: "bold" }).setOrigin(0.5);
    setTouchTarget(glass, 42, 42);
    button.add([glass, artwork]);
    glass.on("pointerover", () => button.setScale(1.07));
    glass.on("pointerout", () => button.setScale(1));
    glass.on("pointerdown", () => this.openSettingsMenu());
    // Nest audio inside the settings button: the gear opens settings while
    // the small speaker badge independently opens the sound controls.
    this.audioButton.setPosition(14, 14).setDepth(2);
    button.add(this.audioButton);
    this.settingsControl = button;
  }

function createSpeedControl() {
    this.gameSpeed = 1;
    const button = this.add.container(992, 27).setDepth(52);
    const glass = this.add.circle(0, 0, 20, 0x72c58a, 0.82).setStrokeStyle(1.5, 0xf2fff0, 0.92);
    const artwork = this.textures.exists("hud-speed-button")
      ? this.add.image(0, 0, "hud-speed-button").setDisplaySize(27, 27).setTint(0xf4fff2)
      : this.add.text(0, 0, "1×", { fontFamily: "Arial", fontSize: "13px", color: "#f4fff2", fontStyle: "bold" }).setOrigin(0.5);
    const speedLabel = this.add.text(0, 21, "1×", {
      fontFamily: "Arial", fontSize: "9px", color: "#fff4c8", fontStyle: "bold",
      stroke: "#392719", strokeThickness: 2
    }).setOrigin(0.5).setDepth(49);
    setTouchTarget(artwork);
    button.add([glass, artwork, speedLabel]);
    this.speedLabel = speedLabel;
    artwork.on("pointerover", () => button.setScale(1.07));
    artwork.on("pointerout", () => button.setScale(1));
    artwork.on("pointerdown", () => this.toggleBattleSpeed());
    this.speedControl = button;
    this.events.once("shutdown", () => {
      if (this.game?.loop) this.game.loop.timeScale = 1;
    });
  }

/**
 * Single entry point for creating and positioning the complete battle button set.
 * Button behavior stays on the BattleScene instance; this module owns the HUD
 * assembly order and the shared right-column layout.
 */
export function createBattleHudButtons(scene, translateFn) {
  scene.translate = translateFn;
  // Do not infer public method names from Function.name: production minifiers
  // are allowed to rename local functions (for example to "e"), which would
  // otherwise leave BattleScene without createAudioControls at runtime.
  const methods = {
    createAudioControls,
    createBattleMenuControl,
    openBattleMenu,
    closeBattleMenu,
    toggleBattleMenu,
    toggleBattleSpeed,
    createAudioVolumeSlider,
    openAudioMenu,
    closeAudioMenu,
    createPauseControl,
    createSettingsControl,
    createSpeedControl,
    createCollectionMenuControl,
    createInventoryControl,
    createQuickCollectionButtons
  };
  for (const [name, method] of Object.entries(methods)) {
    scene[name] = method.bind(scene);
  }
  scene.createAudioControls();
  scene.createBattleMenuControl();
  scene.createPauseControl();
  scene.createSettingsControl();
  scene.createSpeedControl();
  scene.createCollectionMenuControl();
  scene.createInventoryControl();
  scene.createQuickCollectionButtons();
  return layoutBattleHudButtons(scene);
}
