export const BATTLE_RETRY_EVENT = "farm-battle-retry";

/**
 * Ask the React game host to replace the whole Phaser instance. If the scene
 * is running without that host, reload the page rather than restarting a
 * partially-used Phaser scene and its shared caches in place.
 */
export function requestBattleRetry(fallback) {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" &&
      typeof Event === "function") {
    const event = new Event(BATTLE_RETRY_EVENT, { cancelable: true });
    window.dispatchEvent(event);
    if (event.defaultPrevented) return true;
  }

  if (typeof window !== "undefined" && typeof window.location?.reload === "function") {
    window.location.reload();
    return false;
  }

  if (typeof fallback === "function") fallback();
  return false;
}
