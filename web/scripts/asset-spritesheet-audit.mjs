export function inspectSpritesheetFrameGrid(asset) {
  if (!asset || asset.type !== "spritesheet") return null;

  const frameWidth = asset.frameConfig?.frameWidth;
  const frameHeight = asset.frameConfig?.frameHeight;
  const margin = asset.frameConfig?.margin ?? 0;
  const spacing = asset.frameConfig?.spacing ?? 0;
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
  if (!Number.isInteger(margin) || margin < 0 ||
      !Number.isInteger(spacing) || spacing < 0) {
    issues.push("invalid-frame-layout");
  }

  let columns = 0;
  let rows = 0;
  if (issues.length === 0) {
    const usableWidth = width - (margin * 2);
    const usableHeight = height - (margin * 2);
    if (usableWidth < frameWidth || usableHeight < frameHeight) {
      issues.push("frame-exceeds-image");
    } else {
      const columnPitch = frameWidth + spacing;
      const rowPitch = frameHeight + spacing;
      columns = Math.floor((usableWidth + spacing) / columnPitch);
      rows = Math.floor((usableHeight + spacing) / rowPitch);
      const hasPartialColumns = (usableWidth - frameWidth) % columnPitch !== 0;
      const hasPartialRows = (usableHeight - frameHeight) % rowPitch !== 0;
      if (hasPartialColumns || hasPartialRows) issues.push("partial-frame-grid");
    }
  }

  return {
    key: asset.key,
    url: asset.url,
    width,
    height,
    frameWidth,
    frameHeight,
    margin,
    spacing,
    columns,
    rows,
    frameCount: columns * rows,
    issues
  };
}
