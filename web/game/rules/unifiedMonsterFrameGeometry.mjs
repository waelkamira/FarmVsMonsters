function finitePositive(value, fallback = 1) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

export function resolveUnifiedMonsterFrameGeometry({
  visibleBounds,
  frameData = {},
  fallbackFrameWidthPx,
  fallbackFrameHeightPx,
  spriteScaleX = 1,
  spriteScaleY = 1,
  parentScaleX = 1,
  parentScaleY = 1,
  flipX = false
} = {}) {
  if (!visibleBounds || !Number.isFinite(Number(visibleBounds.left)) ||
      !Number.isFinite(Number(visibleBounds.top))) {
    throw new TypeError("Visible Atlas frame bounds are required.");
  }
  const scaleX = Math.max(0.0001, Math.abs(finitePositive(spriteScaleX) * finitePositive(parentScaleX)));
  const scaleY = Math.max(0.0001, Math.abs(finitePositive(spriteScaleY) * finitePositive(parentScaleY)));
  const sourceSize = frameData?.sourceSize || {};
  const spriteSourceSize = frameData?.spriteSourceSize || {};
  const frameWidthPx = finitePositive(
    sourceSize.w || sourceSize.width || fallbackFrameWidthPx,
    Math.max(1, Number(visibleBounds.width) || 1) / scaleX
  );
  const frameHeightPx = finitePositive(
    sourceSize.h || sourceSize.height || fallbackFrameHeightPx,
    Math.max(1, Number(visibleBounds.height) || 1) / scaleY
  );
  const trimX = Math.max(0, Number(spriteSourceSize.x) || 0);
  const trimY = Math.max(0, Number(spriteSourceSize.y) || 0);
  const trimWidth = finitePositive(spriteSourceSize.w || spriteSourceSize.width, frameWidthPx);
  const visibleOffsetX = flipX ? frameWidthPx - trimX - trimWidth : trimX;
  const left = Number(visibleBounds.left) - visibleOffsetX * scaleX;
  const top = Number(visibleBounds.top) - trimY * scaleY;
  const width = frameWidthPx * scaleX;
  const height = frameHeightPx * scaleY;
  return {
    frameWidthPx,
    frameHeightPx,
    scaleX,
    scaleY,
    flipX: Boolean(flipX),
    left,
    top,
    width,
    height,
    centerX: left + width * 0.5,
    centerY: top + height * 0.5
  };
}
