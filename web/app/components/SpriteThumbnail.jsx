"use client";

import { useEffect, useRef } from "react";
import { resolveSpriteThumbnailGrid } from "../../game/studio/spriteSheetGrid.mjs";

function ContainedSpriteFrame({ src, rows, columns, frameCount, alt, className, decorative, onError }) {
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

      const context = canvas.getContext("2d");
      const size = 96;
      const scale = Math.min(size / frameWidth, size / frameHeight) * 0.9;
      const width = frameWidth * scale;
      const height = frameHeight * scale;
      canvas.width = size;
      canvas.height = size;
      context.clearRect(0, 0, size, size);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, frameWidth, frameHeight,
        (size - width) / 2, (size - height) / 2, width, height);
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
  }, [src, rows, columns, frameCount, onError]);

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
  fit = "cover"
}) {
  if (!src) return null;
  const count = Math.max(1, Number(frameCount) || (Number(rows) || 1) * (Number(columns) || 1));
  const isSpriteSheet = count > 1;
  if (!isSpriteSheet) {
    return <img className={className} src={src} alt={decorative ? "" : alt}
      aria-hidden={decorative ? true : undefined} loading={loading} onError={onError}
      style={fit === "contain" ? { objectFit: "contain" } : undefined} />;
  }
  if (fit === "contain") {
    return <ContainedSpriteFrame src={src} rows={rows} columns={columns} frameCount={count} alt={alt}
      className={className} decorative={decorative} loading={loading} onError={onError} />;
  }
  const grid = resolveSpriteThumbnailGrid(count, rows, columns);
  return <span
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
  />;
}
