"use client";

import { useEffect, useMemo, useState } from "react";
import { DEFAULT_EFFECT_ANCHOR } from "../../game/vfx/effects/effectAnchors.mjs";

const clamp = (value) => Math.max(0, Math.min(1, Number(value) || 0));

export default function EffectAnchorEditor({ asset, effects, locked = false, onSaved }) {
  const available = useMemo(() => effects || [], [effects]);
  const defaultEffect = available.find((effect) => effect.id === "stun-stars") || available[0];
  const [effectId, setEffectId] = useState(defaultEffect?.id || "stun-stars");
  const [draft, setDraft] = useState(() => asset.effectAnchors?.[defaultEffect?.id] || DEFAULT_EFFECT_ANCHOR);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const imageUrl = asset.previewUrl || asset.path || "";
  const rows = asset.spriteSheet ? Math.max(1, Number(asset.rows) || 1) : 1;
  const columns = asset.spriteSheet ? Math.max(1, Number(asset.columns) || 1) : 1;
  const [imageAspect, setImageAspect] = useState(1.25);
  useEffect(() => {
    if (!imageUrl) return;
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (active && image.naturalWidth > 0 && image.naturalHeight > 0) {
        setImageAspect((image.naturalWidth / columns) / (image.naturalHeight / rows));
      }
    };
    image.src = imageUrl;
    return () => { active = false; image.onload = null; };
  }, [imageUrl, rows, columns]);
  const selectedEffect = available.find((effect) => effect.id === effectId) || defaultEffect;
  const orbitLayer = selectedEffect?.layers?.find((layer) => layer.type === "orbit");
  const stored = asset.effectAnchors?.[effectId] || DEFAULT_EFFECT_ANCHOR;

  function selectEffect(nextId) {
    setEffectId(nextId);
    setDraft(asset.effectAnchors?.[nextId] || DEFAULT_EFFECT_ANCHOR);
    setMessage("");
  }

  function moveAnchor(event) {
    if (locked || saving) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setDraft({ x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) });
  }

  async function save() {
    setSaving(true);
    setMessage("");
    const effectAnchors = { ...(asset.effectAnchors || {}), [effectId]: { x: clamp(draft.x), y: clamp(draft.y) } };
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: asset.id, operation: "set-effect-anchors", effectAnchors })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حفظ موضع التأثير.");
      onSaved?.(data.asset);
      setMessage("تم حفظ نقطة الارتكاز. ستظهر في معاينة المعركة بعد تحديث بيانات الاختبار.");
    } catch (error) {
      setMessage(error.message || "تعذر حفظ موضع التأثير.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="fx-anchor-editor" data-testid="effect-anchor-editor">
    <div className="fx-anchor-heading">
      <div><h3>تحديد موضع التأثير على جسم الشخصية</h3><p>اختر التأثير ثم انقر على الصورة أو اسحب العلامة إلى المكان المطلوب. تُحفظ النقطة كنسبة من أبعاد جسم الشخصية لتبقى ثابتة مع تغيّر الحجم والحركة.</p></div>
    </div>
    <label className="fx-anchor-select">التأثير
      <select value={effectId} onChange={(event) => selectEffect(event.target.value)} disabled={saving || available.length === 0}>
        {available.map((effect) => <option key={effect.id} value={effect.id}>{effect.nameAr}</option>)}
      </select>
    </label>
    <div className="fx-anchor-stage" style={{ "--fx-anchor-aspect": imageAspect, width: `min(100%, ${Math.min(520, 360 * imageAspect)}px)`, aspectRatio: String(imageAspect), backgroundImage: imageUrl ? `url("${imageUrl}")` : "none", backgroundSize: `${columns * 100}% ${rows * 100}%` }} onPointerDown={(event) => { event.currentTarget.setPointerCapture?.(event.pointerId); moveAnchor(event); }} onPointerMove={(event) => { if (event.buttons === 1) moveAnchor(event); }} role="application" aria-label="انقر أو اسحب لتحديد موضع التأثير">
      {!imageUrl && <span className="fx-anchor-empty">{asset.name || asset.id}</span>}
      <span className="fx-anchor-crosshair" style={{ left: (draft.x * 100) + "%", top: (draft.y * 100) + "%" }}>
        {orbitLayer ? Array.from({ length: Math.max(1, Math.min(8, orbitLayer.count || 3)) }, (_, index) => <i key={index} style={{ "--start-angle": `${index * 360 / Math.max(1, Math.min(8, orbitLayer.count || 3))}deg` }}>★</i>) : <i className="fx-anchor-dot"/>}
      </span>
      <span className="fx-anchor-instruction">اسحب العلامة إلى الموضع الصحيح</span>
    </div>
    <div className="fx-anchor-controls">
      <label>الموضع الأفقي <b>{Math.round(draft.x * 100)}%</b><input type="range" min="0" max="100" value={Math.round(draft.x * 100)} onChange={(event) => setDraft((current) => ({ ...current, x: Number(event.target.value) / 100 }))} disabled={locked || saving}/></label>
      <label>الموضع العمودي <b>{Math.round(draft.y * 100)}%</b><input type="range" min="0" max="100" value={Math.round(draft.y * 100)} onChange={(event) => setDraft((current) => ({ ...current, y: Number(event.target.value) / 100 }))} disabled={locked || saving}/></label>
    </div>
    <div className="fx-anchor-actions">
      <button type="button" disabled={locked || saving} onClick={() => setDraft(DEFAULT_EFFECT_ANCHOR)}>إعادة الموضع الافتراضي</button>
      <button type="button" className="fx-anchor-save" disabled={locked || saving || (draft.x === stored.x && draft.y === stored.y)} onClick={save}>{saving ? "جارٍ الحفظ…" : "حفظ موضع التأثير"}</button>
    </div>
    {message && <p className="fx-message fx-message-info" role="status">{message}</p>}
    <small>القيم محفوظة كنسب مئوية من جسم {asset.type === "monster" ? "الوحش" : "النبتة"}، وليست إحداثيات شاشة. تأثيرات الدوران ستتبع هذه النقطة أثناء الحركة.</small>
  </section>;
}
