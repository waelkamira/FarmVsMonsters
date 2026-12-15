import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { CAPABILITY_STATUS_ORDER, validateCapabilityEvidence } from "../game/studio/capabilityEvidence.mjs";
import { renderCapabilities } from "../scripts/generate-capabilities.mjs";

const WEB_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const committed = JSON.parse(readFileSync(resolve(WEB_ROOT, "game/studio/capabilities.json"), "utf8"));
const realFileExists = (relative) => existsSync(resolve(WEB_ROOT, relative));
const registryWith = (...capabilities) => ({ policy: { statusOrder: [...CAPABILITY_STATUS_ORDER] }, capabilities });
const codes = (result) => result.problems.map((problem) => problem.code);
const fakeFiles = (...paths) => (relative) => paths.includes(relative);

test("the committed capability registry passes the evidence guard", () => {
  const result = validateCapabilityEvidence(committed, { fileExists: realFileExists });
  assert.deepEqual(result.problems, []);
  assert.equal(result.ok, true);
});

test("declared capabilities need no evidence", () => {
  assert.equal(validateCapabilityEvidence(registryWith({ id: "a.b", status: "declared" }), { fileExists: () => false }).ok, true);
});

test("registry generation is deterministic", () => {
  const first = renderCapabilities();
  const second = renderCapabilities();
  assert.equal(second, first);
});

test("each promotion without its evidence is rejected", () => {
  const none = { fileExists: () => true };
  for (const [status, expectedFields] of [
    ["validated", ["validatedBy"]],
    ["implemented", ["validatedBy", "implementedBy"]],
    ["verified", ["validatedBy", "implementedBy", "conformanceTest"]]
  ]) {
    const result = validateCapabilityEvidence(registryWith({ id: "x." + status, status }), none);
    assert.equal(result.ok, false, status);
    assert.deepEqual(result.problems.map((problem) => problem.field), expectedFields, status);
    assert.ok(codes(result).every((code) => code === "CAPABILITY_EVIDENCE_MISSING"));
  }
});

test("a verified capability needs all three evidence fields, not just conformance", () => {
  const result = validateCapabilityEvidence(
    registryWith({ id: "x.only-conformance", status: "verified", conformanceTest: "tests/x.test.mjs" }),
    { fileExists: () => true }
  );
  assert.deepEqual(result.problems.map((problem) => problem.field), ["validatedBy", "implementedBy"]);
});

test("complete evidence for an existing, discoverable test is accepted (string and object forms)", () => {
  const files = fakeFiles("tests/a-validator.test.mjs", "game/scenes/BattleScene.js", "tests/a-conformance.test.mjs");
  const result = validateCapabilityEvidence(registryWith(
    { id: "x.string", status: "verified", validatedBy: "tests/a-validator.test.mjs#rejects bad input", implementedBy: "game/scenes/BattleScene.js", conformanceTest: "tests/a-conformance.test.mjs" },
    { id: "x.object", status: "implemented", validatedBy: { path: "tests/a-validator.test.mjs", test: "rejects bad input" }, implementedBy: { path: "game/scenes/BattleScene.js" } }
  ), { fileExists: files });
  assert.deepEqual(result.problems, []);
});

test("evidence that points at a missing file is rejected", () => {
  const result = validateCapabilityEvidence(
    registryWith({ id: "x.missing", status: "validated", validatedBy: "tests/does-not-exist.test.mjs" }),
    { fileExists: () => false }
  );
  assert.deepEqual(codes(result), ["CAPABILITY_EVIDENCE_NOT_FOUND"]);
});

test("unsafe evidence paths are rejected before any file lookup", () => {
  let lookups = 0;
  const fileExists = () => { lookups++; return true; };
  for (const unsafe of ["../secrets.test.mjs", "/etc/passwd", "tests\\x.test.mjs", "C:/x.test.mjs", "tests//x.test.mjs", "tests/./x.test.mjs", "", 42]) {
    const result = validateCapabilityEvidence(registryWith({ id: "x.unsafe", status: "validated", validatedBy: unsafe }), { fileExists });
    assert.equal(result.ok, false, String(unsafe));
    assert.ok(["CAPABILITY_EVIDENCE_INVALID", "CAPABILITY_EVIDENCE_MISSING"].includes(result.problems[0].code), String(unsafe));
  }
  assert.equal(lookups, 0);
});

test("a conformance test that CI would not discover is rejected", () => {
  for (const path of ["tests/nested/a.test.mjs", "tests/a.mjs", "scripts/a.test.mjs", "web/tests/a.test.mjs"]) {
    const result = validateCapabilityEvidence(registryWith({
      id: "x.hidden", status: "verified", validatedBy: "tests/v.test.mjs", implementedBy: "game/i.mjs", conformanceTest: path
    }), { fileExists: () => true });
    assert.deepEqual(codes(result), ["CAPABILITY_CONFORMANCE_NOT_DISCOVERABLE"], path);
  }
});

test("unknown statuses and a changed status order are rejected", () => {
  assert.deepEqual(codes(validateCapabilityEvidence(registryWith({ id: "x.odd", status: "stable" }), { fileExists: () => true })), ["CAPABILITY_UNKNOWN_STATUS"]);
  const reordered = { policy: { statusOrder: ["declared", "implemented", "validated", "verified"] }, capabilities: [] };
  assert.deepEqual(codes(validateCapabilityEvidence(reordered, { fileExists: () => true })), ["CAPABILITY_STATUS_ORDER_MISMATCH"]);
  assert.deepEqual(codes(validateCapabilityEvidence({ policy: { statusOrder: [...CAPABILITY_STATUS_ORDER] } }, { fileExists: () => true })), ["CAPABILITY_REGISTRY_INVALID"]);
});

test("the guard requires an injected file lookup", () => {
  assert.throws(() => validateCapabilityEvidence(registryWith({ id: "a", status: "declared" })), /fileExists/);
});
