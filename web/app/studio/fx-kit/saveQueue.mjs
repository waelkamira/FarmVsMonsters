/**
 * Autosave helpers for the FX Studio frame.
 *
 * Problems this fixes:
 *  1. Leaving the page/character inside the debounce window used to DROP the pending edit.
 *  2. Overlapping PATCH requests (slow GitHub storage) collided and the second failed with 409.
 *
 * createSaveQueue keeps only the latest value, sends one request at a time, retries conflicts and
 * network errors with backoff, and can flush immediately (unmount) or with keepalive (page close).
 */
export function createSerialExecutor() {
  let tail = Promise.resolve();
  return function enqueue(task) {
    const result = tail.then(task);
    tail = result.catch(() => {});
    return result;
  };
}

export function isRetryableSaveError(error) {
  if (!error) return false;
  if (error.retryable === true) return true;
  const status = Number(error.status);
  if (Number.isFinite(status) && status > 0) return status === 409 || status === 429 || status >= 500;
  return error instanceof TypeError; // fetch network failure
}

export function createSaveQueue({
  send,
  delayMs = 700,
  maxRetries = 4,
  retryBaseMs = 500,
  onStatus = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout
}) {
  let pending = null;
  let hasPending = false;
  let timer = null;
  let running = null;

  const wait = (ms) => new Promise((resolve) => setTimer(resolve, ms));

  async function drain() {
    while (hasPending) {
      const value = pending;
      hasPending = false;
      let attempt = 0;
      for (;;) {
        try {
          onStatus("saving");
          await send(value, { keepalive: false });
          break;
        } catch (error) {
          if (hasPending) break; // a newer edit supersedes this one
          if (!isRetryableSaveError(error) || attempt >= maxRetries) {
            onStatus("error", error);
            return;
          }
          attempt += 1;
          await wait(retryBaseMs * 2 ** (attempt - 1));
          if (hasPending) break; // edited again while backing off: send the newer value instead
        }
      }
    }
    onStatus("saved");
  }

  function start() {
    if (running) return running;
    running = drain().finally(() => {
      running = null;
      if (hasPending && !timer) start();
    });
    return running;
  }

  return {
    schedule(value) {
      pending = value;
      hasPending = true;
      onStatus("pending");
      if (timer) clearTimer(timer);
      timer = setTimer(() => { timer = null; start(); }, delayMs);
    },
    /** Send the latest value now (no debounce). Safe to call when nothing is pending. */
    flush() {
      if (timer) { clearTimer(timer); timer = null; }
      return hasPending || running ? start() : Promise.resolve();
    },
    /** Best-effort send for pagehide/beforeunload where awaiting is impossible. */
    flushKeepalive() {
      if (timer) { clearTimer(timer); timer = null; }
      if (!hasPending) return;
      const value = pending;
      hasPending = false;
      Promise.resolve(send(value, { keepalive: true })).catch(() => {});
    },
    get hasUnsaved() { return hasPending || Boolean(timer) || Boolean(running); }
  };
}
