import farmerFrameConfig from "./farmer-frame-config.json" with { type: "json" };

export const FARMER_FRAME_PADDING = farmerFrameConfig.padding;

/**
 * Shared sizing rules for the farmer's independently authored animation sheets.
 * Use the tallest visible pose as the stable reference for each sheet.
 */
export function getFarmerSheetReferenceHeight(frameHeights = []) {
  const validHeights = frameHeights.filter((height) => Number.isFinite(height) && height > 0);
  return validHeights.length ? Math.max(...validHeights) : null;
}

export function resolveFarmerSheetScale(targetDisplayHeight, frameHeights = []) {
  if (!Number.isFinite(targetDisplayHeight) || targetDisplayHeight <= 0) return null;
  const referenceHeight = getFarmerSheetReferenceHeight(frameHeights);
  return referenceHeight ? targetDisplayHeight / referenceHeight : null;
}


export function resolveFarmerFrameOrigin(bounds, frame, options = {}) {
  if (!bounds || !frame) return null;
  if (!Number.isFinite(frame.width) || frame.width <= 0) return null;
  if (!Number.isFinite(frame.height) || frame.height <= 0) return null;
  if (!Number.isFinite(bounds.minX) || !Number.isFinite(bounds.maxX)) return null;
  if (!Number.isFinite(bounds.maxY)) return null;

  const x = (bounds.minX + bounds.maxX + 1) / (2 * frame.width);
  const preserveVerticalOffset = options.preserveVerticalOffset === true;
  const groundPadding = Number.isFinite(options.groundPadding) && options.groundPadding >= 0
    ? options.groundPadding
    : FARMER_FRAME_PADDING;
  const y = preserveVerticalOffset
    ? (frame.height - groundPadding) / frame.height
    : (bounds.maxY + 1) / frame.height;

  return {
    x: Math.max(0, Math.min(1, x)),
    y: Math.max(0, Math.min(1, y)),
  };
}
