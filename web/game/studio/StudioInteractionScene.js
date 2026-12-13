import { Scene } from "phaser";
import { EffectDirector } from "../vfx/effects/EffectDirector.mjs";
import { getEffect } from "../vfx/effects/effectLibrary.mjs";
import { resolveProjectileImpactPoint } from "./projectileImpactAnchor.mjs";
import { getProjectileTrajectoryOffset, getProjectileLaunchPoint } from "./projectileTrajectory.mjs";

const WIDTH = 760;
const HEIGHT = 300;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const hash = (value) => { let out = 2166136261; for (const char of String(value)) { out ^= char.charCodeAt(0); out = Math.imul(out, 16777619); } return (out >>> 0).toString(36); };

export default class StudioInteractionScene extends Scene {
  constructor() {
    super({ key: "StudioInteractionScene" });
    this.previewData = null;
    this.previewToken = 0;
    this.texturesBySource = new Map();
    this.animationKeys = new Set();
    this.effectDirector = null;
  }

  create() {
    this.backgroundContainer = this.add.container(0, 0).setDepth(-10);
    const background = this.add.graphics();
    background.fillGradientStyle(0x263c28, 0x263c28, 0x17251a, 0x17251a, 1);
    background.fillRoundedRect(8, 8, WIDTH - 16, HEIGHT - 16, 18);
    background.lineStyle(2, 0x78975d, 0.45).strokeRoundedRect(8, 8, WIDTH - 16, HEIGHT - 16, 18);
    this.backgroundContainer.add([background, this.add.ellipse(WIDTH / 2, 254, 590, 36, 0x000000, 0.22), this.add.rectangle(WIDTH / 2, 270, WIDTH - 40, 2, 0x9ab878, 0.28)]);
    this.effectDirector = new EffectDirector(this, { quality: "medium", reducedMotion: false });
    this.events.emit("preview-ready");
    if (this.previewData) this.setPreviewData(this.previewData);
  }

  setCharacterScale(assetId, scale = 1) {
    const factor = clamp(Number(scale) || 1, 1, 10);
    for (const actor of [this.attacker, this.defender]) {
      if (actor?.asset?.id === assetId && actor.sprite?.active) actor.sprite.setDisplaySize(116 * factor, 116 * factor);
    }
  }

  setProjectileImpactAnchor(anchor) {
    this.previewData = { ...(this.previewData || {}), projectileImpactAnchor: anchor };
  }

  setEffectAnchor(effectId, anchor) {
    if (!effectId || !anchor) return;
    this.previewData = { ...(this.previewData || {}), effectAnchorId: effectId, effectAnchor: anchor, effectAnchorOverrides: { ...(this.previewData?.effectAnchorOverrides || {}), [effectId]: anchor } };
  }

  setPreviewData(data) {
    this.previewData = data || {};
    const token = ++this.previewToken;
    this.stopSequence();
    const sources = this.collectSources(this.previewData);
    const missing = sources.filter(({ key }) => !this.textures.exists(key));
    if (!missing.length) {
      this.buildPreview(token);
      return;
    }
    for (const source of missing) this.load.image(source.key, source.url);
    this.load.once("complete", () => {
      if (token === this.previewToken && this.sys.isActive()) this.buildPreview(token);
    });
    this.load.start();
  }

  collectSources(data) {
    const all = [data.attacker, data.defender, data.projectile].filter(Boolean);
    const sources = new Map();
    for (const asset of all) {
      const clips = [asset, ...Object.values(asset.stateAnimations || {})];
      for (const clip of clips) {
        const url = clip?.previewUrl || clip?.path;
        if (!url || typeof url !== "string" || !url.startsWith("/")) continue;
        const key = "studio-interaction-" + hash(url);
        this.texturesBySource.set(url, key);
        sources.set(key, { key, url });
      }
    }
    return [...sources.values()];
  }

  stopSequence() {
    this.time?.removeAllEvents();
    this.tweens?.killAll();
    for (const child of [...(this.children?.list || [])]) {
      if (child !== this.backgroundContainer && child.active) child.destroy(true);
    }
    this.previewContainer = null;
    this.projectileSprite = null;
    this.projectileAnimationKey = null;
    this.effectDirector?.destroy();
    this.effectDirector = new EffectDirector(this, { quality: "medium", reducedMotion: false });
  }

  makeFrames(asset, clip, path, animationKey) {
    const source = this.texturesBySource.get(path);
    if (!source || !this.textures.exists(source)) return null;
    const texture = this.textures.get(source);
    const image = texture.getSourceImage();
    const rows = Math.max(1, Number(clip?.rows || asset.rows) || 1);
    const columns = Math.max(1, Number(clip?.columns || asset.columns) || 1);
    const frameWidth = Math.floor(image.width / columns);
    const frameHeight = Math.floor(image.height / rows);
    if (!frameWidth || !frameHeight) return null;
    const total = Math.min(rows * columns, Math.max(1, Number(clip?.frameCount) || rows * columns));
    const start = Math.max(0, Number(clip?.startFrame) || 0);
    const end = Math.min(total - 1, Number(clip?.endFrame ?? total - 1));
    const frames = [];
    for (let index = start; index <= end; index += 1) {
      const frameName = "studio-frame-" + hash(path + ":" + rows + ":" + columns + ":" + index);
      if (!texture.has(frameName)) texture.add(frameName, 0, (index % columns) * frameWidth, Math.floor(index / columns) * frameHeight, frameWidth, frameHeight);
      frames.push({ key: source, frame: frameName, ...(Array.isArray(clip?.frameDurationsMs) && Number.isFinite(Number(clip.frameDurationsMs[index - start])) ? { duration: Number(clip.frameDurationsMs[index - start]) } : {}) });
    }
    if (!frames.length) return null;
    if (!this.anims.exists(animationKey)) {
      this.anims.create({ key: animationKey, frames, frameRate: clamp(Number(clip?.fps) || 8, 1, 30), repeat: clip?.loop === false ? 0 : -1 });
    }
    return { texture: source, firstFrame: frames[0].frame, animationKey };
  }

  createCharacter(asset, x, direction, role) {
    if (!asset) return null;
    const path = asset.previewUrl || asset.path;
    if (!path) return null;
    const idle = asset.animationProfile?.idle || { startFrame: 0, endFrame: 0, fps: 6, loop: true };
    const idleInfo = this.makeFrames(asset, idle, path, "studio-" + role + "-" + hash(asset.id) + "-" + hash(path + JSON.stringify(idle)) + "-idle");
    const textureKey = idleInfo?.texture || this.texturesBySource.get(path);
    if (!textureKey || !this.textures.exists(textureKey)) return null;
    const sprite = this.add.sprite(x, 218, textureKey, idleInfo?.firstFrame || 0);
    sprite.setDepth(2).setDisplaySize(116, 116).setFlipX(direction < 0);
    const name = this.add.text(x, 282, asset.name || asset.id, { fontFamily: "Arial", fontSize: "13px", color: "#f4edcf", fontStyle: "bold", align: "center" }).setOrigin(0.5).setDepth(4);
    const attack = asset.animationProfile?.attack;
    const attackInfo = attack ? this.makeFrames(asset, attack, path, "studio-" + role + "-" + hash(asset.id) + "-" + hash(path + JSON.stringify(attack)) + "-attack") : null;
    return { asset, sprite, name, idleInfo, attackInfo, stateInfo: null, x, direction, role, baseFrame: idleInfo?.firstFrame || 0 };
  }

  buildPreview(token) {
    if (token !== this.previewToken || !this.sys.isActive()) return;
    this.previewContainer = this.add.container(0, 0);
    const data = this.previewData || {};
    const plantAttacks = data.direction !== "monster-attacks";
    this.attacker = this.createCharacter(data.attacker, plantAttacks ? 190 : 570, plantAttacks ? 1 : -1, "attacker");
    this.defender = this.createCharacter(data.defender, plantAttacks ? 570 : 190, plantAttacks ? -1 : 1, "defender");
    for (const actor of [this.attacker, this.defender]) {
      if (!actor) continue;
      this.previewContainer.add([actor.sprite, actor.name]);
    }
    this.setCharacterScale(data.scaleAssetId, data.previewScale);
    if (!this.attacker || !this.defender) {
      this.previewContainer.add(this.add.text(WIDTH / 2, 150, "تعذّر تحميل صورة أحد الطرفين. تحقق من ملف الأصل ومساره.", { fontFamily: "Arial", fontSize: "14px", color: "#ffd0a8", align: "center", wordWrap: { width: 500 } }).setOrigin(0.5));
      return;
    }
    this.previewContainer.add(this.add.text(WIDTH / 2, 32, data.direction === "monster-attacks" ? "MONSTER ATTACK" : "PLANT ATTACK", { fontFamily: "Arial", fontSize: "11px", color: "#cfe5a9", fontStyle: "bold", letterSpacing: 2 }).setOrigin(0.5).setDepth(5));
    this.previewContainer.add(this.add.circle(WIDTH / 2, 218, 5, 0xf3d46f, 0.8).setDepth(1));
    this.previewContainer.add(this.add.text(WIDTH / 2, 246, "IMPACT", { fontFamily: "Arial", fontSize: "9px", color: "#e9d99e" }).setOrigin(0.5).setDepth(3));
    const projectile = data.projectile;
    if (data.direction === "plant-attacks" && data.attacker?.combat?.mode === "projectile") {
      const path = projectile?.previewUrl || projectile?.path;
      const texture = path ? this.texturesBySource.get(path) : null;
      const projectileScale = clamp(Number(data.attacker.combat.projectileSizePercent ?? 100) / 100, 0.25, 2);
      if (texture && this.textures.exists(texture)) {
        const projectileClip = { rows: projectile?.rows || 1, columns: projectile?.columns || 1, frameCount: projectile?.frameCount || 1, fps: projectile?.fps || 12, loop: true, startFrame: 0, endFrame: Math.max(0, Number(projectile?.frameCount || 1) - 1) };
        const projectileInfo = this.makeFrames(projectile || {}, projectileClip, path, "studio-projectile-" + hash(data.attacker.id) + "-" + hash(path + JSON.stringify(projectileClip)));
        const frame = this.textures.getFrame(texture, projectileInfo?.firstFrame);
        const width = Math.min(38, 28 * (frame.realWidth / Math.max(1, frame.realHeight)));
        this.projectileSprite = this.add.sprite(190, 190, texture, projectileInfo?.firstFrame).setDisplaySize(width * projectileScale, 28 * projectileScale).setDepth(3).setVisible(false);
        if (projectileInfo && this.anims.exists(projectileInfo.animationKey)) this.projectileAnimationKey = projectileInfo.animationKey;
      } else {
        this.projectileSprite = this.add.circle(190, 190, 11 * projectileScale, 0xffc247, 1).setStrokeStyle(2 * projectileScale, 0xffefc2, 1).setDepth(3).setVisible(false);
      }
      this.projectileSprite.setRotation((Number(data.attacker.combat.projectileRotation) || 0) * Math.PI / 180);
      this.previewContainer.add(this.projectileSprite);
    }
    this.applyIdle(this.attacker);
    this.applyIdle(this.defender);
    if (data.playing) this.playAttackSequence();
  }

  applyIdle(actor) {
    if (!actor?.sprite?.active) return;
    actor.sprite.stop();
    if (actor.idleInfo && this.anims.exists(actor.idleInfo.animationKey)) actor.sprite.play(actor.idleInfo.animationKey);
    else actor.sprite.setFrame(actor.baseFrame);
  }

  playAttackSequence() {
    const data = this.previewData || {};
    const attacker = this.attacker, defender = this.defender;
    if (!attacker || !defender) return;
    const attackClip = attacker.asset.animationProfile?.attack;
    const authoredAttackDuration = Array.isArray(attackClip?.frameDurationsMs)
      ? attackClip.frameDurationsMs.reduce((sum, duration) => sum + Number(duration || 0), 0)
      : ((Math.max(1, Number(attackClip?.endFrame ?? 0) - Number(attackClip?.startFrame || 0) + 1) / Math.max(1, Number(attackClip?.fps) || 12)) * 1000);
    const attackDuration = Math.max(450, Number(attacker.asset.combat?.cooldownMs) || 0, authoredAttackDuration);
    if (attacker.attackInfo && this.anims.exists(attacker.attackInfo.animationKey)) attacker.sprite.play(attacker.attackInfo.animationKey);
    else this.tweens.add({ targets: attacker.sprite, x: attacker.x + attacker.direction * 30, duration: 180, yoyo: true, repeat: 0, hold: 240 });
    const attackerEffects = Array.isArray(attacker.asset.effects) ? attacker.asset.effects : [];
    const defenderEffects = Array.isArray(defender.asset.effects) ? defender.asset.effects : [];
    const hitEffectIds = attackerEffects.filter((id) => getEffect(id)?.trigger === "hit");
    const damagedEffectIds = defenderEffects.filter((id) => getEffect(id)?.trigger === "damaged");
    const targetStateId = hitEffectIds.find((id) => defender.asset.stateAnimations?.[id]) || damagedEffectIds.find((id) => defender.asset.stateAnimations?.[id]);
    const stateClip = targetStateId ? defender.asset.stateAnimations[targetStateId] : null;
    const stateDefinition = targetStateId ? getEffect(targetStateId) : null;
    const stateDuration = Math.max(350, ...(stateDefinition?.layers || []).map((layer) => (Number(layer.delay) || 0) + (Number(layer.life || layer.ms) || 0)));
    if (stateClip?.path) {
      const stateInfo = this.makeFrames(defender.asset, stateClip, stateClip.path, "studio-defender-" + hash(defender.asset.id) + "-" + hash(stateClip.path + JSON.stringify(stateClip)) + "-state-" + targetStateId);
      if (stateInfo) defender.stateInfo = stateInfo;
    }
    const hit = () => {
      if (!this.sys.isActive() || !defender.sprite?.active) return;
      const effectAnchors = { ...(defender.asset.effectAnchors || {}), ...(this.previewData?.effectAnchorOverrides || {}) };
      if (this.previewData?.effectAnchorId && this.previewData.effectAnchor) effectAnchors[this.previewData.effectAnchorId] = this.previewData.effectAnchor;
      const effectPoint = { x: defender.sprite.x, y: defender.sprite.y - 34, view: defender.sprite, depth: 8, effectAnchors };
      if (hitEffectIds.length) this.effectDirector?.playAssigned(hitEffectIds, "hit", { ...effectPoint, facing: attacker.direction });
      if (damagedEffectIds.length) this.effectDirector?.playAssigned(damagedEffectIds, "damaged", { ...effectPoint, facing: defender.direction });
      if (defender.stateInfo) {
        defender.sprite.setVisible(false);
        const overlay = this.add.sprite(defender.sprite.x, defender.sprite.y, defender.stateInfo.texture, defender.stateInfo.firstFrame).setDisplaySize(defender.sprite.displayWidth, defender.sprite.displayHeight).setDepth(5).setFlipX(defender.direction < 0);
        this.previewContainer.add(overlay);
        if (this.anims.exists(defender.stateInfo.animationKey)) overlay.play(defender.stateInfo.animationKey);
        this.time.delayedCall(stateDuration, () => { if (overlay.active) overlay.destroy(); if (defender.sprite.active) defender.sprite.setVisible(true); });
      } else {
        this.tweens.add({ targets: defender.sprite, x: defender.sprite.x + 5, duration: 55, yoyo: true, repeat: 3 });
        this.tweens.add({ targets: defender.sprite, alpha: 0.55, duration: 70, yoyo: true, repeat: 2 });
      }
    };
    if (data.direction === "plant-attacks" && attacker.asset.combat?.mode === "projectile" && this.projectileSprite) {
      const profile = attacker.asset.combat || {};
      const launch = getProjectileLaunchPoint({ laneX: attacker.sprite.x, laneY: attacker.sprite.y, offsetX: profile.projectileLaunchOffsetX, offsetY: profile.projectileLaunchOffsetY });
      const fireEffects = attackerEffects.filter((id) => getEffect(id)?.trigger === "fire");
      if (fireEffects.length) this.effectDirector?.playAssigned(fireEffects, "fire", { x: launch.x, y: launch.y, view: attacker.sprite, depth: 7, facing: attacker.direction, effectAnchors: attacker.asset.effectAnchors || {} });
      this.projectileSprite.setPosition(launch.x, launch.y).setVisible(true);
      if (this.projectileAnimationKey && this.anims.exists(this.projectileAnimationKey)) this.projectileSprite.play(this.projectileAnimationKey);
      const state = { progress: 0 };
      const travelDistance = Math.abs(defender.sprite.x - launch.x);
      const travelDuration = clamp((travelDistance / Math.max(80, Number(profile.projectileSpeed) || 360)) * 1000, 320, 1800);
      this.tweens.add({ targets: state, progress: 1, duration: travelDuration, ease: "Linear", onUpdate: () => {
        const offset = getProjectileTrajectoryOffset({ type: profile.projectileTrajectoryType || "arc", progress: state.progress, height: profile.projectileHeight || 0, curveX: profile.projectileCurveX || 0, curveY: profile.projectileCurveY ?? 110, targetX: 0, targetY: 0, points: profile.projectilePathPoints || null });
        const targetBounds = defender.sprite.getBounds();
        const impactAnchor = this.previewData?.projectileImpactAnchor || defender.asset.projectileImpactAnchor;
        const impactPoint = resolveProjectileImpactPoint({ x: targetBounds.x, y: targetBounds.y, width: targetBounds.width, height: targetBounds.height }, impactAnchor) || { x: targetBounds.centerX, y: targetBounds.centerY };
        const targetX = impactPoint.x;
        const targetY = impactPoint.y;
        this.projectileSprite.setPosition(launch.x + (targetX - launch.x) * state.progress + offset.x, launch.y + (targetY - launch.y) * state.progress - offset.y);
      }, onComplete: () => { this.projectileSprite?.setVisible(false); hit(); } });
    } else {
      const fireEffects = attackerEffects.filter((id) => getEffect(id)?.trigger === "fire");
      if (fireEffects.length) this.effectDirector?.playAssigned(fireEffects, "fire", { x: attacker.sprite.x + attacker.direction * 42, y: attacker.sprite.y - 24, view: attacker.sprite, depth: 7, facing: attacker.direction, effectAnchors: attacker.asset.effectAnchors || {} });
      this.time.delayedCall(attackDuration * 0.35, hit);
    }
    this.time.delayedCall(attackDuration, () => {
      if (!this.sys.isActive()) return;
      this.applyIdle(attacker);
      if (this.previewData?.playing) this.playAttackSequence();
    });
  }

  update() {}
  shutdown() {
    this.stopSequence();
    this.effectDirector?.destroy();
    this.effectDirector = null;
  }
}
