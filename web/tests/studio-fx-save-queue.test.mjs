import test from "node:test";
import assert from "node:assert/strict";
import { createSaveQueue, createSerialExecutor, isRetryableSaveError } from "../app/studio/fx-kit/saveQueue.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("pending edit is sent when flush() is called before the debounce elapses (no lost edit)", async () => {
  const sent = [];
  const queue = createSaveQueue({ send: async (value) => { sent.push(value); }, delayMs: 5000 });
  queue.schedule({ v: 1 });
  queue.schedule({ v: 2 });
  await queue.flush();
  assert.deepEqual(sent, [{ v: 2 }]);
  assert.equal(queue.hasUnsaved, false);
});
test("only one request is in flight; edits made meanwhile are coalesced into the latest value", async () => {
  let inFlight = 0, maxInFlight = 0; const sent = [];
  const queue = createSaveQueue({ delayMs: 1, send: async (value) => { inFlight += 1; maxInFlight = Math.max(maxInFlight, inFlight); await sleep(30); sent.push(value.v); inFlight -= 1; } });
  queue.schedule({ v: 1 }); await sleep(10);
  queue.schedule({ v: 2 }); queue.schedule({ v: 3 });
  await sleep(120);
  assert.equal(maxInFlight, 1);
  assert.deepEqual(sent, [1, 3]);
});
test("409 conflicts are retried with backoff and then succeed", async () => {
  let calls = 0; const statuses = [];
  const queue = createSaveQueue({ delayMs: 1, retryBaseMs: 2, onStatus: (s) => statuses.push(s),
    send: async () => { calls += 1; if (calls < 3) { const e = new Error("conflict"); e.status = 409; throw e; } } });
  queue.schedule({ v: 1 }); await queue.flush();
  assert.equal(calls, 3);
  assert.equal(statuses.at(-1), "saved");
});
test("validation errors (400) are not retried and surface as error", async () => {
  let calls = 0; let last;
  const queue = createSaveQueue({ delayMs: 1, retryBaseMs: 1, onStatus: (s, e) => { last = [s, e?.status]; },
    send: async () => { calls += 1; const e = new Error("bad"); e.status = 400; throw e; } });
  queue.schedule({ v: 1 }); await sleep(30);
  assert.equal(calls, 1); assert.deepEqual(last, ["error", 400]);
});
test("a newer edit supersedes a failing older one instead of retrying it", async () => {
  const sent = [];
  const queue = createSaveQueue({ delayMs: 1, retryBaseMs: 50, send: async (value) => { sent.push(value.v); if (value.v === 1) { const e = new Error("c"); e.status = 409; throw e; } } });
  queue.schedule({ v: 1 }); await sleep(10); queue.schedule({ v: 2 }); await sleep(120);
  assert.deepEqual(sent, [1, 2]);
});
test("flushKeepalive sends the pending value once with keepalive", async () => {
  const calls = [];
  const queue = createSaveQueue({ delayMs: 5000, send: async (value, options) => { calls.push([value.v, options.keepalive]); } });
  queue.schedule({ v: 9 }); queue.flushKeepalive(); queue.flushKeepalive();
  await sleep(5);
  assert.deepEqual(calls, [[9, true]]);
});
test("serial executor runs tasks one after another even when one fails", async () => {
  const enqueue = createSerialExecutor(); const order = [];
  const a = enqueue(async () => { await sleep(20); order.push("a"); });
  const b = enqueue(async () => { order.push("b"); throw new Error("x"); });
  const c = enqueue(async () => { order.push("c"); });
  await a; await assert.rejects(b); await c;
  assert.deepEqual(order, ["a", "b", "c"]);
});
test("retryable classification", () => {
  assert.equal(isRetryableSaveError(Object.assign(new Error(), { status: 409 })), true);
  assert.equal(isRetryableSaveError(Object.assign(new Error(), { status: 400 })), false);
  assert.equal(isRetryableSaveError(new TypeError("Failed to fetch")), true);
});
