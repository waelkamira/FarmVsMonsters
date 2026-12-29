/** Maximum frames the Studio upload route accepts for one character sheet. */
export const STUDIO_UPLOAD_MAX_FRAMES = 24;
/** Maximum cells any sprite-sheet utility will slice (animation ranges, thumbnails). */
export const STUDIO_SHEET_MAX_CELLS = 100;

/**
 * A grid is valid when it can hold every frame and has no completely empty row.
 * Empty trailing cells in the LAST row are allowed (e.g. 7 frames in a 2×4 grid).
 */
export function isValidSpriteGrid(rows, columns, frameCount) {
  return Number.isInteger(rows) && Number.isInteger(columns) && Number.isInteger(frameCount) &&
    rows >= 1 && columns >= 1 && frameCount >= 1 &&
    rows * columns >= frameCount && (rows - 1) * columns < frameCount;
}

export function inferSpriteGrid(width, height, frameCount) {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 ||
      !Number.isInteger(frameCount) || frameCount < 1 || frameCount > STUDIO_UPLOAD_MAX_FRAMES) {
    throw new RangeError("Sprite Sheet dimensions must be positive and frame count must be between 1 and 24.");
  }

  let best = { rows: 1, columns: frameCount, score: Infinity };
  for (let rows = 1; rows <= frameCount; rows += 1) {
    const columns = Math.ceil(frameCount / rows);
    if (!isValidSpriteGrid(rows, columns, frameCount)) continue;
    const frameAspect = (width / columns) / (height / rows);
    const waste = (rows * columns - frameCount) / (rows * columns);
    // Exact grids win ties; a small penalty keeps padded grids as a fallback for counts like 7.
    const score = Math.abs(Math.log(frameAspect)) + waste * 0.15;
    if (score < best.score) best = { rows, columns, score };
  }

  return { rows: best.rows, columns: best.columns };
}

/**
 * Returns a human-readable warning when the image cannot be split into equal whole-pixel frames,
 * or null when it can. Uneven sheets make frames drift by up to 1px depending on the renderer.
 */
export function getSpriteSheetDivisibilityWarning(width, height, rows, columns) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || !Number.isInteger(rows) || !Number.isInteger(columns)) return null;
  if (rows < 1 || columns < 1) return null;
  const problems = [];
  if (width % columns !== 0) problems.push("العرض " + width + " لا ينقسم على " + columns + " أعمدة");
  if (height % rows !== 0) problems.push("الارتفاع " + height + " لا ينقسم على " + rows + " صفوف");
  return problems.length ? problems.join(" و") + ": قد يظهر اهتزاز بمقدار بكسل بين الإطارات." : null;
}

export function getSpriteFrameRectangles(width, height, rows, columns) {
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1 ||
      !Number.isInteger(rows) || rows < 1 || !Number.isInteger(columns) || columns < 1 ||
      rows * columns > STUDIO_SHEET_MAX_CELLS) {
    throw new RangeError("Sprite Sheet dimensions and grid must be positive integers.");
  }

  const frames = [];
  for (let index = 0; index < rows * columns; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = Math.floor((column * width) / columns);
    const y = Math.floor((row * height) / rows);
    const right = Math.floor(((column + 1) * width) / columns);
    const bottom = Math.floor(((row + 1) * height) / rows);
    frames.push({ index, x, y, width: right - x, height: bottom - y });
  }

  return frames;
}

export function resolveSpriteThumbnailGrid(frameCount, rows, columns) {
  const count = Math.max(1, Math.min(STUDIO_SHEET_MAX_CELLS, Number(frameCount) || 1));
  const safeRows = Math.max(1, Number(rows) || 1);
  const safeColumns = Math.max(1, Number(columns) || 1);
  // Partial last rows are valid: trust the authored grid instead of re-guessing a square layout.
  if (isValidSpriteGrid(safeRows, safeColumns, count)) {
    return { rows: safeRows, columns: safeColumns };
  }
  const fallbackColumns = Math.ceil(Math.sqrt(count));
  return { rows: Math.ceil(count / fallbackColumns), columns: fallbackColumns };
}


// Prefer the published plant catalog's animation grid when the static asset manifest
// only contains image dimensions and therefore cannot describe individual frames.
export function resolvePlantSpriteMetadata(source = {}, catalogPlant = {}) {
  const frame = source.frameConfig || {};
  const frameRows = frame.frameHeight && source.height
    ? Math.max(1, Math.floor(source.height / frame.frameHeight)) : 0;
  const frameColumns = frame.frameWidth && source.width
    ? Math.max(1, Math.floor(source.width / frame.frameWidth)) : 0;
  const rows = Number(source.rows) || frameRows || Number(catalogPlant.rows) || 1;
  const columns = Number(source.columns) || frameColumns || Number(catalogPlant.columns) || 1;
  const measuredFrameCount = frameRows && frameColumns ? frameRows * frameColumns : 0;
  const frameCount = Number(source.frameCount) || measuredFrameCount ||
    Number(catalogPlant.frameCount) || rows * columns;
  return {
    rows,
    columns,
    frameCount: Math.max(1, frameCount),
    spriteSheet: Boolean(source.spriteSheet || source.type === "spritesheet" ||
      catalogPlant.spriteSheet || frameCount > 1)
  };
}


// Prefer the Studio preview proxy, but retain the original public asset path as a
// client-side fallback when the proxy cannot serve a published or testing image.
export function resolveThumbnailSources(asset = {}) {
  // Stage references can outlive a library entry; treat a missing asset as an empty thumbnail.
  const source = asset && typeof asset === "object" ? asset : {};
  const sourceSrc = String(source.previewUrl || source.path || "");
  const fallbackSrc = source.path && source.path !== sourceSrc ? String(source.path) : "";
  return { primarySrc: sourceSrc, fallbackSrc };
}
