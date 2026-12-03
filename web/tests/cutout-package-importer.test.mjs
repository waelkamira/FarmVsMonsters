import test from "node:test";
import { extractCutoutPackageZip } from "../game/studio/cutoutPackageZip.server.mjs";
import { RIG as PVZCutoutRig } from "../game/studio/pvzRig.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";
import { cloneStudioAsset, restoreStudioAssetRevision, snapshotStudioAsset } from "../game/studio/assetVersions.mjs";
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
  assert.equal(extracted.previewBytes.length > 24, true);
  assert.equal(extracted.rig.parts.filter((part) => part.type === "wheel").length, 2);
});

test("M003 package validates and preserves external ID plus reviewed state list", () => {
  const result = validateCutoutCharacterPackage({ manifest, definition, rig, effects });
  assert.equal(result.id, "m003");
  assert.equal(result.externalId, "M003");
  assert.deepEqual(result.needsReview.sort(), ["attack", "death", "hit", "idle", "spawn"]);
  assert.deepEqual(result.availableAnimations, ["walk"]);
  assert.equal(result.rig.stride, 34);
  assert.equal(Object.keys(result.statusEffects.effects).length, 23);
  assert.ok(Object.values(result.statusEffects.effects).every((effect) => effect.enabled === true));
});

test("M003 drill rotation is doubled in the committed package", () => {
  const track = rig.animations.walk.tracks.find((item) => item.target === "drill" && item.property === "turnsPerCycle");
  assert.equal(track.curve.value, 6);
});

test("M003 adapter produces cutout, wheel and helical drill descriptors", () => {
  const result = createCutoutRigDefinition(rig, "walk", definition);
  assert.equal(result.parts.filter((part) => part.type === "wheel").length, 2);
  assert.equal(result.parts.filter((part) => part.type === "screw").length, 1);
  assert.equal(result.parts.find((part) => part.id === "leg").cut, true);
  assert.equal(result.parts.find((part) => part.id === "head").cut, false);
  assert.equal(result.parts.find((part) => part.id === "drill").rate, 6);
});

test("curve descriptors remain data-only and sum composes curves", () => {
  const sum = evaluateCutoutCurve({ fn: "sum", terms: [{ fn: "const", value: 2 }, { fn: "sin", a: 1, f: 0, o: 0 }] });
  assert.equal(sum(0.25), 2);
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

test("catalog records retain the imported cutout package and runtime renderer is exported", () => {
  const validated = validateCutoutCharacterPackage({ manifest, definition, rig, effects });
  const asset = {
    id: validated.id, type: "monster", name: validated.name, path: "/assets/monsters/m003.png",
    cutoutRigProfile: { version: 1, rig, sourceImage: definition.sourceImage, locomotion: definition.locomotion }
  };
  const catalog = createStudioCatalogRecord(asset, [asset]);
  assert.deepEqual(catalog.cutoutRigProfile, asset.cutoutRigProfile);
  assert.equal(typeof PVZCutoutRig.make, "function");
});

test("cyclic part hierarchies are rejected before reaching the canvas renderer", () => {
  const cyclic = structuredClone(rig);
  cyclic.parts.find((part) => part.id === "leg").parent = "head";
  cyclic.parts.find((part) => part.id === "head").parent = "leg";
  assert.throws(() => createCutoutRigDefinition(cyclic, "walk", definition), /parent cycle detected/);
});

test("cutout package survives Studio snapshots, restores and clones", () => {
  const profile = { version: 1, rig, sourceImage: definition.sourceImage, locomotion: definition.locomotion };
  const asset = { id: "m003", type: "monster", name: "M003", path: "/assets/monsters/m003.png", cutoutRigProfile: profile };
  const snapshot = snapshotStudioAsset(asset, 1);
  assert.deepEqual(snapshot.cutoutRigProfile, profile);
  const restored = restoreStudioAssetRevision({ ...asset, revision: 1, versions: [snapshot] }, 1);
  assert.deepEqual(restored.cutoutRigProfile, profile);
  const clone = cloneStudioAsset(asset, "m003-copy", "M003 copy");
  assert.deepEqual(clone.cutoutRigProfile, profile);
});
