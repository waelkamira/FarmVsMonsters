const RELEASE_CENTER_PATH = "/studio/release";

/** Allow draft synchronization only from a same-origin Release Center browser request. */
export function isReleaseCenterRequest(request) {
  try {
    const requestUrl = new URL(request.url);
    const origin = request.headers.get("origin");
    const referer = request.headers.get("referer");
    if (!origin || origin !== requestUrl.origin || !referer) return false;
    const refererUrl = new URL(referer);
    return refererUrl.origin === requestUrl.origin && refererUrl.pathname === RELEASE_CENTER_PATH;
  } catch {
    return false;
  }
}
