"use client";

import { useEffect, useRef } from "react";
import { resolveSpriteThumbnailGrid } from "../../game/studio/spriteSheetGrid.mjs";

function ContainedSpriteFrame({ src, rows, columns, frameCount, alt, className, decorative, onError, viewportWidth = 96, viewportHeight = 96, fitPadding = 0.95 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let active = true;
    const canvas = canvasRef.current;
    if (!canvas || !src) return () => { active = false; };

    const image = new window.Image();
    image.onload = () => {
      if (!active) return;
      const grid = resolveSpriteThumbnailGrid(frameCount, rows, columns);
      const frameWidth = image.naturalWidth / grid.columns;
      const frameHeight = image.naturalHeight / grid.rows;
      if (!(frameWidth > 0 && frameHeight > 0)) {
        onError?.();
        return;
      }

      const context = canvas.getContext("2d", { willReadFrequently: true });
      const sizeWidth = Math.max(1, Number(viewportWidth) || 96);
      const sizeHeight = Math.max(1, Number(viewportHeight) || 96);
      const source = document.createElement("canvas");
      source.width = Math.max(1, Math.floor(frameWidth));
      source.height = Math.max(1, Math.floor(frameHeight));
      const sourceContext = source.getContext("2d", { willReadFrequently: true });
      sourceContext.drawImage(image, 0, 0, frameWidth, frameHeight, 0, 0, source.width, source.height);
      let bounds = { left: 0, top: 0, right: source.width, bottom: source.height };
      try {
        const pixels = sourceContext.getImageData(0, 0, source.width, source.height).data;
        let left = source.width, top = source.height, right = -1, bottom = -1;
        for (let y = 0; y < source.height; y += 1) {
          for (let x = 0; x < source.width; x += 1) {
            if (pixels[(y * source.width + x) * 4 + 3] > 8) {
              if (x < left) left = x;
              if (x > right) right = x;
              if (y < top) top = y;
              if (y > bottom) bottom = y;
            }
          }
        }
        if (right >= left && bottom >= top) bounds = { left, top, right: right + 1, bottom: bottom + 1 };
      } catch { /* Keep the complete first frame when pixel access is restricted. */ }
      const visibleWidth = bounds.right - bounds.left;
      const visibleHeight = bounds.bottom - bounds.top;
      const scale = Math.min(sizeWidth * fitPadding / visibleWidth, sizeHeight * fitPadding / visibleHeight);
      const width = visibleWidth * scale;
      const height = visibleHeight * scale;
      canvas.width = sizeWidth;
      canvas.height = sizeHeight;
      context.clearRect(0, 0, sizeWidth, sizeHeight);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(source, bounds.left, bounds.top, visibleWidth, visibleHeight,
        (sizeWidth - width) / 2, (sizeHeight - height) / 2, width, height);
    };
    image.onerror = () => {
      if (active) onError?.();
    };
    image.src = src;

    return () => {
      active = false;
      image.onload = null;
      image.onerror = null;
    };
  }, [src, rows, columns, frameCount, onError, viewportWidth, viewportHeight, fitPadding]);

  return <canvas
    ref={canvasRef}
    className={className}
    role={decorative ? undefined : "img"}
    aria-label={decorative ? undefined : alt}
    aria-hidden={decorative ? true : undefined}
    data-thumbnail-fit="contain"
    style={{ display: "block", width: "100%", height: "100%", objectFit: "contain" }}
  />;
}

export default function SpriteThumbnail({
  src,
  rows = 1,
  columns = 1,
  frameCount,
  alt = "",
  className = "",
  decorative = false,
  loading = "lazy",
  onError,
  fit = "cover",
  viewportWidth = 96,
  viewportHeight = 96,
  fitPadding = 0.95
}) {
  if (!src) return null;
  const count = Math.max(1, Number(frameCount) || (Number(rows) || 1) * (Number(columns) || 1));
  const isSpriteSheet = count > 1;
  if (fit === "contain") {
    return <ContainedSpriteFrame src={src} rows={isSpriteSheet ? rows : 1} columns={isSpriteSheet ? columns : 1}
      frameCount={isSpriteSheet ? count : 1} alt={alt} className={className}
      decorative={decorative} onError={onError} viewportWidth={viewportWidth} viewportHeight={viewportHeight} fitPadding={fitPadding} />;
  }
  if (!isSpriteSheet) {
    return <img className={className} src={src} alt={decorative ? "" : alt}
      aria-hidden={decorative ? true : undefined} loading={loading} onError={onError} />;
  }
  const grid = resolveSpriteThumbnailGrid(count, rows, columns);
  return <>
    <span
      className={className + " is-sprite-sheet"}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : alt}
      aria-hidden={decorative ? true : undefined}
      style={{
        backgroundImage: `url("${src}")`,
        backgroundSize: `${grid.columns * 100}% ${grid.rows * 100}%`,
        backgroundPosition: "left top",
        backgroundRepeat: "no-repeat"
      }}
    />
    {onError && <img src={src} alt="" aria-hidden="true" tabIndex={-1}
      onError={onError} style={{ display: "none" }} />}
  </>;
}
