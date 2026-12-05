import test from "node:test";
import assert from "node:assert/strict";
import { validateUniversalPackageManifest } from "../game/studio/universalPackageContract.mjs";
import { validateUniversalPackage } from "../game/studio/universalPackageValidator.mjs";
import { validateUniversalStagePackage } from "../game/studio/universalStagePackage.mjs";

const base = {
  packageFormat: "fvm-universal-package",
  packageVersion: 1,
  schemaVersion: "1.0",
  metadata: { packageId: "strict-contract-test", name: "Strict Contract Test" },
  assets: [{ id: "strict-contract-test", type: "plant", name: "Strict Contract Test", componentIds: [] }],
  components: [],
  capabilities: [],
  relationships: [],
  resources: [],
  dependencies: [],
  compatibility: { engine: "phaser", engineVersion: "3.90.0", minimumSchemaVersion: "1.0" },
  preview: { approximate: true, cleanup: "required" }
};

test("universal contract rejects unknown fields at every manifest-owned object boundary", () => {
  for (const [label, mutate, expectedPath] of [
    ["manifest", (value) => { value.unexpected = true; }, "manifest.unexpected"],
    ["metadata", (value) => { value.metadata.extra = true; }, "metadata.extra"],
    ["asset", (value) => { value.assets[0].extra = true; }, "assets[0].extra"],
    ["component", (value) => { value.components.push({ id: "visual", type: "VisualComponent", config: {}, extra: true }); }, "components[0].extra"],
    ["capability", (value) => { value.capabilities.push({ id: "melee", type: "melee-attack", config: {}, extra: true }); }, "capabilities[0].extra"],
    ["relationship", (value) => { value.relationships.push({ type: "linked", parentId: "a", childId: "b", extra: true }); }, "relationships[0].extra"],
    ["resource", (value) => { value.resources.push({ id: "preview", path: "preview.png", type: "image", extra: true }); }, "resources[0].extra"],
    ["compatibility", (value) => { value.compatibility.extra = true; }, "compatibility.extra"],
    ["dependency", (value) => { value.dependencies.push({ packageId: "other", packageVersion: 1, extra: true }); }, "dependencies[0].extra"],
    ["preview", (value) => { value.preview.extra = true; }, "preview.extra"]
  ]) {
    const candidate = structuredClone(base);
    mutate(candidate);
    assert.throws(
      () => validateUniversalPackageManifest(candidate, ["preview.png"]),
      (error) => error.code === "UNKNOWN_FIELD" && error.path === expectedPath,
      label + " must reject unknown fields with a stable code and path"
    );
  }
});

test("unknown capability types are distinguished from unsupported known capabilities", () => {
  const candidate = structuredClone(base);
  candidate.capabilities = [{ id: "unknown-action", type: "teleport", config: {} }];
  assert.throws(
    () => validateUniversalPackageManifest(candidate),
    (error) => error.code === "UNKNOWN_CAPABILITY" && error.path === "capabilities[0].type" && /Unsupported capability/.test(error.message)
  );
  const report = validateUniversalPackage(candidate);
  assert.equal(report.valid, false);
  assert.ok(report.unsupported_capabilities.length > 0);
  assert.ok(report.errors.some((error) => error.code === "UNKNOWN_CAPABILITY" && error.path === "capabilities[0].type"));

  const knownButUnimplemented = structuredClone(base);
  knownButUnimplemented.capabilities = [{ id: "mount-capability", type: "mount", config: { riderAttachmentId: "seat", passengers: 1 } }];
  const knownReport = validateUniversalPackage(knownButUnimplemented);
  assert.ok(knownReport.unsupported_capabilities.length > 0);
  assert.ok(knownReport.errors.some((error) => error.code === "UNSUPPORTED_CAPABILITY"));
  assert.equal(knownReport.errors.some((error) => error.code === "UNKNOWN_CAPABILITY"), false);
});

test("capability configuration rejects undeclared fields instead of silently ignoring them", () => {
  const candidate = structuredClone(base);
  candidate.capabilities = [{ id: "primary-melee", type: "melee-attack", config: { range: 120, surpriseDamage: 900 } }];
  assert.throws(
    () => validateUniversalPackageManifest(candidate),
    (error) => error.code === "UNKNOWN_FIELD" && error.path === "capabilities[0].config.surpriseDamage"
  );
});

test("component schema unknown fields are returned as structured UNKNOWN_FIELD errors", () => {
  const candidate = structuredClone(base);
  candidate.assets[0].componentIds = ["visual"];
  candidate.components = [{
    id: "visual",
    type: "VisualComponent",
    config: { resourceId: "preview", fit: "contain", invisiblePower: true }
  }];
  const report = validateUniversalPackage(candidate, ["preview.png"]);
  assert.equal(report.valid, false);
  assert.ok(report.correctable_errors.some((message) => /unknown config field.*invisiblePower/.test(message)));
  assert.ok(report.errors.some((error) => error.code === "UNKNOWN_FIELD" && error.category === "correctable_errors" && error.path === "components[visual].config.invisiblePower"));
});

test("universal stage package reports unknown fields with a stable code and path", () => {
  const stagePackage = {
    packageFormat: "fvm-universal-stage-package",
    packageVersion: 1,
    schemaVersion: "1.0",
    metadata: { id: "strict-stage", name: "Strict Stage" },
    stage: {
      version: 1,
      stages: {
        "1": {
          monsters: [],
          plants: [],
          background: "/assets/backgrounds/farm-battlefield-clean.svg",
          published: false,
          monstersConfigured: true,
          plantsConfigured: true,
          unexpectedStageFlag: true
        }
      }
    }
  };
  assert.throws(
    () => validateUniversalStagePackage(stagePackage),
    (error) => error.code === "UNKNOWN_FIELD" && /unexpectedStageFlag/.test(error.path)
  );
  const topLevel = { ...stagePackage, unexpected: true };
  assert.throws(
    () => validateUniversalStagePackage(topLevel),
    (error) => error.code === "UNKNOWN_FIELD" && error.path === "stagePackage.unexpected"
  );
});

test("resource paths containing backslash traversal are rejected after separator normalization", () => {
  const candidate = structuredClone(base);
  candidate.resources = [{ id: "escaped", path: "resources\\\\..\\\\escape.png", type: "image", required: false, format: "png" }];
  assert.throws(
    () => validateUniversalPackageManifest(candidate),
    /is unsafe/
  );
});

test("nested capability attachment objects reject undeclared fields", () => {
  const candidate = structuredClone(base);
  candidate.capabilities = [{
    id: "trusted-attachment",
    type: "attachment",
    config: { attachments: [{ id: "muzzle", parentPartId: "body", x: 4, y: 8, executable: true }] }
  }];
  assert.throws(
    () => validateUniversalPackageManifest(candidate),
    (error) => error.code === "UNKNOWN_FIELD" && error.path === "capabilities[0].config.attachments[0].executable"
  );
});

test("nested component schema fields carry a precise path in structured errors", () => {
  const candidate = structuredClone(base);
  candidate.assets[0].componentIds = ["mover"];
  candidate.components = [{
    id: "mover",
    type: "MovementComponent",
    config: { speed: 30, mode: "ground", states: { idle: { unexpected: true } } }
  }];
  const report = validateUniversalPackage(candidate);
  assert.ok(report.errors.some((error) =>
    error.code === "UNKNOWN_FIELD" &&
    error.path === "components[mover].config.states.idle.unexpected"
  ));
});

test("malformed known fields are rejected instead of normalized away", () => {
  const malformedComponents = structuredClone(base);
  malformedComponents.components = { visual: { id: "visual" } };
  assert.throws(() => validateUniversalPackageManifest(malformedComponents), /manifest.components must be an array/);

  const malformedIds = structuredClone(base);
  malformedIds.assets[0].componentIds = { visual: true };
  assert.throws(() => validateUniversalPackageManifest(malformedIds), /componentIds must be an array/);

  const malformedName = structuredClone(base);
  malformedName.metadata.name = 42;
  assert.throws(() => validateUniversalPackageManifest(malformedName), /metadata.name must be a string/);
});

test("oversized descriptions are rejected rather than silently truncated", () => {
  const candidate = structuredClone(base);
  candidate.metadata.description = "x".repeat(501);
  assert.throws(() => validateUniversalPackageManifest(candidate), /description exceeds 500 characters/);
});

test("capability attachment config enforces its declared array and coordinate types", () => {
  const wrongArray = structuredClone(base);
  wrongArray.capabilities = [{ id: "attach", type: "attachment", config: { attachments: "not-an-array" } }];
  assert.throws(() => validateUniversalPackageManifest(wrongArray), /attachments must be an array/);

  const wrongCoordinate = structuredClone(base);
  wrongCoordinate.capabilities = [{ id: "attach", type: "attachment", config: { attachments: [{ x: "left" }] } }];
  assert.throws(() => validateUniversalPackageManifest(wrongCoordinate), /attachments\[0\]\.x must be a finite number/);
});
