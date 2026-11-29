import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_TTL_MS = 5 * 60 * 1000;

function signature(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createDeletionPlanToken(plan, secret, now = Date.now()) {
  if (!secret || !plan?.entityId || !plan?.mode || !plan?.discovery?.snapshotFingerprint) {
    throw new TypeError("A secret and a fingerprinted deletion plan are required.");
  }
  const payload = Buffer.from(JSON.stringify({
    entityId: plan.entityId, mode: plan.mode,
    snapshotFingerprint: plan.discovery.snapshotFingerprint,
    expiresAt: now + TOKEN_TTL_MS
  })).toString("base64url");
  return payload + "." + signature(payload, secret);
}

export function verifyDeletionPlanToken(token, plan, secret, now = Date.now()) {
  if (typeof token !== "string" || !secret || !plan?.discovery?.snapshotFingerprint) return { valid: false, reason: "missing-token" };
  const [payload, supplied, extra] = token.split(".");
  if (!payload || !supplied || extra) return { valid: false, reason: "malformed-token" };
  const expected = signature(payload, secret);
  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  if (suppliedBytes.length !== expectedBytes.length || !timingSafeEqual(suppliedBytes, expectedBytes)) return { valid: false, reason: "invalid-signature" };
  let claims;
  try { claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); }
  catch { return { valid: false, reason: "malformed-claims" }; }
  if (claims.expiresAt <= now) return { valid: false, reason: "expired" };
  if (claims.entityId !== plan.entityId || claims.mode !== plan.mode || claims.snapshotFingerprint !== plan.discovery.snapshotFingerprint) return { valid: false, reason: "stale-plan" };
  return { valid: true, claims };
}
