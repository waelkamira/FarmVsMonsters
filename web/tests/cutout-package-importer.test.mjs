import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createCutoutRigDefinition,
  evaluateCutoutCurve,
  validateCutoutCharacterPackage
} from "../game/studio/cutoutPackageImporter.mjs";

const readJson = async (name) => JSON.parse(await readFile(new URL("../../files from claude/" + name, import.meta.url), "utf8"));
const [manifest, definition, rig, effects] = await Promise.all([
  readJson("manifest.json"), readJson("monster-def.json"), readJson("pvz-rig.json"), readJson("pvz-effects.json")
]);

test("the committed M003 ZIP extracts safely and matches the unpacked definitions", async () => {
  const zip = await readFile(new URL("../../files from claude/M003.zip", import.meta.url));
  const extracted = extractCutoutPackageZip(zip);
  assert.equal(extracted.manifest.assetId, "M003");
  assert.equal(extracted.definition.externalId, "M003");
  assert.equal(extracted.previewBytes.length > 90000, true);
  assert.equal(extracted.rig.parts.filter((part) => part.type === "wheel").length, 2);
});

test("M003 package validates and preserves external ID plus reviewed state list", () => {
  const result = validateCutoutCharacterPackage({ manifest, definition, rig, effects });
  assert.equal(result.id, "m003");
  assert.equal(result.externalId, "M003");
  assert.deepEqual(result.needsReview.sort(), ["attack", "death", "hit", "idle", "spawn"]);
  assert.deepEqual(result.availableAnimations, ["walk"]);
  assert.equal(result.rig.stride, 34);
});

test("M003 adapter produces cutout, wheel and helical drill descriptors", () => {
  const result = createCutoutRigDefinition(rig, "walk", definition);
  assert.equal(result.parts.filter((part) => part.type === "wheel").length, 2);
  assert.equal(result.parts.filter((part) => part.type === "screw").length, 1);
  assert.equal(result.parts.find((part) => part.id === "leg").cut, true);
  assert.equal(result.parts.find((part) => part.id === "head").cut, false);
  assert.equal(result.parts.find((part) => part.id === "drill").rate, 3);
});

test("curve descriptors remain data-only and sum composes curves", () => {
  const sum = evaluateCutoutCurve({ fn: "sum", terms: [{ fn: "const", value: 2 }, { fn: "sin", a: 1, f: 0, o: 0 }] });
  assert.equal(sum(0.25), 3);
  assert.throws(() => evaluateCutoutCurve({ fn: "constructor" }), /Unsupported curve function/);
});

test("invalid package identity and unsupported track targets are rejected", () => {
  assert.throws(() => validateCutoutCharacterPackage({
    manifest: { ...manifest, assetId: "M999" }, definition, rig, effects
  }), /mismatched external asset ID/);
  const broken = structuredClone(rig);
  broken.animations.walk.tracks[0].target = "missing-part";
  assert.throws(() => createCutoutRigDefinition(broken, "walk", definition), /missing part/);
});
