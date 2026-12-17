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

export function registerStudioTrimmedAtlasFrames(texture, frames) {
  if (!texture || typeof texture.add !== "function" || !Array.isArray(frames) || !frames.length) return false;
  for (const frame of frames) {
    const name = String(frame.name ?? frame.index);
    if (frame.rotated === true) {
      throw new TypeError("Atlas frame " + name + " is rotated, but Phaser 3.90 does not support rotated texture frames.");
    }
    // TexturePacker stores trim geometry in sourceSize/spriteSourceSize,
    // while the custom Atlas importer also exposes normalized logicalWidth
    // and offsetX fields. Resolve both formats before registering Phaser data.
    const logicalWidth = Number(frame.logicalWidth ?? frame.sourceSize?.w ?? frame.sourceSize?.width ?? frame.width);
    const logicalHeight = Number(frame.logicalHeight ?? frame.sourceSize?.h ?? frame.sourceSize?.height ?? frame.height);
    const offsetX = Number(frame.offsetX ?? frame.spriteSourceSize?.x ?? 0);
    const offsetY = Number(frame.offsetY ?? frame.spriteSourceSize?.y ?? 0);
    const cropWidth = Number(frame.spriteSourceSize?.w ?? (frame.rotated ? frame.height : frame.width));
    const cropHeight = Number(frame.spriteSourceSize?.h ?? (frame.rotated ? frame.width : frame.height));
    if (![logicalWidth, logicalHeight, offsetX, offsetY, cropWidth, cropHeight].every(Number.isFinite) ||
        logicalWidth < 1 || logicalHeight < 1 || offsetX < 0 || offsetY < 0 || cropWidth < 1 || cropHeight < 1) {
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
        spriteSourceSize?.x === offsetX && spriteSourceSize?.y === offsetY &&
        spriteSourceSize?.w === cropWidth && spriteSourceSize?.h === cropHeight;
      if (matches) continue;
      if (name === "__BASE" || typeof texture.remove !== "function" || !texture.remove(name)) {
        throw new TypeError("Phaser already contains a conflicting Atlas frame " + name + ".");
      }
    }

    const added = texture.add(name, 0, frame.x, frame.y, frame.width, frame.height);
    if (!added || typeof added.setTrim !== "function") {
      throw new TypeError("Could not register trimmed Atlas frame " + name + " with Phaser.");
    }
    added.setTrim(logicalWidth, logicalHeight, offsetX, offsetY, cropWidth, cropHeight);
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


export function getStudioAtlasVisibleFrameSize(asset, requestedState = "idle") {
  const frames = Array.isArray(asset?.atlasFrames) ? asset.atlasFrames : [];
  if (!frames.length) return null;

  const animationName = resolveStudioAtlasAnimationName(asset, requestedState) ||
    resolveStudioAtlasAnimationName(asset, "move") ||
    resolveStudioAtlasAnimationName(asset, "walk");
  const references = animationName && Array.isArray(asset?.atlasAnimations?.[animationName]?.frames)
    ? asset.atlasAnimations[animationName].frames
    : null;
  const selectedFrames = references?.length
    ? references.map((reference) => {
        const raw = reference && typeof reference === "object"
          ? reference.frame ?? reference.name ?? reference.index
          : reference;
        return typeof raw === "number"
          ? frames.find((frame, index) => Number(frame.index ?? index) === raw) || frames[raw]
          : frames.find((frame) => String(frame.name ?? frame.index) === String(raw));
      }).filter(Boolean)
    : frames;

  if (!selectedFrames.length) return null;
  const widths = selectedFrames.map((frame) => Number(frame.spriteSourceSize?.w ?? frame.width));
  const heights = selectedFrames.map((frame) => Number(frame.spriteSourceSize?.h ?? frame.height));
  if (![...widths, ...heights].every((value) => Number.isFinite(value) && value > 0)) return null;
  return { width: Math.max(...widths), height: Math.max(...heights) };
}


export function getStudioAtlasFrameAnchor(asset, frameReference = 0) {
  const frames = Array.isArray(asset?.atlasFrames) ? asset.atlasFrames : [];
  const frame = typeof frameReference === "number"
    ? frames[frameReference]
    : frames.find((item) => String(item?.name ?? item?.index) === String(frameReference));
  if (!frame) return { x: 0.5, y: 1 };

  const pivot = frame.pivot;
  if (Number.isFinite(Number(pivot?.x)) && Number.isFinite(Number(pivot?.y)) &&
      Number(pivot.x) >= 0 && Number(pivot.x) <= 1 &&
      Number(pivot.y) >= 0 && Number(pivot.y) <= 1) {
    return { x: Number(pivot.x), y: Number(pivot.y) };
  }

  const sourceSize = frame.sourceSize || {};
  const spriteSourceSize = frame.spriteSourceSize || {};
  const logicalWidth = Number(frame.logicalWidth ?? sourceSize.w ?? sourceSize.width ?? frame.width);
  const logicalHeight = Number(frame.logicalHeight ?? sourceSize.h ?? sourceSize.height ?? frame.height);
  const cropWidth = Number(spriteSourceSize.w ?? (frame.rotated ? frame.height : frame.width));
  const cropHeight = Number(spriteSourceSize.h ?? (frame.rotated ? frame.width : frame.height));
  const offsetX = Number(frame.offsetX ?? spriteSourceSize.x ?? 0);
  const offsetY = Number(frame.offsetY ?? spriteSourceSize.y ?? 0);
  if (![logicalWidth, logicalHeight, cropWidth, cropHeight, offsetX, offsetY].every(Number.isFinite) ||
      logicalWidth <= 0 || logicalHeight <= 0 || cropWidth <= 0 || cropHeight <= 0) {
    return { x: 0.5, y: 1 };
  }

  return {
    x: Math.max(0, Math.min(1, (offsetX + cropWidth / 2) / logicalWidth)),
    y: Math.max(0, Math.min(1, (offsetY + cropHeight) / logicalHeight))
  };
}
