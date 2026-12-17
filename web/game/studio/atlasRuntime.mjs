const ACTION_ALIASES = Object.freeze({
  idle: ["idle"],
  move: ["move", "walk", "run"],
  walk: ["walk", "move", "run"],
  run: ["run", "walk", "move"],
  attack: ["attack"],
  hit: ["hit", "hurt"],
  hurt: ["hurt", "hit"],
  death: ["death"],
  spawn: ["spawn"],
  victory: ["victory"]
});

export function resolveStudioAtlasAnimationName(asset, requestedState) {
  const animations = asset?.atlasAnimations;
  if (!animations || typeof animations !== "object") return null;
  const names = ACTION_ALIASES[requestedState] || [requestedState];
  return names.find((name) => Object.hasOwn(animations, name)) || null;
}

export function createStudioAtlasAnimationDefinition(asset, textureKey, animationName, keyPrefix) {
  const animation = asset?.atlasAnimations?.[animationName];
  if (!animation || !Array.isArray(animation.frames) || !animation.frames.length) return null;
  const frames = animation.frames.map((reference, index) => {
    const rawReference = typeof reference === "string" || typeof reference === "number"
      ? reference
      : reference?.frame ?? reference?.name ?? reference?.index;
    const atlasFrame = typeof rawReference === "number" ? asset?.atlasFrames?.[rawReference] : null;
    const frame = atlasFrame?.name ?? rawReference;
    const duration = Number(reference?.durationMs ?? reference?.duration ?? animation.frameDurationsMs?.[index]);
    return {
      key: textureKey,
      frame: String(frame),
      ...(Number.isFinite(duration) && duration > 0 ? { duration } : {})
    };
  });
  if (frames.some((frame) => frame.frame === "undefined")) return null;
  const definition = {
    key: keyPrefix + "-" + animationName,
    frames,
    frameRate: Number(animation.fps ?? asset.atlasFrameConfig?.fps) || 10
  };
  if (typeof animation.loop === "boolean") definition.repeat = animation.loop ? -1 : 0;
  return definition;
}

export function applyStudioAtlasLogicalBottomCenterOrigin(sprite, frame = sprite?.frame) {
  const logicalWidth = Number(frame?.realWidth);
  const logicalHeight = Number(frame?.realHeight);
  const croppedWidth = Number(frame?.width);
  const croppedHeight = Number(frame?.height);
  if (!sprite || typeof sprite.setOrigin !== "function" ||
      ![logicalWidth, logicalHeight, croppedWidth, croppedHeight].every(Number.isFinite) ||
      logicalWidth < 1 || logicalHeight < 1 || croppedWidth < 1 || croppedHeight < 1) return false;
  sprite.setOrigin(logicalWidth / (2 * croppedWidth), logicalHeight / croppedHeight);
  return true;
}

export function registerStudioTrimmedAtlasFrames(texture, frames) {
  if (!texture || typeof texture.add !== "function" || !Array.isArray(frames) || !frames.length) return false;
  for (const frame of frames) {
    const name = String(frame.name ?? frame.index);
    if (frame.rotated === true) {
      throw new TypeError("Atlas frame " + name + " is rotated, but Phaser 3.90 does not support rotated texture frames.");
    }
    // Custom trimmed Atlases use logicalWidth/offsetX; TexturePacker stores
    // the same geometry in sourceSize/spriteSourceSize. Normalize both here
    // so Phaser anchors the cropped pixels inside the original frame canvas.
    const logicalWidth = Number(frame.logicalWidth ?? frame.sourceSize?.w ?? frame.width);
    const logicalHeight = Number(frame.logicalHeight ?? frame.sourceSize?.h ?? frame.height);
    const offsetX = Number(frame.offsetX ?? frame.spriteSourceSize?.x ?? 0);
    const offsetY = Number(frame.offsetY ?? frame.spriteSourceSize?.y ?? 0);
    if (![logicalWidth, logicalHeight, offsetX, offsetY].every(Number.isFinite) ||
        logicalWidth < 1 || logicalHeight < 1 || offsetX < 0 || offsetY < 0) {
      throw new TypeError("Atlas frame " + name + " has invalid logical trim geometry.");
    }
    if (typeof texture.has === "function" && texture.has(name)) {
      const existing = texture.get(name);
      const sourceSize = existing?.data?.sourceSize;
      const spriteSourceSize = existing?.data?.spriteSourceSize;
      const matches = existing &&
        existing.cutX === frame.x && existing.cutY === frame.y &&
        existing.cutWidth === frame.width && existing.cutHeight === frame.height &&
        sourceSize?.w === logicalWidth && sourceSize?.h === logicalHeight &&
        spriteSourceSize?.x === offsetX && spriteSourceSize?.y === offsetY;
      if (matches) continue;
      if (name === "__BASE" || typeof texture.remove !== "function" || !texture.remove(name)) {
        throw new TypeError("Phaser already contains a conflicting Atlas frame " + name + ".");
      }
    }

    const added = texture.add(name, 0, frame.x, frame.y, frame.width, frame.height);
    if (!added || typeof added.setTrim !== "function") {
      throw new TypeError("Could not register trimmed Atlas frame " + name + " with Phaser.");
    }
    added.setTrim(
      logicalWidth,
      logicalHeight,
      offsetX,
      offsetY,
      frame.width,
      frame.height
    );
  }
  return true;
}

export function getStudioAtlasAnimationDefinitions(asset, textureKey, keyPrefix) {
  return Object.keys(asset?.atlasAnimations || {})
    .map((name) => createStudioAtlasAnimationDefinition(asset, textureKey, name, keyPrefix))
    .filter(Boolean);
}

export function getStudioAtlasFrameName(asset, index = 0) {
  return asset?.atlasFrames?.[index]?.name == null ? String(index) : String(asset.atlasFrames[index].name);
}
