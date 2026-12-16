"use client";
import "./projectile-attachment-editor.css";

import { useMemo, useRef, useState } from "react";

const DEFAULT_ATTACHMENT = Object.freeze({ anchor: { x: 0.22, y: 0.52 }, scale: 0.28, flipX: false });

function normalizeAttachment(value) {
  const anchor = value?.anchor || DEFAULT_ATTACHMENT.anchor;
  return {
    anchor: {
      x: Math.max(0, Math.min(1, Number.isFinite(Number(anchor.x)) ? Number(anchor.x) : DEFAULT_ATTACHMENT.anchor.x)),
      y: Math.max(0, Math.min(1, Number.isFinite(Number(anchor.y)) ? Number(anchor.y) : DEFAULT_ATTACHMENT.anchor.y))
    },
    scale: Math.max(0.25, Math.min(2.5, Number(value?.scale) || DEFAULT_ATTACHMENT.scale)),
    flipX: value?.flipX === true
  };
}

export default function ProjectileAttachmentEditor({
  characterSrc,
  projectileSrc,
  value,
  onChange,
  disabled = false,
  title = "تثبيت القذيفة على الشخصية"
}) {
  const stageRef = useRef(null);
  const [imageSize, setImageSize] = useState({ width: 4, height: 3 });
  const attachment = useMemo(() => normalizeAttachment(value), [value]);

  function update(patch) {
    onChange?.({ ...attachment, ...patch, anchor: { ...attachment.anchor, ...(patch.anchor || {}) } });
  }

  function placeAt(clientX, clientY) {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    update({ anchor: {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
    } });
  }

  return (
    <section className="projectile-attachment-editor" aria-label={title}>
      <header><b>{title}</b><small>اسحب القذيفة فوق الصورة لتحديد نقطة خروجها. سيُحفظ الموضع كنسبة من أبعاد الشخصية.</small></header>
      <div
        ref={stageRef}
        className="projectile-attachment-stage"
        style={{ aspectRatio: imageSize.width + " / " + imageSize.height }}
        onPointerDown={event => {
          if (disabled || !projectileSrc) return;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          placeAt(event.clientX, event.clientY);
        }}
        onPointerMove={event => {
          if (disabled || !projectileSrc || !event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
          placeAt(event.clientX, event.clientY);
        }}
      >
        {characterSrc ? <img
          className="projectile-attachment-character"
          src={characterSrc}
          alt="صورة الشخصية"
          draggable="false"
          onLoad={event => setImageSize({ width: event.currentTarget.naturalWidth || 4, height: event.currentTarget.naturalHeight || 3 })}
          
        /> : <div className="projectile-attachment-empty">ارفع صورة الشخصية أولاً</div>}
        {projectileSrc && <img
          className="projectile-attachment-projectile"
          src={projectileSrc}
          alt="القذيفة المثبتة"
          draggable="false"
          style={{
            left: (attachment.anchor.x * 100) + "%",
            top: (attachment.anchor.y * 100) + "%",
            width: (Math.min(70, 28 * attachment.scale)) + "%",
            transform: "translate(-50%, -50%) scaleX(" + (attachment.flipX ? -1 : 1) + ")"
          }}
        />}
        {projectileSrc && <span className="projectile-attachment-crosshair" style={{ left: (attachment.anchor.x * 100) + "%", top: (attachment.anchor.y * 100) + "%" }} />}
      </div>
      <div className="projectile-attachment-controls">
        <label>حجم القذيفة · {attachment.scale.toFixed(2)}×
          <input type="range" min="25" max="250" step="5" value={Math.round(attachment.scale * 100)} disabled={disabled || !projectileSrc} onChange={event => update({ scale: Number(event.target.value) / 100 })} />
        </label>
        <label className="projectile-attachment-flip">
          <input type="checkbox" checked={attachment.flipX} disabled={disabled || !projectileSrc} onChange={event => update({ flipX: event.target.checked })} />
          عكس اتجاه القذيفة
        </label>
        <small>موضع الإطلاق: X {Math.round(attachment.anchor.x * 100)}% · Y {Math.round(attachment.anchor.y * 100)}%</small>
      </div>
    </section>
  );
}
