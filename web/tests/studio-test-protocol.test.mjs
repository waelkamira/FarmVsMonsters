import test from "node:test";
import assert from "node:assert/strict";
import { createStudioTestEvent, emitStudioTestEvent, resolveStudioTestTarget, STUDIO_TEST_COMMANDS } from "../game/studio/studioTestProtocol.mjs";

test("Studio test target accepts typed plant and monster targets only in playtest mode", () => {
  const params = new URLSearchParams("studioPlaytest=1&studioTestType=plant&studioTestId=green-guard&studioTestSession=s-1");
  assert.deepEqual(resolveStudioTestTarget(params), { enabled:true, type:"plant", assetId:"green-guard", sessionId:"s-1" });
  const legacy = new URLSearchParams("studioPlaytest=1&monsterId=stone-beast&testSession=s-2");
  assert.deepEqual(resolveStudioTestTarget(legacy), { enabled:true, type:"monster", assetId:"stone-beast", sessionId:"s-2" });
  assert.equal(resolveStudioTestTarget(new URLSearchParams("studioTestType=plant&studioTestId=green-guard")).enabled, false);
  assert.equal(resolveStudioTestTarget(new URLSearchParams("studioPlaytest=1&studioTestType=weapon&studioTestId=green-guard")).enabled, false);
  assert.equal(resolveStudioTestTarget(new URLSearchParams("studioPlaytest=1&studioTestType=plant&studioTestId=../secret")).enabled, false);
  assert.equal(resolveStudioTestTarget(new URLSearchParams("studioPlaytest=1&studioTestType=plant&studioTestId=green-guard")).enabled, false);
  assert.equal(resolveStudioTestTarget(new URLSearchParams("studioPlaytest=1&studioTestType=plant&studioTestId=green-guard&studioTestSession=bad%20session")).enabled, false);
});

test("shared Studio test events are structured and delivered to the parent", () => {
  const event = createStudioTestEvent({ assetId:"green-guard", sessionId:"s-1", entityType:"plant", event:"attack", detail:{ clip:"attack" }, observedAt:123 });
  assert.deepEqual(event, { type:"farm-studio-test-event", assetId:"green-guard", sessionId:"s-1", entityType:"plant", event:"attack", detail:{clip:"attack"}, observedAt:123 });
  assert.equal(createStudioTestEvent({ assetId:"../x", sessionId:"s", entityType:"plant", event:"spawn" }), null);
  const sent = [], dispatched = [];
  const parent = { postMessage:(message, origin) => sent.push({message,origin}) };
  const win = { parent, location:{origin:"https://studio.test"}, dispatchEvent:(message)=>dispatched.push(message), CustomEvent:class { constructor(type, options){this.type=type;this.detail=options.detail;} } };
  assert.equal(emitStudioTestEvent(win,event), true);
  assert.equal(sent[0].message,event);
  assert.equal(sent[0].origin,"https://studio.test");
  assert.equal(dispatched[0].detail,event);
  assert.deepEqual(STUDIO_TEST_COMMANDS, ["idle","attack","hit","death","spawn"]);
});
