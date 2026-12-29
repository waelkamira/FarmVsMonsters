"use client";

import { useEffect, useRef, useState } from "react";
import SpriteThumbnail from "./SpriteThumbnail.jsx";
import { drawStudioAtlasThumbnailFrame } from "../../game/studio/atlasPreview.mjs";

export default function StudioAssetThumbnail({ asset, src, fallbackSrc = "", alt = "", className = "", decorative = false, thumbnailFit = "cover", viewportWidth = 96, viewportHeight = 96, thumbnailPadding = 0.95 }) {
  const canvasRef = useRef(null);
  const [imageState, setImageState] = useState({ source: "", currentSrc: "", failed: false });
  const stateMatches = imageState.source === src;
  const displaySrc = stateMatches ? imageState.currentSrc : src;
  const failed = stateMatches && imageState.failed;
  const frames = Array.isArray(asset?.atlasFrames) ? asset.atlasFrames : [];
  const firstFrame = frames[0] || null;
  useEffect(() => {
    let active = true;
    const canvas = canvasRef.current;
    if (!displaySrc || !firstFrame || !canvas || failed) return () => { active = false; };
    const image = new window.Image();
    image.onload = () => {
      if (!active) return;
      const rendered = drawStudioAtlasThumbnailFrame(canvas.getContext("2d"), image, firstFrame, { width: viewportWidth, height: viewportHeight }, thumbnailPadding);
      if (!rendered) setImageState({ source: src, currentSrc: displaySrc, failed: true });
    };
    image.onerror = () => {
      if (!active) return;
      if (displaySrc === src && fallbackSrc && fallbackSrc !== src) {
        setImageState({ source: src, currentSrc: fallbackSrc, failed: false });
      } else {
        setImageState({ source: src, currentSrc: displaySrc, failed: true });
      }
    };
    image.src = displaySrc;
    return () => { active = false; image.onload = null; image.onerror = null; };
  }, [displaySrc, firstFrame, failed, src, fallbackSrc, viewportWidth, viewportHeight, thumbnailPadding]);
  useEffect(() => {
    let active = true;
    if (!displaySrc || firstFrame || failed) return () => { active = false; };
    const image = new window.Image();
    image.onload = () => {};
    image.onerror = () => {
      if (!active) return;
      if (displaySrc === src && fallbackSrc && fallbackSrc !== src) {
        setImageState({ source: src, currentSrc: fallbackSrc, failed: false });
      } else {
        setImageState({ source: src, currentSrc: displaySrc, failed: true });
      }
    };
    image.src = displaySrc;
    return () => { active = false; image.onload = null; image.onerror = null; };
  }, [displaySrc, firstFrame, failed, src, fallbackSrc]);
  const handleSpriteImageError = () => {
    if (displaySrc === src && fallbackSrc && fallbackSrc !== src) {
      setImageState({ source: src, currentSrc: fallbackSrc, failed: false });
    } else {
      setImageState({ source: src, currentSrc: displaySrc, failed: true });
    }
  };
  if (failed) return <span className={"studio-atlas-thumb-fallback " + className}
    role={decorative ? undefined : "img"} aria-label={decorative ? undefined : alt || asset?.name || asset?.id}>🖼️</span>;
  if (firstFrame) {
    return <canvas ref={canvasRef} className={"studio-atlas-first-frame " + className}
      role={decorative ? undefined : "img"} aria-label={decorative ? undefined : alt || asset?.name || asset?.id}
      aria-hidden={decorative ? true : undefined}
      style={{ display: "block", width: "100%", height: "100%", objectFit: "contain" }} />;
  }
  const rows = Math.max(1, Number(asset?.rows) || 1);
  const columns = Math.max(1, Number(asset?.columns) || 1);
  // Explicit false must not hide contradictory frame-grid metadata from legacy assets.
  const isSpriteSheet = asset?.spriteSheet === true ||
    Number(asset?.frameCount) > 1 || rows * columns > 1;
  const frameCount = isSpriteSheet ? Math.max(1, Number(asset?.frameCount) || rows * columns) : 1;
  return <SpriteThumbnail src={displaySrc} rows={isSpriteSheet ? rows : 1}
    columns={isSpriteSheet ? columns : 1} frameCount={frameCount}
    alt={alt || asset?.name || asset?.id} decorative={decorative} className={className} fit={thumbnailFit} viewportWidth={viewportWidth} viewportHeight={viewportHeight} fitPadding={thumbnailPadding} onError={handleSpriteImageError} />;
}
