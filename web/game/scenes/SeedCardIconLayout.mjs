export const SEED_CARD_ICON_FILL = 0.97;
export const SEED_CARD_WIDTH = 82;
export const SEED_CARD_HEIGHT = 88;

/**
 * Fit the visible plant pixels into the seed-card artwork area without
 * changing the plant's aspect ratio. Phaser stores TexturePacker's logical
 * frame and trim offsets under Frame.data after setTrim(); accept that native
 * shape as well as the normalized fields used by importer-side callers.
 */
export function calculateSeedCardIconLayout(frame, bounds) {
  const width = Math.max(1, Number(bounds?.width) || 0);
  const height = Math.max(1, Number(bounds?.height) || 0);
  const sourceSize = frame?.data?.sourceSize || frame?.sourceSize || {};
  const spriteSourceSize = frame?.data?.spriteSourceSize || frame?.spriteSourceSize || {};
  const sourceWidth = Math.max(1, Number(
    frame?.sourceSizeW ?? frame?.realWidth ?? sourceSize.w ?? sourceSize.width ?? frame?.width
  ) || width);
  const sourceHeight = Math.max(1, Number(
    frame?.sourceSizeH ?? frame?.realHeight ?? sourceSize.h ?? sourceSize.height ?? frame?.height
  ) || height);
  const hasTrimMetadata = Boolean(frame?.trimmed || frame?.data?.spriteSourceSize || frame?.spriteSourceSize);
  const trimX = hasTrimMetadata
    ? (Number(frame?.spriteSourceSizeX ?? spriteSourceSize.x) || 0)
    : 0;
  const trimY = hasTrimMetadata
    ? (Number(frame?.spriteSourceSizeY ?? spriteSourceSize.y) || 0)
    : 0;
  const minX = Number(bounds?.minX) || 0;
  const minY = Number(bounds?.minY) || 0;
  const maxX = Number.isFinite(Number(bounds?.maxX)) ? Number(bounds.maxX) : width - 1;
  const maxY = Number.isFinite(Number(bounds?.maxY)) ? Number(bounds.maxY) : height - 1;
  const visibleWidth = Math.max(1, maxX - minX + 1);
  const visibleHeight = Math.max(1, maxY - minY + 1);
  const targetWidth = SEED_CARD_WIDTH * SEED_CARD_ICON_FILL;
  const targetHeight = SEED_CARD_HEIGHT * SEED_CARD_ICON_FILL;

  return {
    originX: Math.min(1, Math.max(0, (trimX + minX + visibleWidth / 2) / sourceWidth)),
    originY: Math.min(1, Math.max(0, (trimY + minY + visibleHeight / 2) / sourceHeight)),
    scale: Math.min(targetWidth / visibleWidth, targetHeight / visibleHeight),
    visibleWidth,
    visibleHeight,
    targetWidth,
    targetHeight
  };
}
