import test from "node:test";
import assert from "node:assert/strict";
import { resumeAudioContext } from "../game/vfx/audioContextLifecycle.mjs";

test("resumeAudioContext handles a context closing while resume is pending", async () => {
  const context = {
    state: "suspended",
    resume() {
      return Promise.resolve().then(() => {
        this.state = "closed";
        throw new DOMException("AudioContext is closed.", "InvalidStateError");
      });
    }
  };
  let reset = false;
  const unhandled = [];
  const onUnhandled = reason => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);

  try {
    assert.equal(resumeAudioContext(context, () => { reset = true; }), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reset, true);
    assert.deepEqual(unhandled, []);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("resumeAudioContext resets an already closed context without resuming it", () => {
  const context = { state: "closed", resume() { assert.fail("closed context must not resume"); } };
  let reset = false;

  assert.equal(resumeAudioContext(context, () => { reset = true; }), false);

  assert.equal(reset, true);
});
