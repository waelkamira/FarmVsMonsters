import { getEffect } from "./effectLibrary.mjs";

export const DEFAULT_EFFECT_ANCHOR = Object.freeze({ x: 0.5, y: 0.16 });

export function validateEffectAnchors(value) {
  if (value == null) return { ok: true, effectAnchors: {} };
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "مواضع التأثيرات يجب أن تكون كائناً صالحاً." };
  }
  const entries = Object.entries(value);
  if (entries.length > 32) return { ok: false, error: "عدد مواضع التأثيرات أكبر من الحد المسموح." };
  const effectAnchors = {};
  for (const [effectId, anchor] of entries) {
    if (!getEffect(effectId)) return { ok: false, error: "معرّف تأثير غير معروف: " + effectId };
    if (!anchor || typeof anchor !== "object" || Array.isArray(anchor)) {
      return { ok: false, error: "موضع التأثير " + effectId + " غير صالح." };
    }
    const x = Number(anchor.x), y = Number(anchor.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
      return { ok: false, error: "موضع التأثير " + effectId + " يجب أن يكون بين 0 و100%." };
    }
    effectAnchors[effectId] = { x, y };
  }
  return { ok: true, effectAnchors };
}

export function resolveEffectAnchorPoint(bounds, anchor = DEFAULT_EFFECT_ANCHOR) {
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
      !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height) ||
      bounds.width <= 0 || bounds.height <= 0) return null;
  const x = Number(anchor?.x), y = Number(anchor?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: bounds.x + bounds.width * Math.max(0, Math.min(1, x)), y: bounds.y + bounds.height * Math.max(0, Math.min(1, y)) };
}
