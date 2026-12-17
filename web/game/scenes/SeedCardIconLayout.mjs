export const SEED_CARD_ICON_FILL = 0.97;
export const SEED_CARD_WIDTH = 68;
export const SEED_CARD_ICON_AREA_HEIGHT = 52;

/**
 * Fit the visible plant pixels into the seed-card artwork area without
 * changing the plant's aspect ratio. Trim offsets are included so the visible
 * subject, rather than the source frame, is centered in the card.
 */
export function calculateSeedCardIconLayout(frame, bounds) {
  const width = Math.max(1, Number(bounds?.width) || 0);
  const height = Math.max(1, Number(bounds?.height) || 0);
  const sourceWidth = Math.max(1, Number(frame?.sourceSizeW || frame?.realWidth || frame?.width) || width);
  const sourceHeight = Math.max(1, Number(frame?.sourceSizeH || frame?.realHeight || frame?.height) || height);
  const trimX = frame?.trimmed ? (Number(frame.spriteSourceSizeX) || 0) : 0;
  const trimY = frame?.trimmed ? (Number(frame.spriteSourceSizeY) || 0) : 0;
  const minX = Number(bounds?.minX) || 0;
  const minY = Number(bounds?.minY) || 0;
  const maxX = Number.isFinite(Number(bounds?.maxX)) ? Number(bounds.maxX) : width - 1;
  const maxY = Number.isFinite(Number(bounds?.maxY)) ? Number(bounds.maxY) : height - 1;
  const visibleWidth = Math.max(1, maxX - minX + 1);
  const visibleHeight = Math.max(1, maxY - minY + 1);
  const targetWidth = SEED_CARD_WIDTH * SEED_CARD_ICON_FILL;
  const targetHeight = SEED_CARD_ICON_AREA_HEIGHT * SEED_CARD_ICON_FILL;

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
