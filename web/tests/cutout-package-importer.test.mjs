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
  resolveCutoutAnimationState,
  validateCutoutCharacterPackage
} from "../game/studio/cutoutPackageImporter.mjs";
import { calculateCutoutUniformScale, calculateUniformFitScale } from "../game/studio/cutoutRigScale.mjs";
import { approveCutoutAnimationProfile, mergeCutoutAnimationReviewState } from "../game/studio/cutoutAnimationReview.mjs";
import { isCompatiblePhaserVersion } from "../game/studio/phaserSemverCompatibility.mjs";

const readJson = async (name) => JSON.parse(await readFile(new URL("../../files from claude/" + name, import.meta.url), "utf8"));
const [manifest, definition, rig, effects, pvzRuntime, battleRuntime, importRoute] = await Promise.all([
  readJson("manifest.json"), readJson("monster-def.json"), readJson("pvz-rig.json"), readJson("pvz-effects.json"),
  readFile(new URL("../game/studio/pvzRig.mjs", import.meta.url), "utf8"),
  readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8"),
  readFile(new URL("../app/api/studio/cutout-import/route.js", import.meta.url), "utf8")
]);

test("the committed M003 ZIP extracts safely and matches the unpacked definitions", async () => {
  const zip = await readFile(new URL("../../files from claude/M003.zip", import.meta.url));
  const extracted = extractCutoutPackageZip(zip);
  assert.equal(extracted.manifest.assetId, "M003");
  assert.equal(extracted.definition.externalId, "M003");
  assert.equal(extracted.previewBytes.length > 24, true);
  assert.equal(extracted.rig.parts.filter((part) => part.type === "wheel").length, 2);
});

test("Cutout package manifests use the shared Phaser 3.90+ compatibility range", () => {
  for (const engineVersion of ["3.90.0", "3.90.1", "3.90.12", "3.91.0", "3.99.99"]) {
    assert.equal(isCompatiblePhaserVersion(engineVersion).compatible, true);
    assert.doesNotThrow(() => validateCutoutCharacterPackage({
      manifest: { ...manifest, engineVersion }, definition, rig, effects
    }));
  }
  for (const engineVersion of ["3.89.9", "4.0.0", "3.90", "invalid", undefined]) {
    assert.equal(isCompatiblePhaserVersion(engineVersion).compatible, false);
    assert.throws(() => validateCutoutCharacterPackage({
      manifest: { ...manifest, engineVersion }, definition, rig, effects
    }), /Unsupported package or Phaser version/);
  }
  assert.throws(() => validateCutoutCharacterPackage({
    manifest: { ...manifest, engine: "other-engine" }, definition, rig, effects
  }), /Unsupported package or Phaser version/);
});

test("M003 package validates and preserves external ID plus reviewed state list", () => {
  const result = validateCutoutCharacterPackage({ manifest, definition, rig, effects });
  assert.equal(result.id, "m003");
  assert.equal(result.externalId, "M003");
  assert.deepEqual(result.needsReview.sort(), ["attack", "death", "hit", "idle", "spawn"]);
  assert.deepEqual(result.availableAnimations, ["walk"]);
  assert.deepEqual(result.reviewedAnimations, ["walk"]);
  assert.equal(result.rig.stride, 34);
  assert.equal(result.rig.stateId, "walk");
  assert.equal(result.rig.durationMs, 666.67);
  assert.equal(result.rig.loop, true);
  assert.equal(Object.keys(result.statusEffects.effects).length, 23);
  assert.ok(Object.values(result.statusEffects.effects).every((effect) => effect.enabled === true));
});

test("all explicitly rig-backed animation states are imported while missing states remain under review", () => {
  const multiRig = structuredClone(rig);
  multiRig.animations.idle = structuredClone(rig.animations.walk);
  const multiDefinition = {
    ...definition,
    animations: { ...definition.animations, idle: "rig" }
  };
  const result = validateCutoutCharacterPackage({ manifest, definition: multiDefinition, rig: multiRig, effects });
  assert.deepEqual(result.availableAnimations.sort(), ["idle", "walk"]);
  assert.deepEqual(result.reviewedAnimations.sort(), ["idle", "walk"]);
  assert.ok(result.needsReview.includes("attack"));
  assert.ok(!result.needsReview.includes("idle"));
});

test("pending Cutout clips can be approved only when rig data exists, with an audit record", () => {
  const multiRig = structuredClone(rig);
  multiRig.animations.attack = structuredClone(rig.animations.walk);
  const multiDefinition = {
    ...definition,
    animations: { ...definition.animations, attack: "needs-review" }
  };
  const validated = validateCutoutCharacterPackage({ manifest, definition: multiDefinition, rig: multiRig, effects });
  const profile = {
    rig: multiRig,
    sourceImage: multiDefinition.sourceImage,
    availableAnimations: validated.availableAnimations,
    reviewedAnimations: validated.reviewedAnimations,
    needsReview: validated.needsReview,
    locomotion: multiDefinition.locomotion || {}
  };
  const approved = approveCutoutAnimationProfile(profile, "attack", {
    reviewedAt: "2026-12-05T10:00:00.000Z",
    reviewerSessionId: "0123456789abcdef",
    auditId: "audit-attack-001"
  });
  assert.equal(approved.alreadyReviewed, false);
  assert.deepEqual(approved.profile.reviewedAnimations, ["walk", "attack"]);
  assert.ok(!approved.profile.needsReview.includes("attack"));
  assert.ok(approved.profile.needsReview.includes("idle"));
  assert.equal(approved.auditEntry.animationId, "attack");
  assert.equal(approved.auditEntry.action, "approved");
  assert.equal(approved.auditEntry.previewConfirmed, true);
  assert.equal(approved.auditEntry.reviewer.type, "authenticated-studio-session");
  assert.equal(approved.auditEntry.reviewer.sessionId, "0123456789abcdef");
  assert.equal(approved.profile.animationReviewAudit.length, 1);

  const repeated = approveCutoutAnimationProfile(approved.profile, "attack", {
    reviewedAt: "2026-12-05T10:01:00.000Z",
    reviewerSessionId: "0123456789abcdef",
    auditId: "audit-attack-002"
  });
  assert.equal(repeated.alreadyReviewed, true);
  assert.equal(repeated.auditEntry, null);
  assert.equal(repeated.profile.animationReviewAudit.length, 1);
});

test("reimport preserves unchanged Studio approvals and invalidates changed clip definitions", () => {
  const multiRig = structuredClone(rig);
  multiRig.animations.attack = structuredClone(rig.animations.walk);
  multiRig.animations.attack.tracks[0].curve.a += 3;
  const multiDefinition = {
    ...definition,
    animations: { ...definition.animations, attack: "needs-review" }
  };
  const validated = validateCutoutCharacterPackage({ manifest, definition: multiDefinition, rig: multiRig, effects });
  const incoming = {
    version: 1,
    rig: multiRig,
    sourceImage: multiDefinition.sourceImage,
    availableAnimations: validated.availableAnimations,
    reviewedAnimations: validated.reviewedAnimations,
    needsReview: validated.needsReview,
    locomotion: multiDefinition.locomotion || {}
  };
  const firstImport = mergeCutoutAnimationReviewState(null, incoming);
  const approved = approveCutoutAnimationProfile(firstImport, "attack", {
    reviewedAt: "2026-12-05T10:00:00.000Z",
    reviewerSessionId: "0123456789abcdef",
    auditId: "audit-attack-101"
  });

  const unchangedReimport = mergeCutoutAnimationReviewState(approved.profile, incoming, {
    reviewedAt: "2026-12-05T10:02:00.000Z",
    packageVersion: "1.0.0"
  });
  assert.ok(unchangedReimport.reviewedAnimations.includes("attack"));
  assert.ok(!unchangedReimport.needsReview.includes("attack"));
  assert.equal(unchangedReimport.animationReviewAudit.length, 1);

  const changedRig = structuredClone(multiRig);
  changedRig.animations.attack.tracks[0].curve.a += 1;
  const changedReimport = mergeCutoutAnimationReviewState(approved.profile, {
    ...incoming,
    rig: changedRig
  }, { reviewedAt: "2026-12-05T10:03:00.000Z", packageVersion: "1.0.1" });
  assert.ok(!changedReimport.reviewedAnimations.includes("attack"));
  assert.ok(changedReimport.needsReview.includes("attack"));
  assert.equal(changedReimport.animationReviewAudit.at(-1).action, "invalidated");
  assert.equal(changedReimport.animationReviewAudit.at(-1).reason, "animation-definition-changed");
});

test("new rig clips on a replacement package remain pending even if the producer labels them rig-backed", () => {
  const multiRig = structuredClone(rig);
  multiRig.animations.attack = structuredClone(rig.animations.walk);
  const multiDefinition = {
    ...definition,
    animations: { ...definition.animations, attack: "needs-review" }
  };
  const validated = validateCutoutCharacterPackage({ manifest, definition: multiDefinition, rig: multiRig, effects });
  const previous = mergeCutoutAnimationReviewState(null, {
    version: 1,
    rig: multiRig,
    sourceImage: multiDefinition.sourceImage,
    availableAnimations: validated.availableAnimations,
    reviewedAnimations: validated.reviewedAnimations,
    needsReview: validated.needsReview,
    locomotion: multiDefinition.locomotion || {}
  });
  const newRig = structuredClone(multiRig);
  newRig.animations.idle = structuredClone(multiRig.animations.walk);
  const next = mergeCutoutAnimationReviewState(previous, {
    version: 1,
    rig: newRig,
    sourceImage: multiDefinition.sourceImage,
    availableAnimations: [...validated.availableAnimations, "idle"],
    reviewedAnimations: ["walk", "idle"],
    needsReview: validated.needsReview.filter((id) => id !== "idle"),
    locomotion: multiDefinition.locomotion || {}
  });
  assert.ok(next.reviewedAnimations.includes("walk"));
  assert.ok(!next.reviewedAnimations.includes("idle"));
  assert.ok(next.needsReview.includes("idle"));
});

test("Cutout states without an actual rig clip cannot be approved", () => {
  const validated = validateCutoutCharacterPackage({ manifest, definition, rig, effects });
  const profile = {
    rig,
    sourceImage: definition.sourceImage,
    availableAnimations: validated.availableAnimations,
    reviewedAnimations: validated.reviewedAnimations,
    needsReview: validated.needsReview
  };
  assert.throws(
    () => approveCutoutAnimationProfile(profile, "attack", {
      reviewedAt: "2026-12-05T10:00:00.000Z",
      reviewerSessionId: "0123456789abcdef",
      auditId: "audit-missing-001"
    }),
    (error) => error.code === "CUTOUT_ANIMATION_NOT_AVAILABLE"
  );
});

test("a package cannot claim an animation is rig-backed when its rig data is missing", () => {
  const invalidDefinition = {
    ...definition,
    animations: { ...definition.animations, attack: "rig" }
  };
  assert.throws(
    () => validateCutoutCharacterPackage({ manifest, definition: invalidDefinition, rig, effects }),
    /declared as rig-backed but is missing/
  );
});

test("one-shot cutout states retain their authored duration and loop policy", () => {
  const oneShotRig = structuredClone(rig);
  oneShotRig.animations.attack = { ...structuredClone(rig.animations.walk), durationMs: 420, loop: false };
  const oneShotDefinition = { ...definition, animations: { ...definition.animations, attack: "rig" } };
  const result = validateCutoutCharacterPackage({ manifest, definition: oneShotDefinition, rig: oneShotRig, effects });
  const attack = createCutoutRigDefinition(oneShotRig, "attack", definition);
  assert.ok(result.reviewedAnimations.includes("attack"));
  assert.equal(attack.loop, false);
  assert.equal(attack.durationMs, 420);
});

test("malformed loop metadata is rejected before the package can be saved", () => {
  const invalidRig = structuredClone(rig);
  invalidRig.animations.walk.loop = "forever";
  assert.throws(
    () => validateCutoutCharacterPackage({ manifest, definition, rig: invalidRig, effects }),
    /animation.loop must be a boolean/
  );
});

test("cutout state resolution prefers the requested reviewed state and uses safe fallbacks", () => {
  const available = ["idle", "walk", "attack"];
  assert.equal(resolveCutoutAnimationState("attack", available), "attack");
  assert.equal(resolveCutoutAnimationState("run", available), "walk");
  assert.equal(resolveCutoutAnimationState("death", available), "idle");
  assert.equal(resolveCutoutAnimationState("spawn", ["walk"]), "walk");
  assert.equal(resolveCutoutAnimationState("hit", []), null);
});

test("every packaged cutout animation is validated before import mutation", () => {
  const invalidReviewedRig = structuredClone(rig);
  invalidReviewedRig.animations.idle = structuredClone(rig.animations.walk);
  invalidReviewedRig.animations.idle.tracks[0].target = "missing-part";
  const reviewedDefinition = { ...definition, animations: { ...definition.animations, idle: "rig" } };
  assert.throws(
    () => validateCutoutCharacterPackage({ manifest, definition: reviewedDefinition, rig: invalidReviewedRig, effects }),
    /missing part/
  );

  const invalidPendingRig = structuredClone(rig);
  invalidPendingRig.animations.idle = structuredClone(rig.animations.walk);
  invalidPendingRig.animations.idle.tracks[0].target = "missing-part";
  assert.throws(
    () => validateCutoutCharacterPackage({ manifest, definition, rig: invalidPendingRig, effects }),
    /missing part/
  );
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

test("keyframe curves preserve exact endpoints and distinguish looping from non-looping completion", () => {
  const keyframes = {
    fn: "keyframes",
    easing: "linear",
    points: [
      { t: 0, v: 10 },
      { t: 0.5, v: 20 },
      { t: 1, v: 42 }
    ]
  };
  const oneShot = evaluateCutoutCurve(keyframes, 0, false);
  assert.equal(oneShot(0), 10);
  assert.equal(oneShot(0.25), 15);
  assert.equal(oneShot(0.5), 20);
  assert.equal(oneShot(1), 42);
  assert.equal(oneShot(1.5), 42);
  assert.equal(oneShot(-0.25), 10);

  const looping = evaluateCutoutCurve(keyframes, 0, true);
  assert.equal(looping(0), 10);
  assert.equal(looping(0.5), 20);
  assert.equal(looping(1), 10);
  assert.equal(looping(-0.25), 31);
  assert.equal(looping(1.25), 15);

  const eased = evaluateCutoutCurve({
    fn: "keyframes",
    easing: "out",
    points: [
      { t: 0, v: 10 },
      { t: 1, v: 42 }
    ]
  }, 0, false);
  assert.equal(eased(0.5), 34);
});

test("Cutout uniform fit scale is identical for X and Y across different aspect ratios", () => {
  const portrait = calculateCutoutUniformScale(292, 370);
  const wide = calculateCutoutUniformScale(512, 256);
  const tall = calculateCutoutUniformScale(200, 500);
  assert.equal(portrait, 0.918 * Math.min(360 / 292, 298 / 370));
  assert.equal(wide, 0.918 * Math.min(360 / 512, 298 / 256));
  assert.equal(tall, 0.918 * Math.min(360 / 200, 298 / 500));
  assert.equal(portrait > 0, true);
  assert.equal(wide > 0, true);
  assert.equal(tall > 0, true);
});

test("generic uniform fit scale preserves aspect ratio under both width and height caps", () => {
  const wide = calculateUniformFitScale(600, 300, { fitWidth: 100, fitHeight: 100 });
  const tall = calculateUniformFitScale(300, 600, { fitWidth: 100, fitHeight: 100 });
  assert.equal(wide, 100 / 600);
  assert.equal(600 * wide, 100);
  assert.equal(300 * wide, 50);
  assert.equal(tall, 100 / 600);
  assert.equal(300 * tall, 50);
  assert.equal(600 * tall, 100);
  assert.throws(() => calculateUniformFitScale(0, 100, { fitWidth: 100, fitHeight: 100 }), /positive finite dimensions/);
});

test("BattleScene uses uniform fitting for Cutout, legacy rigProfile, PVZ, and image fallback paths", () => {
  assert.match(battleRuntime, /calculateCutoutUniformScale\(outputWidth, outputHeight\)/);
  assert.match(battleRuntime, /calculateCutoutUniformScale\(canvas\.width, canvas\.height\)/);
  assert.match(battleRuntime, /calculateUniformFitScale\(canvas\.width, canvas\.height, \{ fitWidth: maxWidth, fitHeight: height \}\)/);
  assert.match(battleRuntime, /calculateUniformFitScale\(outputWidth, outputHeight, \{ fitWidth: maxWidth, fitHeight: height \}\)/);
  assert.match(battleRuntime, /calculateUniformFitScale\(frame\.realWidth, frame\.realHeight, \{ fitWidth: maxWidth, fitHeight: height \}\)/);
  assert.match(battleRuntime, /rig\.root\.setScale\(uniformScale\)/);
  assert.match(battleRuntime, /studioRig\.root\.setScale\(\(studioMonster\.flipX \? -1 : 1\) \* rigScale, rigScale\)/);
  assert.match(battleRuntime, /\.setDisplaySize\(width, displayHeight\)/);
  assert.match(battleRuntime, /this\.add\.image\(0, 2, textureKey\)\.setOrigin\(0\.5, 1\)\.setDisplaySize\(width, displayHeight\)/);
  assert.doesNotMatch(battleRuntime, /0\.918 \* 360 \/ canvas\.width/);
  assert.doesNotMatch(battleRuntime, /width \/ canvas\.width, height \/ canvas\.height/);
  assert.match(battleRuntime, /Studio cutout rig unavailable; preserving image fallback/);
});

test("invalid package identity and unsupported track targets are rejected", () => {
  assert.throws(() => validateCutoutCharacterPackage({
    manifest: { ...manifest, assetId: "M999" }, definition, rig, effects
  }), /mismatched external asset ID/);
  const broken = structuredClone(rig);
  broken.animations.walk.tracks[0].target = "missing-part";
  assert.throws(() => createCutoutRigDefinition(broken, "walk", definition), /missing part/);
});

test("cutout packages reject unknown rig fields and unsupported curves with diagnostic context", () => {
  const unexpectedRig = structuredClone(rig);
  unexpectedRig.animations.walk.tracks[0].mystery = true;
  assert.throws(
    () => validateCutoutCharacterPackage({ manifest, definition, rig: unexpectedRig, effects }),
    (error) => error.code === "UNKNOWN_FIELD" &&
      error.file === "pvz-rig.json" &&
      error.path === "rig.animations.walk.tracks[0].mystery"
  );

  const unsupportedCurve = structuredClone(rig);
  unsupportedCurve.animations.walk.tracks[0].curve.fn = "cubic-bezier";
  assert.throws(
    () => validateCutoutCharacterPackage({ manifest, definition, rig: unsupportedCurve, effects }),
    (error) => error.code === "UNKNOWN_CAPABILITY" &&
      error.capability === "curve function: cubic-bezier"
  );

  assert.throws(
    () => validateCutoutCharacterPackage({
      manifest, definition, rig, effects: { version: 1, effects: { madeup: {} } }
    }),
    (error) => error.code === "UNKNOWN_CAPABILITY" &&
      error.file === "pvz-effects.json" &&
      error.path === "effects.effects.madeup"
  );
});

test("catalog records retain the imported cutout package and runtime renderer is exported", () => {
  const validated = validateCutoutCharacterPackage({ manifest, definition, rig, effects });
  const asset = {
    id: validated.id, type: "monster", name: validated.name, path: "/assets/monsters/m003.png",
    cutoutRigProfile: { version: 1, rig, sourceImage: definition.sourceImage, availableAnimations: ["walk"], reviewedAnimations: ["walk"], needsReview: ["idle", "attack", "hit", "death", "spawn"], locomotion: definition.locomotion }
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

test("battle runtime switches reviewed cutout states and completes one-shot actions", () => {
  assert.match(pvzRuntime, /setDefinition\(def\)/);
  assert.match(pvzRuntime, /this\.by\.root=this\.root/);
  assert.match(pvzRuntime, /onComplete\(handler\)/);
  assert.match(pvzRuntime, /restart\(\)/);
  assert.match(pvzRuntime, /completionHoldMs>=120/);
  assert.match(battleRuntime, /resolveCutoutAnimationState\(requested, Object\.keys\(definitions\)\)/);
  assert.match(battleRuntime, /force && \["hit", "death", "spawn"\]\.includes\(stateId\)/);
  assert.match(battleRuntime, /key === "monster-01-hit" \? "hit"/);
  assert.match(battleRuntime, /rig\.state === "hit" && monster\.hitAnimUntil/);
  assert.match(battleRuntime, /!\["attack", "hit", "death"\]\.includes\(requested\)/);
  assert.match(battleRuntime, /hitStopCutoutRestore/);
  assert.match(battleRuntime, /monster\.studioCutoutRig\) \? "monster-01-hit"/);
  assert.match(battleRuntime, /studioCutoutRig\.onComplete/);
  assert.match(importRoute, /reviewedAnimations: validated\.reviewedAnimations/);
});

test("cutout package survives Studio snapshots, restores and clones", () => {
  const profile = { version: 1, rig, sourceImage: definition.sourceImage, availableAnimations: ["walk"], reviewedAnimations: ["walk"], needsReview: ["idle", "attack", "hit", "death", "spawn"], locomotion: definition.locomotion };
  const asset = { id: "m003", type: "monster", name: "M003", path: "/assets/monsters/m003.png", cutoutRigProfile: profile };
  const snapshot = snapshotStudioAsset(asset, 1);
  assert.deepEqual(snapshot.cutoutRigProfile, profile);
  const restored = restoreStudioAssetRevision({ ...asset, revision: 1, versions: [snapshot] }, 1);
  assert.deepEqual(restored.cutoutRigProfile, profile);
  const clone = cloneStudioAsset(asset, "m003-copy", "M003 copy");
  assert.deepEqual(clone.cutoutRigProfile, profile);
});
