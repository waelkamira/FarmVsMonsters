"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_EFFECT_ANCHOR } from "../../game/vfx/effects/effectAnchors.mjs";
import { createEffectPreview } from "../../game/vfx/effects/effectPreview.mjs";

export default function CharacterEffectPreview({ asset, effect }) {
  const canvasRef = useRef(null);
  const previewRef = useRef(null);
  const audioRef = useRef(null);
  const [ready, setReady] = useState(false);
  const imageUrl = asset.previewUrl || asset.path || "";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageUrl || !effect) return;
    let active = true;
    let preview = null;
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      const rows = asset.spriteSheet ? Math.max(1, Number(asset.rows) || 1) : 1;
      const columns = asset.spriteSheet ? Math.max(1, Number(asset.columns) || 1) : 1;
      const frameWidth = image.naturalWidth / columns;
      const frameHeight = image.naturalHeight / rows;
      if (!frameWidth || !frameHeight) return;
      const totalFrames = Math.max(1, Math.min(rows * columns, Number(asset.frameCount) || rows * columns));
      const clip = asset.animationProfile?.idle || { startFrame: 0, endFrame: totalFrames - 1, fps: 8, loop: true };
      const startFrame = Math.max(0, Math.min(totalFrames - 1, Number(clip.startFrame) || 0));
      const endFrame = Math.max(startFrame, Math.min(totalFrames - 1, Number(clip.endFrame ?? totalFrames - 1)));
      const frameCount = endFrame - startFrame + 1;
      const fps = Math.max(1, Math.min(30, Number(clip.fps) || 8));
      const scale = Math.min(1, 112 / frameWidth, 124 / frameHeight);
      const drawWidth = frameWidth * scale;
      const drawHeight = frameHeight * scale;
      const centerX = canvas.width / 2;
      const centerY = canvas.height * 0.58;
      const anchor = asset.effectAnchors?.[effect.id] || DEFAULT_EFFECT_ANCHOR;
      const effectOrigin = {
        x: centerX + (Math.max(0, Math.min(1, Number(anchor.x) || 0)) - 0.5) * drawWidth,
        y: centerY + (Math.max(0, Math.min(1, Number(anchor.y) || 0)) - 0.5) * drawHeight
      };
      const targetRenderer = (context, cx, cy, currentEffect, elapsed) => {
        const offset = Math.floor((elapsed * fps) / 1000);
        const frame = startFrame + (clip.loop === false ? Math.min(frameCount - 1, offset) : offset % frameCount);
        const sourceX = (frame % columns) * frameWidth;
        const sourceY = Math.floor(frame / columns) * frameHeight;
        let scaleX = 1, scaleY = 1, shake = 0, angle = 0;
        let tint = null;
        for (const layer of currentEffect.layers) {
          const progress = (elapsed - (layer.delay || 0)) / (layer.life || 1);
          if (layer.type === "squash" && progress >= 0 && progress <= 1) {
            const amount = layer.from ? 1 - progress : Math.sin(Math.PI * progress);
            scaleX = 1 + ((layer.sx || 1) - 1) * amount;
            scaleY = layer.from ? (layer.fromY ?? 0.2) + (1 - (layer.fromY ?? 0.2)) * progress : 1 + ((layer.sy || 1) - 1) * amount;
          }
          if (layer.type === "shake" && elapsed < layer.ms) shake = Math.max(shake, layer.intensity * 900 * (1 - elapsed / layer.ms));
          if (layer.type === "wobble" && progress >= 0 && progress <= 1) angle = layer.amp * Math.sin(progress * Math.PI * 2 * layer.cycles) * (1 - progress);
          if (layer.type === "tint" && progress >= 0 && progress <= 1) {
            tint = Array.isArray(layer.flickerColors) && layer.flickerColors.length
              ? layer.flickerColors[Math.floor(elapsed / 45) % layer.flickerColors.length]
              : layer.color;
          }
        }
        context.save();
        context.translate(cx + Math.sin(elapsed * 0.071) * shake, cy + Math.cos(elapsed * 0.083) * shake);
        context.rotate((angle * Math.PI) / 180);
        context.scale(scaleX, scaleY);
        context.fillStyle = "rgba(0,0,0,.24)";
        context.beginPath();
        context.ellipse(0, drawHeight * 0.43, drawWidth * 0.34, 5, 0, 0, Math.PI * 2);
        context.fill();
        context.drawImage(image, sourceX, sourceY, frameWidth, frameHeight, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
        if (tint != null) {
          context.globalCompositeOperation = "source-atop";
          context.globalAlpha = 0.58;
          context.fillStyle = "#" + (tint >>> 0).toString(16).padStart(6, "0").slice(-6);
          context.fillRect(-drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
        }
        context.restore();
      };
      preview = createEffectPreview(canvas, effect, { loop: true, targetRenderer, effectOrigin });
      previewRef.current = preview;
      preview.start();
      setReady(true);
    };
    image.onerror = () => { if (active) setReady(false); };
    setReady(false);
    image.src = imageUrl;
    return () => {
      active = false;
      preview?.stop();
      if (previewRef.current === preview) previewRef.current = null;
      image.onload = null;
      image.onerror = null;
    };
  }, [imageUrl, asset.id, asset.spriteSheet, asset.rows, asset.columns, asset.frameCount, asset.animationProfile, asset.effectAnchors, effect]);

  useEffect(() => () => {
    previewRef.current?.stop();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }, []);

  function replay() {
    previewRef.current?.replay();
    if (!effect?.soundPath) return;
    try {
      audioRef.current?.pause();
      const audio = new Audio(effect.soundPath);
      audio.volume = Math.min(1, 0.85 * (effect.sound?.volume ?? 1));
      audioRef.current = audio;
      audio.play().catch(() => {});
    } catch {
      // Audio preview is optional; the visual preview remains available.
    }
  }

  return <div className="studio-state-effect-preview fx-character-bound-preview" data-testid="character-effect-preview">
    <div className="studio-state-section-head"><h3>معاينة التأثير على الشخصية نفسها</h3><span>{ready ? "مرتبط بنقطة التأثير المحفوظة" : "جارٍ تجهيز المعاينة…"}</span></div>
    <canvas ref={canvasRef} width="320" height="220" className="studio-character-effect-preview" aria-label={"معاينة " + effect.nameAr + " على " + (asset.name || asset.id)} />
    <button type="button" className="fx-card-play" disabled={!ready} onClick={replay}>↻ إعادة التجربة مع الصوت</button>
    <small>تعرض هذه المعاينة صورة الشخصية وإطارات الخمول، وتضع الجسيمات عند نقطة الارتكاز المحفوظة. قد يختلف التنفيذ النهائي قليلاً داخل Phaser.</small>
  </div>;
}
