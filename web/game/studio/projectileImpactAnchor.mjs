import { resolveEffectAnchorPoint } from "../vfx/effects/effectAnchors.mjs";

export const DEFAULT_PROJECTILE_IMPACT_ANCHOR = Object.freeze({ x: 0.5, y: 0.2 });

export function validateProjectileImpactAnchor(value) {
  if (value == null) return { ok: true, anchor: { ...DEFAULT_PROJECTILE_IMPACT_ANCHOR } };
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "نقطة وصول المقذوف يجب أن تكون كائناً صالحاً." };
  }
  const x = Number(value.x);
  const y = Number(value.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
    return { ok: false, error: "نقطة وصول المقذوف يجب أن تكون بين 0 و100%." };
  }
  return { ok: true, anchor: { x, y } };
}

export function resolveProjectileImpactPoint(bounds, anchor = DEFAULT_PROJECTILE_IMPACT_ANCHOR) {
  const resolvedAnchor = anchor || (Number(bounds?.height) > 0 ? { x: 0.5, y: Math.min(24, Number(bounds.height) * 0.2) / Number(bounds.height) } : DEFAULT_PROJECTILE_IMPACT_ANCHOR);
  return resolveEffectAnchorPoint(bounds, resolvedAnchor);
}
