import {
  createStudioAtlasAnimationDefinition,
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
  const packedWidth = Number(frame.width);
  const packedHeight = Number(frame.height);
  const logicalWidth = Number(frame.logicalWidth ?? frame.sourceSize?.w ?? frame.sourceSize?.width ??
    (frame.rotated ? packedHeight : packedWidth));
  const logicalHeight = Number(frame.logicalHeight ?? frame.sourceSize?.h ?? frame.sourceSize?.height ??
    (frame.rotated ? packedWidth : packedHeight));
  const offsetX = Number(frame.offsetX ?? frame.spriteSourceSize?.x ?? 0);
  const offsetY = Number(frame.offsetY ?? frame.spriteSourceSize?.y ?? 0);
  return { ...frame, logicalWidth, logicalHeight, offsetX, offsetY };
}

export function prepareStudioAtlasPreviewSource(image, atlasFrames, createCanvas = () => document.createElement("canvas")) {
  if (!image || !Array.isArray(atlasFrames) || atlasFrames.length === 0) {
    throw new TypeError("Atlas preview requires a loaded image and frame metadata.");
  }
  const normalized = atlasFrames.map(normalizeFrame);
  const rotatedFrames = normalized.filter((frame) => frame.rotated === true);
  if (rotatedFrames.length === 0) return { source: image, frames: normalized };

  const imageWidth = Number(image.naturalWidth || image.width);
  const imageHeight = Number(image.naturalHeight || image.height);
  if (!Number.isFinite(imageWidth) || !Number.isFinite(imageHeight) || imageWidth < 1 || imageHeight < 1) {
    throw new TypeError("Atlas image dimensions are invalid.");
  }
  const extraWidth = rotatedFrames.reduce((total, frame) => total + frame.height + 2, 0);
  const extraHeight = Math.max(0, ...rotatedFrames.map((frame) => frame.width)) + 2;
  const canvas = createCanvas();
  canvas.width = imageWidth + extraWidth + 1;
  canvas.height = Math.max(imageHeight, extraHeight);
  const context = canvas.getContext("2d");
  if (!context) throw new TypeError("Could not create a canvas to normalize rotated Atlas frames.");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);

  let cursorX = imageWidth + 1;
  const frames = normalized.map((frame) => {
    if (frame.rotated !== true) return frame;
    const packedWidth = Number(frame.width);
    const packedHeight = Number(frame.height);
    if (![frame.x, frame.y, packedWidth, packedHeight].every(Number.isFinite) ||
        frame.x < 0 || frame.y < 0 || packedWidth < 1 || packedHeight < 1 ||
        frame.x + packedWidth > imageWidth || frame.y + packedHeight > imageHeight) {
      throw new RangeError("Rotated Atlas frame " + frame.name + " exceeds image bounds.");
    }
    const width = packedHeight;
    const height = packedWidth;
    const x = cursorX;
    const y = 0;
    context.save();
    context.translate(x, y + height);
    context.rotate(-Math.PI / 2);
    context.drawImage(image, frame.x, frame.y, packedWidth, packedHeight, 0, 0, height, width);
    context.restore();
    cursorX += width + 2;
    return {
      ...frame,
      x, y, width, height, rotated: false,
      spriteSourceSize: { ...(frame.spriteSourceSize || {}), x: frame.offsetX, y: frame.offsetY, w: width, h: height }
    };
  });
  return { source: canvas, frames };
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
    if (frame.rotated) throw new TypeError("Rotated Atlas frame " + name + " must be normalized before Phaser registration.");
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
  onError,
  createCanvas,
  enablePreviewDrag = false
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
      this.lastReportedFrame = null;
      this.sprite = null;
      this.fitScale = 1;
      this.enablePreviewDrag = enablePreviewDrag === true;
    }

    create() {
      try {
        this.cameras.main.setBackgroundColor("#263b2b");
        this.shadow = this.add.ellipse(WIDTH / 2, HEIGHT * 0.76, 240, 28, 0x07120b, 0.28);
        const originalImage = this.atlasImage;
        const prepared = prepareStudioAtlasPreviewSource(originalImage, this.atlasFrames, createCanvas);
        this.atlasImage = prepared.source;
        this.atlasFrames = prepared.frames;
        const texture = prepared.source === originalImage
          ? this.textures.addImage(this.textureKey, prepared.source)
          : this.textures.addCanvas(this.textureKey, prepared.source);
        if (!texture) throw new TypeError("Phaser could not create a texture from the loaded Atlas image.");
        if (this.atlasAsset.atlasFormat === "custom-trimmed-atlas-json") {
          if (!registerStudioTrimmedAtlasFrames(texture, this.atlasFrames)) {
            throw new TypeError("Phaser could not register the custom-trimmed Atlas frames.");
          }
        } else {
          registerStudioAtlasPreviewFrames(texture, this.atlasFrames);
        }
        this.registerAnimations(this.animationsData);
        const firstName = Object.keys(this.animationsData).find((name) =>
          Array.isArray(this.animationsData[name]?.frames) && this.animationsData[name].frames.length
        );
        if (!firstName) throw new TypeError("Atlas has no non-empty animation to preview.");
        const firstReference = this.animationsData[firstName].frames[0];
        const firstFrameName = getFrameName(firstReference);
        if (!texture.has(firstFrameName)) throw new TypeError("Atlas animation references missing frame " + firstFrameName + ".");
        // Keep the frame origin and camera focal point aligned so zoom is centered.
        this.sprite = this.add.sprite(WIDTH / 2, HEIGHT / 2, this.textureKey, firstFrameName)
          .setOrigin(0.5, 0.5);
        this.fitSprite();
        if (this.enablePreviewDrag) {
          this.sprite.setInteractive({ useHandCursor: true });
          this.input.setDraggable(this.sprite);
          this.input.on("drag", (_pointer, gameObject, dragX, dragY) => {
            if (gameObject !== this.sprite) return;
            this.sprite.setPosition(dragX, dragY);
            this.updateShadow();
          });
        }
        this.sprite.on("animationupdate", (animation, animationFrame) => {
          this.updateShadow();
          // setPreview() may synchronously emit animationupdate while React is
          // applying a seek or switching clips. Those programmatic events must
          // not feed state updates back into the React effect that caused them.
          if (this.applyingPreviewState) return;
          const index = Number(animationFrame?.index);
          if (!Number.isInteger(index)) return;
          const reportKey = this.animationName + ":" + index;
          if (this.lastReportedFrame === reportKey) return;
          this.lastReportedFrame = reportKey;
          onFrame?.(this.animationName, index);
        });
        this.sprite.on("animationcomplete", () => onComplete?.(this.animationName));
        this.events.emit("atlas-preview-ready");
        onReady?.(this);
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
      const scale = Math.min(360 / logicalWidth, 390 / logicalHeight);
      this.fitScale = scale;
      this.sprite.setScale(scale);
      this.updateShadow();
    }

    updateShadow() {
      if (!this.shadow || !this.sprite) return;
      const bounds = this.sprite.getBounds();
      const width = Math.max(160, Math.min(440, bounds.width * 1.35));
      const height = Math.max(22, Math.min(42, width * 0.095));
      this.shadow
        .setPosition(bounds.centerX, Math.min(HEIGHT - height, bounds.bottom + 34))
        .setSize(width, height);
    }

    registerAnimations(animations) {
      for (const name of Object.keys(this.animationsData || {})) {
        const key = this.keyPrefix + "-" + name;
        if (this.anims.exists(key)) this.anims.remove(key);
      }
      this.animationsData = animations || {};
      const definitions = Object.keys(this.animationsData).map((name) =>
        createStudioAtlasAnimationDefinition({ ...this.atlasAsset, atlasAnimations: this.animationsData }, this.textureKey, name, this.keyPrefix)
      ).filter(Boolean);
      const texture = this.textures.get(this.textureKey);
      for (const definition of definitions) {
        const missing = definition.frames.find((frame) => !texture.has(String(frame.frame)));
        if (missing) throw new TypeError("Animation " + definition.key + " references missing Atlas frame " + missing.frame + ".");
        if (!this.anims.exists(definition.key)) this.anims.create(definition);
      }
    }

    setPreview({ animationName, playing, repeat, speed = 1, frameIndex = 0, flipX = false, zoom = 1, characterScale = 1, animations, seekToken = 0 }) {
      if (!this.sprite) return;
      this.applyingPreviewState = true;
      try {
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
          // Clear a paused state before changing clips; Phaser may carry it across stop()/play().
          if (this.sprite.anims.isPaused) this.sprite.anims.resume();
          this.sprite.anims.stop();
          this.sprite.play(key);
          this.animationName = animationName;
          this.lastReportedFrame = null;
          this.lastSeekToken = -1;
        }
        this.sprite.setFlipX(Boolean(flipX));
        this.sprite.setScale(this.fitScale * Math.max(0.25, Math.min(10, Number(characterScale) || 1)));
        this.updateShadow();
        this.sprite.anims.timeScale = Math.max(0.1, Math.min(4, Number(speed) || 1));
        const shouldRepeat = repeat == null ? clip.loop === true : Boolean(repeat);
        // Phaser 3.90 maps setRepeat(-1) to its internal unbounded repeat counter.
        // Writing -1 directly to repeatCounter makes the animation complete instead.
        this.sprite.anims.setRepeat(shouldRepeat ? -1 : 0);
        this.cameras.main.centerOn(WIDTH / 2, HEIGHT / 2);
        this.cameras.main.setZoom(Math.max(0.5, Math.min(4, Number(zoom) || 1)));
        if (seekToken !== this.lastSeekToken) {
          const boundedIndex = Math.max(0, Math.min(clip.frames.length - 1, Number(frameIndex) || 0));
          this.sprite.anims.setProgress(clip.frames.length <= 1 ? 0 : boundedIndex / (clip.frames.length - 1));
          this.lastSeekToken = seekToken;
        }
        if (playing) {
          if (this.sprite.anims.isPaused) this.sprite.anims.resume();
          // Phaser can retain a paused state after switching clips; verify resume actually started it.
          if (!this.sprite.anims.isPlaying) this.sprite.play(key);
        } else {
          this.sprite.anims.pause();
        }
      } finally {
        this.applyingPreviewState = false;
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
