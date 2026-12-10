import {
  createStudioAtlasAnimationDefinition,
  getStudioAtlasAnimationDefinitions,
  registerStudioTrimmedAtlasFrames
} from "./atlasRuntime.mjs";

const TEXTURE_PREFIX = "studio-atlas-preview-texture-";
const ANIMATION_PREFIX = "studio-atlas-preview-animation-";
const WIDTH = 960;
const HEIGHT = 540;

function getFrameName(reference) {
  const value = typeof reference === "string" || typeof reference === "number"
    ? reference
    : reference?.frame ?? reference?.name ?? reference?.index;
  return value == null ? null : String(value);
}

function normalizeFrame(frame) {
  const logicalWidth = Number(frame.logicalWidth ?? frame.sourceSize?.w ?? frame.sourceSize?.width ?? frame.width);
  const logicalHeight = Number(frame.logicalHeight ?? frame.sourceSize?.h ?? frame.sourceSize?.height ?? frame.height);
  const offsetX = Number(frame.offsetX ?? frame.spriteSourceSize?.x ?? 0);
  const offsetY = Number(frame.offsetY ?? frame.spriteSourceSize?.y ?? 0);
  return { ...frame, logicalWidth, logicalHeight, offsetX, offsetY };
}

export function registerStudioAtlasPreviewFrames(texture, atlasFrames) {
  if (!texture || typeof texture.add !== "function" || !Array.isArray(atlasFrames) || atlasFrames.length === 0) {
    throw new TypeError("Atlas preview requires a texture and at least one frame.");
  }
  for (const rawFrame of atlasFrames) {
    const frame = normalizeFrame(rawFrame);
    const name = String(frame.name ?? frame.index);
    if (!name || name === "__BASE") throw new TypeError("Atlas frame name is reserved or empty.");
    const geometry = [frame.x, frame.y, frame.width, frame.height, frame.logicalWidth, frame.logicalHeight, frame.offsetX, frame.offsetY];
    if (!geometry.every(Number.isFinite) || frame.x < 0 || frame.y < 0 ||
        frame.width < 1 || frame.height < 1 || frame.logicalWidth < 1 || frame.logicalHeight < 1 ||
        frame.offsetX < 0 || frame.offsetY < 0 ||
        frame.offsetX + (frame.rotated ? frame.height : frame.width) > frame.logicalWidth ||
        frame.offsetY + (frame.rotated ? frame.width : frame.height) > frame.logicalHeight) {
      throw new RangeError("Atlas frame " + name + " has invalid trim geometry.");
    }
    if (typeof texture.has === "function" && texture.has(name)) {
      throw new TypeError("Phaser already contains Atlas preview frame " + name + ".");
    }
    const added = texture.add(name, 0, frame.x, frame.y, frame.width, frame.height);
    if (!added) throw new TypeError("Could not register Atlas preview frame " + name + ".");
    if (frame.rotated) {
      if (typeof added.setRotation !== "function") {
        throw new TypeError("Phaser cannot register rotated Atlas frame " + name + ".");
      }
      added.setRotation(1);
    }
    const needsTrim = frame.trimmed === true || frame.offsetX !== 0 || frame.offsetY !== 0 ||
      frame.logicalWidth !== (frame.rotated ? frame.height : frame.width) ||
      frame.logicalHeight !== (frame.rotated ? frame.width : frame.height);
    if (needsTrim) {
      if (typeof added.setTrim !== "function") throw new TypeError("Phaser cannot register trim metadata for Atlas frame " + name + ".");
      added.setTrim(frame.logicalWidth, frame.logicalHeight, frame.offsetX, frame.offsetY,
        frame.rotated ? frame.height : frame.width, frame.rotated ? frame.width : frame.height);
    }
  }
  return true;
}

export function createStudioAtlasPreviewScene(Phaser, {
  asset,
  image,
  atlasFrames,
  initialAnimations,
  onReady,
  onFrame,
  onComplete,
  onError
}) {
  if (!Phaser?.Scene) throw new TypeError("Phaser.Scene is required to create the Atlas preview.");
  const textureKey = TEXTURE_PREFIX + String(asset?.id || "asset").replace(/[^a-zA-Z0-9_-]/g, "-");
  const keyPrefix = ANIMATION_PREFIX + String(asset?.id || "asset").replace(/[^a-zA-Z0-9_-]/g, "-");
  return class StudioAtlasPreviewScene extends Phaser.Scene {
    constructor() {
      super({ key: "StudioAtlasPreviewScene" });
      this.atlasAsset = asset;
      this.atlasImage = image;
      this.atlasFrames = atlasFrames;
      this.animationsData = initialAnimations || {};
      this.textureKey = textureKey;
      this.keyPrefix = keyPrefix;
      this.animationName = "";
      this.lastSeekToken = -1;
      this.sprite = null;
    }

    create() {
      try {
        this.cameras.main.setBackgroundColor("#263b2b");
        this.add.ellipse(WIDTH / 2, HEIGHT * 0.88, 360, 34, 0x07120b, 0.28);
        const texture = this.textures.addImage(this.textureKey, this.atlasImage);
        if (!texture) throw new TypeError("Phaser could not create a texture from the loaded Atlas image.");
        registerStudioAtlasPreviewFrames(texture, this.atlasFrames);
        this.registerAnimations(this.animationsData);
        const firstName = Object.keys(this.animationsData).find((name) =>
          Array.isArray(this.animationsData[name]?.frames) && this.animationsData[name].frames.length
        );
        if (!firstName) throw new TypeError("Atlas has no non-empty animation to preview.");
        const firstReference = this.animationsData[firstName].frames[0];
        const firstFrameName = getFrameName(firstReference);
        if (!texture.has(firstFrameName)) throw new TypeError("Atlas animation references missing frame " + firstFrameName + ".");
        this.sprite = this.add.sprite(WIDTH / 2, HEIGHT * 0.86, this.textureKey, firstFrameName)
          .setOrigin(0.5, 1);
        this.fitSprite();
        this.sprite.on("animationupdate", (animation, animationFrame) => {
          const index = Number(animationFrame?.index);
          if (Number.isInteger(index)) onFrame?.(this.animationName, index);
        });
        this.sprite.on("animationcomplete", () => onComplete?.(this.animationName));
        this.events.emit("atlas-preview-ready");
        onReady?.();
      } catch (error) {
        onError?.(error);
        this.events.emit("atlas-preview-error", error);
      }
    }

    fitSprite() {
      if (!this.sprite) return;
      const logicalWidth = Math.max(1, ...this.atlasFrames.map((frame) =>
        Number(frame.logicalWidth ?? frame.sourceSize?.w ?? frame.width) || 1));
      const logicalHeight = Math.max(1, ...this.atlasFrames.map((frame) =>
        Number(frame.logicalHeight ?? frame.sourceSize?.h ?? frame.height) || 1));
      const scale = Math.min(300 / logicalWidth, 330 / logicalHeight);
      this.sprite.setScale(scale);
    }

    registerAnimations(animations) {
      for (const name of Object.keys(this.animationsData || {})) {
        const key = this.keyPrefix + "-" + name;
        if (this.anims.exists(key)) this.anims.remove(key);
      }
      this.animationsData = animations || {};
      const definitions = getStudioAtlasAnimationDefinitions(this.atlasAsset, this.textureKey, this.keyPrefix);
      const currentDefinitions = Object.keys(this.animationsData).map((name) =>
        createStudioAtlasAnimationDefinition({ ...this.atlasAsset, atlasAnimations: this.animationsData }, this.textureKey, name, this.keyPrefix)
      ).filter(Boolean);
      const texture = this.textures.get(this.textureKey);
      for (const definition of currentDefinitions.length ? currentDefinitions : definitions) {
        const missing = definition.frames.find((frame) => !texture.has(String(frame.frame)));
        if (missing) throw new TypeError("Animation " + definition.key + " references missing Atlas frame " + missing.frame + ".");
        if (!this.anims.exists(definition.key)) this.anims.create(definition);
      }
    }

    setPreview({ animationName, playing, speed = 1, frameIndex = 0, flipX = false, zoom = 1, animations, seekToken = 0 }) {
      if (!this.sprite) return;
      if (animations && animations !== this.animationsData) {
        this.registerAnimations(animations);
        this.animationName = "";
      }
      const clip = this.animationsData?.[animationName];
      if (!clip?.frames?.length) {
        this.sprite.anims.stop();
        return;
      }
      const key = this.keyPrefix + "-" + animationName;
      if (this.animationName !== animationName || this.sprite.anims.currentAnim?.key !== key) {
        this.sprite.anims.stop();
        this.sprite.play(key);
        this.animationName = animationName;
        this.lastSeekToken = -1;
      }
      this.sprite.setFlipX(Boolean(flipX));
      this.sprite.anims.timeScale = Math.max(0.1, Math.min(4, Number(speed) || 1));
      this.cameras.main.setZoom(Math.max(0.5, Math.min(2, Number(zoom) || 1)));
      if (seekToken !== this.lastSeekToken) {
        const boundedIndex = Math.max(0, Math.min(clip.frames.length - 1, Number(frameIndex) || 0));
        this.sprite.anims.setProgress(clip.frames.length <= 1 ? 0 : boundedIndex / (clip.frames.length - 1));
        this.lastSeekToken = seekToken;
      }
      if (playing) {
        if (this.sprite.anims.isPaused) this.sprite.anims.resume();
        else if (!this.sprite.anims.isPlaying) this.sprite.play(key);
      } else {
        this.sprite.anims.pause();
      }
    }

    shutdown() {
      this.sprite?.destroy();
      this.sprite = null;
      if (this.textures.exists(this.textureKey)) this.textures.remove(this.textureKey);
      for (const name of Object.keys(this.animationsData || {})) {
        const key = this.keyPrefix + "-" + name;
        if (this.anims.exists(key)) this.anims.remove(key);
      }
    }
  };
}

export const STUDIO_ATLAS_PREVIEW_SIZE = Object.freeze({ width: WIDTH, height: HEIGHT });
