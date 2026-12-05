export function calculateUniformFitScale(sourceWidth, sourceHeight, options = {}) {
  const width = Number(sourceWidth);
  const height = Number(sourceHeight);
  const fitWidth = Number(options.fitWidth ?? 360);
  const fitHeight = Number(options.fitHeight ?? 298);
  const baseScale = Number(options.baseScale ?? 1);
  if (!Number.isFinite(width) || width <= 0 ||
      !Number.isFinite(height) || height <= 0 ||
      !Number.isFinite(fitWidth) || fitWidth <= 0 ||
      !Number.isFinite(fitHeight) || fitHeight <= 0 ||
      !Number.isFinite(baseScale) || baseScale <= 0) {
    throw new TypeError("Uniform fit scale requires positive finite dimensions.");
  }
  return baseScale * Math.min(fitWidth / width, fitHeight / height);
}

export function calculateCutoutUniformScale(outputWidth, outputHeight, options = {}) {
  const width = Number(outputWidth);
  const height = Number(outputHeight);
  const fitWidth = Number(options.fitWidth ?? 360);
  const fitHeight = Number(options.fitHeight ?? 298);
  const baseScale = Number(options.baseScale ?? 0.918);
  if (!Number.isFinite(width) || width <= 0 ||
      !Number.isFinite(height) || height <= 0 ||
      !Number.isFinite(fitWidth) || fitWidth <= 0 ||
      !Number.isFinite(fitHeight) || fitHeight <= 0 ||
      !Number.isFinite(baseScale) || baseScale <= 0) {
    throw new TypeError("Cutout uniform scale requires positive finite dimensions.");
  }
  return calculateUniformFitScale(width, height, { fitWidth, fitHeight, baseScale });
}
