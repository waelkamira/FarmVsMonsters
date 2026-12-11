function frameGeometry(frame) {
  const packed = frame?.frame && typeof frame.frame === "object" ? frame.frame : frame || {};
  const x = Number(packed.x ?? frame?.x);
  const y = Number(packed.y ?? frame?.y);
  const width = Number(packed.w ?? packed.width ?? frame?.w ?? frame?.width);
  const height = Number(packed.h ?? packed.height ?? frame?.h ?? frame?.height);
  const rotated = frame?.rotated === true;
  const sourceWidth = rotated ? height : width;
  const sourceHeight = rotated ? width : height;
  const logicalWidth = Number(frame?.logicalWidth ?? frame?.sourceSize?.w ?? frame?.sourceSize?.width ?? sourceWidth);
  const logicalHeight = Number(frame?.logicalHeight ?? frame?.sourceSize?.h ?? frame?.sourceSize?.height ?? sourceHeight);
  const offsetX = Number(frame?.offsetX ?? frame?.spriteSourceSize?.x ?? 0);
  const offsetY = Number(frame?.offsetY ?? frame?.spriteSourceSize?.y ?? 0);
  const values = [x, y, width, height, logicalWidth, logicalHeight, offsetX, offsetY];
  if (!values.every(Number.isFinite) || x < 0 || y < 0 || width < 1 || height < 1 ||
      logicalWidth < 1 || logicalHeight < 1 || offsetX < 0 || offsetY < 0 ||
      offsetX + sourceWidth > logicalWidth || offsetY + sourceHeight > logicalHeight) {
    throw new RangeError("Atlas preview frame has invalid packed or trim geometry.");
  }
  return { x, y, width, height, rotated, sourceWidth, sourceHeight, logicalWidth, logicalHeight, offsetX, offsetY };
}

export function drawStudioAtlasPreviewFrame(context, image, frame, viewport, options = {}) {
  if (!context || !image || !frame || !viewport) throw new TypeError("Atlas preview requires a context, image, frame, and viewport.");
  const geometry = frameGeometry(frame);
  const imageWidth = Number(image.naturalWidth || image.width);
  const imageHeight = Number(image.naturalHeight || image.height);
  if (geometry.x + geometry.width > imageWidth || geometry.y + geometry.height > imageHeight) {
    throw new RangeError("Atlas preview frame exceeds the source image bounds.");
  }
  const width = Math.max(1, Number(viewport.width) || 1);
  const height = Math.max(1, Number(viewport.height) || 1);
  const zoom = Math.max(0.5, Math.min(4, Number(options.zoom) || 1));
  const fitWidth = Number(options.fitBounds?.width) > 0 ? Number(options.fitBounds.width) : geometry.logicalWidth;
  const fitHeight = Number(options.fitBounds?.height) > 0 ? Number(options.fitBounds.height) : geometry.logicalHeight;
  const fit = Math.min((width * 0.72) / fitWidth, (height * 0.76) / fitHeight);
  const scale = Math.max(0.01, fit * zoom);
  const drawWidth = geometry.sourceWidth * scale;
  const drawHeight = geometry.sourceHeight * scale;
  const logicalWidth = geometry.logicalWidth * scale;
  const logicalHeight = geometry.logicalHeight * scale;
  const left = (width - fitWidth * scale) / 2 + geometry.offsetX * scale;
  const top = height * 0.82 - fitHeight * scale + geometry.offsetY * scale;

  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = "#263b2b";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "rgba(5, 15, 8, .25)";
  context.beginPath();
  context.ellipse(width / 2, height * 0.84, Math.min(width * 0.22, 130), Math.max(4, height * 0.025), 0, 0, Math.PI * 2);
  context.fill();
  context.imageSmoothingEnabled = true;
  if (options.flipX) {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  if (geometry.rotated) {
    context.translate(left + drawWidth, top);
    context.rotate(-Math.PI / 2);
    context.drawImage(image, geometry.x, geometry.y, geometry.width, geometry.height,
      0, 0, drawHeight, drawWidth);
  } else {
    context.drawImage(image, geometry.x, geometry.y, geometry.width, geometry.height,
      left, top, drawWidth, drawHeight);
  }
  context.restore();
  return true;
}
