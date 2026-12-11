"use client";

import { useEffect, useMemo, useRef } from "react";
import { drawStudioAtlasPreviewFrame } from "../../game/studio/atlasPreviewRenderer.mjs";


function getLogicalBounds(frames) {
  return (Array.isArray(frames) ? frames : []).reduce((bounds, frame) => {
    const packed = frame?.frame && typeof frame.frame === "object" ? frame.frame : frame || {};
    const packedWidth = Number(packed.w ?? packed.width ?? frame?.width);
    const packedHeight = Number(packed.h ?? packed.height ?? frame?.height);
    const width = Number(frame?.logicalWidth ?? frame?.sourceSize?.w ?? frame?.sourceSize?.width ??
      (frame?.rotated === true ? packedHeight : packedWidth));
    const height = Number(frame?.logicalHeight ?? frame?.sourceSize?.h ?? frame?.sourceSize?.height ??
      (frame?.rotated === true ? packedWidth : packedHeight));
    return {
      width: Number.isFinite(width) && width > 0 ? Math.max(bounds.width, width) : bounds.width,
      height: Number.isFinite(height) && height > 0 ? Math.max(bounds.height, height) : bounds.height
    };
  }, { width: 1, height: 1 });
}

function resolveFrame(reference, frames) {
  const raw = reference && typeof reference === "object"
    ? (reference.frame ?? reference.name ?? reference.index)
    : reference;
  if (typeof raw === "number" && Number.isInteger(raw)) return frames[raw] || null;
  if (raw == null) return null;
  const name = String(raw);
  return frames.find((frame, index) =>
    String(frame.name ?? index) === name || String(frame.index ?? index) === name
  ) || null;
}

function frameDuration(clip, reference, index, speed) {
  const declared = clip?.frameDurationsMs?.[index] ??
    (reference && typeof reference === "object" ? reference.durationMs ?? reference.duration : null);
  const fallback = 1000 / Math.max(0.1, Number(clip?.fps) || 10);
  return Math.max(16, Number(declared) > 0 ? Number(declared) : fallback) / Math.max(0.1, Number(speed) || 1);
}

export default function AtlasPreviewCanvas({
  image, frames, animations, animationName, playing, repeat, speed = 1,
  frameIndex = 0, seekToken = 0, flipX = false, zoom = 1,
  onFrame, onComplete, onError
}) {
  const fitBounds = useMemo(() => getLogicalBounds(frames), [frames]);
  const canvasRef = useRef(null);
  const latestRef = useRef(null);
  useEffect(() => {
    latestRef.current = {
      image, frames, animations, animationName, playing, repeat, speed, fitBounds,
      frameIndex, seekToken, flipX, zoom, onFrame, onComplete, onError
    };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const context = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !host || !context) return undefined;

    let raf = 0;
    let disposed = false;
    const initial = latestRef.current;
    let lastTime = 0;
    let elapsed = 0;
    let position = Math.max(0, Number(initial?.frameIndex) || 0);
    let lastSeekToken = initial?.seekToken;
    let lastAnimationName = initial?.animationName;
    let cssWidth = 0;
    let cssHeight = 0;

    const draw = (requestedPosition = position) => {
      const current = latestRef.current;
      if (!current.image || !current.frames?.length) return;
      const clip = current.animations?.[current.animationName];
      const sequence = Array.isArray(clip?.frames) ? clip.frames : [];
      const reference = sequence[requestedPosition];
      const frame = reference == null ? null : resolveFrame(reference, current.frames);
      const width = Math.max(1, canvas.width);
      const height = Math.max(1, canvas.height);
      try {
        if (frame) {
          drawStudioAtlasPreviewFrame(context, current.image, frame, {
            width, height, zoom: current.zoom, flipX: current.flipX, fitBounds: current.fitBounds
          });
        } else {
          context.fillStyle = "#263b2b";
          context.fillRect(0, 0, width, height);
        }
      } catch (error) {
        context.fillStyle = "#263b2b";
        context.fillRect(0, 0, width, height);
        current.onError?.(error);
      }
    };

    const resize = () => {
      if (disposed) return;
      const rect = host.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.round(rect.width));
      const nextHeight = Math.max(1, Math.round(rect.height));
      const ratio = Math.min(2, Math.max(1, Number(window.devicePixelRatio) || 1));
      if (nextWidth === cssWidth && nextHeight === cssHeight &&
          canvas.width === Math.round(nextWidth * ratio) && canvas.height === Math.round(nextHeight * ratio)) return;
      cssWidth = nextWidth;
      cssHeight = nextHeight;
      canvas.width = Math.max(1, Math.round(nextWidth * ratio));
      canvas.height = Math.max(1, Math.round(nextHeight * ratio));
      draw();
    };

    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(host);
    window.addEventListener("resize", resize);
    resize();

    const tick = (time) => {
      if (disposed) return;
      const current = latestRef.current;
      const clip = current.animations?.[current.animationName];
      const sequence = Array.isArray(clip?.frames) ? clip.frames : [];
      if (!current.playing || sequence.length < 1) {
        draw(position);
        raf = 0;
        return;
      }
      if (!lastTime) lastTime = time;
      elapsed += Math.min(100, Math.max(0, time - lastTime));
      lastTime = time;
      let changed = false;
      let guard = 0;
      while (guard++ < 120) {
        const reference = sequence[position];
        const duration = frameDuration(clip, reference, position, current.speed);
        if (elapsed < duration) break;
        elapsed -= duration;
        if (position + 1 < sequence.length) {
          position += 1;
          changed = true;
        } else if (current.repeat ?? clip.loop === true) {
          position = 0;
          changed = true;
        } else {
          elapsed = 0;
          draw(position);
          current.onComplete?.();
          raf = 0;
          return;
        }
      }
      if (changed) {
        draw(position);
        current.onFrame?.(position);
      }
      raf = window.requestAnimationFrame(tick);
    };

    const start = () => {
      const current = latestRef.current;
      const clipLength = current.animations?.[current.animationName]?.frames?.length || 0;
      if (current.animationName !== lastAnimationName) {
        lastAnimationName = current.animationName;
        position = Math.max(0, Math.min(Number(current.frameIndex) || 0, Math.max(0, clipLength - 1)));
        elapsed = 0;
        lastTime = 0;
      } else if (current.seekToken !== lastSeekToken) {
        lastSeekToken = current.seekToken;
        position = Math.max(0, Math.min(Number(current.frameIndex) || 0, Math.max(0, clipLength - 1)));
        elapsed = 0;
        lastTime = 0;
      }
      draw(position);
      if (current.playing && raf === 0) raf = window.requestAnimationFrame(tick);
    };

    start();
    const sync = () => {
      if (disposed) return;
      const current = latestRef.current;
      if (current.animationName !== lastAnimationName || current.seekToken !== lastSeekToken ||
          current.playing || current.zoom !== undefined || current.flipX !== undefined) start();
    };
    const syncRaf = window.requestAnimationFrame(sync);

    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      window.cancelAnimationFrame(syncRaf);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [image, frames, animations, animationName, playing, repeat, speed, seekToken, flipX, zoom]);

  return <canvas ref={canvasRef} className="fx-atlas-preview-canvas" role="img"
    aria-label={"معاينة الحركة " + (animationName || "المحددة")} />;
}
