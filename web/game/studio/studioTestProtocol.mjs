export const STUDIO_TEST_COMMANDS = Object.freeze(["idle", "attack", "hit", "death", "spawn"]);

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function resolveStudioTestTarget(searchParams) {
  if (!searchParams || searchParams.get("studioPlaytest") !== "1") {
    return { enabled: false, type: null, assetId: "", sessionId: "" };
  }
  const legacyMonsterId = searchParams.get("monsterId") || "";
  const requestedType = searchParams.get("studioTestType") || (legacyMonsterId ? "monster" : "");
  const requestedId = searchParams.get("studioTestId") || legacyMonsterId;
  if (!["plant", "monster"].includes(requestedType) || !ID.test(requestedId)) {
    return { enabled: false, type: null, assetId: "", sessionId: "" };
  }
  const sessionId = searchParams.get("studioTestSession") || searchParams.get("testSession") || "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) {
    return { enabled: false, type: null, assetId: "", sessionId: "" };
  }
  return {
    enabled: true,
    type: requestedType,
    assetId: requestedId,
    sessionId
  };
}

export function createStudioTestEvent({ assetId, sessionId, entityType, event, detail = {}, observedAt = Date.now() }) {
  if (!ID.test(String(assetId || "")) || !["plant", "monster"].includes(entityType) || typeof event !== "string" || !event.trim()) {
    return null;
  }
  return Object.freeze({
    type: "farm-studio-test-event",
    assetId,
    sessionId: String(sessionId || ""),
    entityType,
    event,
    detail: detail && typeof detail === "object" && !Array.isArray(detail) ? detail : {},
    observedAt
  });
}

export function emitStudioTestEvent(windowRef, event) {
  if (!windowRef || !event || event.type !== "farm-studio-test-event") return false;
  if (typeof windowRef.dispatchEvent === "function" && typeof windowRef.CustomEvent === "function") {
    windowRef.dispatchEvent(new windowRef.CustomEvent(event.type, { detail: event }));
  }
  if (windowRef.parent && windowRef.parent !== windowRef && typeof windowRef.parent.postMessage === "function") {
    windowRef.parent.postMessage(event, windowRef.location?.origin || "*");
  }
  return true;
}
