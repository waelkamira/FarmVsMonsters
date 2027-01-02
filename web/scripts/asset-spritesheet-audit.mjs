export function inspectSpritesheetFrameGrid(asset) {
  if (!asset || asset.type !== "spritesheet") return null;

  const frameWidth = asset.frameConfig?.frameWidth;
  const frameHeight = asset.frameConfig?.frameHeight;
  const margin = asset.frameConfig?.margin ?? 0;
  const spacing = asset.frameConfig?.spacing ?? 0;
  const width = asset.width;
  const height = asset.height;
  const issues = [];

  if (!Number.isSafeInteger(frameWidth) || frameWidth <= 0 ||
      !Number.isSafeInteger(frameHeight) || frameHeight <= 0) {
    issues.push("invalid-frame-size");
  }
  if (!Number.isSafeInteger(width) || width <= 0 ||
      !Number.isSafeInteger(height) || height <= 0) {
    issues.push("missing-image-dimensions");
  }
  if (!Number.isSafeInteger(margin) || margin < 0 ||
      !Number.isSafeInteger(spacing) || spacing < 0) {
    issues.push("invalid-frame-layout");
  }

  let columns = 0;
  let rows = 0;
  let frameCount = 0;
  if (issues.length === 0) {
    const usableWidth = width - (margin * 2);
    const usableHeight = height - (margin * 2);
    const columnPitch = frameWidth + spacing;
    const rowPitch = frameHeight + spacing;
    const widthWithTrailingSpacing = usableWidth + spacing;
    const heightWithTrailingSpacing = usableHeight + spacing;
    const derivedValues = [
      usableWidth, usableHeight, columnPitch, rowPitch,
      widthWithTrailingSpacing, heightWithTrailingSpacing
    ];
    if (!derivedValues.every(Number.isSafeInteger)) {
      issues.push("unsafe-frame-arithmetic");
    } else if (usableWidth < frameWidth || usableHeight < frameHeight) {
      issues.push("frame-exceeds-image");
    } else {
      columns = Math.floor(widthWithTrailingSpacing / columnPitch);
      rows = Math.floor(heightWithTrailingSpacing / rowPitch);
      frameCount = columns * rows;
      if (!Number.isSafeInteger(frameCount)) {
        columns = 0;
        rows = 0;
        frameCount = 0;
        issues.push("unsafe-frame-arithmetic");
      } else {
        const hasPartialColumns = (usableWidth - frameWidth) % columnPitch !== 0;
        const hasPartialRows = (usableHeight - frameHeight) % rowPitch !== 0;
        if (hasPartialColumns || hasPartialRows) issues.push("partial-frame-grid");
      }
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
    frameCount,
    issues
  };
}
