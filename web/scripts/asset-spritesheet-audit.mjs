export function inspectSpritesheetFrameGrid(asset) {
  if (!asset || asset.type !== "spritesheet") return null;

  const frameWidth = asset.frameConfig?.frameWidth;
  const frameHeight = asset.frameConfig?.frameHeight;
  const width = asset.width;
  const height = asset.height;
  const issues = [];

  if (!Number.isInteger(frameWidth) || frameWidth <= 0 ||
      !Number.isInteger(frameHeight) || frameHeight <= 0) {
    issues.push("invalid-frame-size");
  }
  if (!Number.isInteger(width) || width <= 0 ||
      !Number.isInteger(height) || height <= 0) {
    issues.push("missing-image-dimensions");
  }

  if (issues.length === 0) {
    if (width < frameWidth || height < frameHeight) {
      issues.push("frame-exceeds-image");
    } else if (width % frameWidth !== 0 || height % frameHeight !== 0) {
      issues.push("partial-frame-grid");
    }
  }

  const columns = Number.isInteger(frameWidth) && frameWidth > 0 && Number.isInteger(width) && width > 0
    ? Math.floor(width / frameWidth)
    : 0;
  const rows = Number.isInteger(frameHeight) && frameHeight > 0 && Number.isInteger(height) && height > 0
    ? Math.floor(height / frameHeight)
    : 0;

  return {
    key: asset.key,
    url: asset.url,
    width,
    height,
    frameWidth,
    frameHeight,
    columns,
    rows,
    frameCount: columns * rows,
    issues
  };
}
