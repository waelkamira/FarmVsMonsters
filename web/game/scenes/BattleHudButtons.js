/**
 * Battle HUD button layout.
 *
 * Keep every in-battle action shortcut in this one registry so the right-side
 * column can be reordered or resized without hunting through BattleScene.
 * Coordinates are in the fixed 1120 × 680 Phaser game-space. The enlarged hit
 * areas preserve comfortable touch targets after Scale.FIT on landscape phones.
 */
export const BATTLE_HUD_BUTTONS = Object.freeze([
  { key: "battleMenuControl", label: "menu", y: 30 }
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
  scene.audioButtonBounds = { left: 1022, right: 1098, top: -8, bottom: 68 };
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
    { icon: "⚙", key: "SETTINGS", action: () => this.openSettingsMenu() },
    { icon: "1×", key: "GAME SPEED", action: () => this.toggleBattleSpeed() },
    { icon: "♫", key: "AUDIO", action: () => this.openAudioMenu() },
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
  // Dedicated menu artwork will be uploaded separately; keep only its hit target.
  const trigger = this.add.container(0, 0).setDepth(82);
  const hit = this.add.zone(0, 0, 76, 76).setInteractive({ useHandCursor: true });
  trigger.add(hit);
  setTouchTarget(hit, 76, 76);
  hit.on("pointerdown", () => {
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



    this.input.on("pointerdown", (pointer) => {
      if (!this.audioMenuOpen) return;
      const inMenu = pointer.x >= this.audioMenuBounds.left &&
        pointer.x <= this.audioMenuBounds.right &&
        pointer.y >= this.audioMenuBounds.top &&
        pointer.y <= this.audioMenuBounds.bottom;
      const buttonBounds = this.audioButtonBounds;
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
    closeAudioMenu
  };
  for (const [name, method] of Object.entries(methods)) {
    scene[name] = method.bind(scene);
  }
  scene.createAudioControls();
  scene.createBattleMenuControl();
  return layoutBattleHudButtons(scene);
}
