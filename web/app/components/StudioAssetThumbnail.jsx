"use client";

import { useEffect, useRef, useState } from "react";
import SpriteThumbnail from "./SpriteThumbnail.jsx";
import { drawStudioAtlasThumbnailFrame } from "../../game/studio/atlasPreview.mjs";

export default function StudioAssetThumbnail({ asset, src, fallbackSrc = "", alt = "", className = "", decorative = false }) {
  const canvasRef = useRef(null);
  const [failedSource, setFailedSource] = useState("");
  const displaySrc = failedSource === src && fallbackSrc && fallbackSrc !== src ? fallbackSrc : src;
  const failed = failedSource === displaySrc;
  const frames = Array.isArray(asset?.atlasFrames) ? asset.atlasFrames : [];
  const firstFrame = frames[0] || null;
  useEffect(() => {
    let active = true;
    const canvas = canvasRef.current;
    if (!displaySrc || !firstFrame || !canvas) return () => { active = false; };
    const image = new window.Image();
    image.onload = () => {
      if (!active) return;
      const rendered = drawStudioAtlasThumbnailFrame(canvas.getContext("2d"), image, firstFrame, { width: 96, height: 96 });
      if (!rendered) setFailedSource(displaySrc);
    };
    image.onerror = () => { if (active) setFailedSource(displaySrc); };
    image.src = displaySrc;
    return () => { active = false; image.onload = null; image.onerror = null; };
  }, [displaySrc, firstFrame]);
  if (firstFrame && failed) return <span className={"studio-atlas-thumb-fallback " + className} role={decorative ? undefined : "img"} aria-label={decorative ? undefined : alt || asset?.name || asset?.id}>🖼️</span>;
  if (firstFrame) {
    return <canvas ref={canvasRef} className={"studio-atlas-first-frame " + className}
      role={decorative ? undefined : "img"} aria-label={decorative ? undefined : alt || asset?.name || asset?.id}
      aria-hidden={decorative ? true : undefined}
      style={{ display: "block", width: "100%", height: "100%", objectFit: "contain" }} />;
  }
  return <SpriteThumbnail src={displaySrc} rows={asset?.spriteSheet ? asset.rows : 1}
    columns={asset?.spriteSheet ? asset.columns : 1}
    frameCount={asset?.spriteSheet ? asset.frameCount : 1}
    alt={alt || asset?.name || asset?.id} decorative={decorative} className={className} />;
}
