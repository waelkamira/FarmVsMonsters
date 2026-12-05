import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PATCH } from "../app/api/studio/assets/route.js";
import { createStudioSession } from "../game/studio/signedSession.mjs";
import { validateCutoutCharacterPackage } from "../game/studio/cutoutPackageImporter.mjs";
import { restoreStudioAssetRevision } from "../game/studio/assetVersions.mjs";

const readJson = async (name) => JSON.parse(await readFile(new URL("../../files from claude/" + name, import.meta.url), "utf8"));

test("pending clips are exposed only in the authenticated Studio preview mode", async () => {
  const [battleScene, reviewUI] = await Promise.all([
    readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8"),
    readFile(new URL("../app/fx-studio/CutoutAnimationReview.jsx", import.meta.url), "utf8")
  ]);
  assert.ok(battleScene.includes('this.isStudioCutoutReview = this.isStudioPlaytest && this.studioTestType === "monster" && studioTestParams.get("cutoutReview") === "1";'));
  assert.ok(battleScene.includes("this.isStudioCutoutReview && Array.isArray(profile.availableAnimations)"));
  assert.ok(battleScene.includes('command.startsWith("cutout-animation:")'));
  assert.ok(battleScene.includes("monster.studioCutoutReviewAnimationId = animationId"));
  assert.ok(battleScene.includes('type: "farm-monster-cutout-animation-previewed"'));
  assert.ok(battleScene.includes("this.time.delayedCall(previewCycleMs"));
  assert.ok(battleScene.includes("monster.studioCutoutReviewAnimationId !== animationId"));
  assert.ok(reviewUI.includes('cutoutReview: "1"'));
  assert.ok(reviewUI.includes("previewConfirmed: true"));
  assert.ok(reviewUI.includes("!previewed[animationId] || !confirmed[animationId] || readOnly"));
});

test("Cutout animation approval requires a preview confirmation, checks revision, and records an auditable snapshot", async () => {
  const [manifest, definition, baseRig, effects] = await Promise.all([
    readJson("manifest.json"),
    readJson("monster-def.json"),
    readJson("pvz-rig.json"),
    readJson("pvz-effects.json")
  ]);
  const rig = structuredClone(baseRig);
  rig.animations.attack = structuredClone(baseRig.animations.walk);
  const reviewDefinition = {
    ...definition,
    animations: { ...definition.animations, attack: "needs-review" }
  };
  const validated = validateCutoutCharacterPackage({ manifest, definition: reviewDefinition, rig, effects });
  const asset = {
    id: validated.id,
    externalId: validated.externalId,
    type: "monster",
    name: validated.name,
    status: "testing",
    revision: 1,
    path: "/assets/monsters/m003.png",
    cutoutRigProfile: {
      version: 1,
      sourceImage: reviewDefinition.sourceImage,
      rig,
      availableAnimations: validated.availableAnimations,
      reviewedAnimations: validated.reviewedAnimations,
      needsReview: validated.needsReview,
      locomotion: reviewDefinition.locomotion || {}
    }
  };

  const originalCwd = process.cwd();
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSecret = process.env.STUDIO_SESSION_SECRET;
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "fvm-cutout-review-"));
  const secret = "cutout-review-test-secret-with-enough-entropy";
  const session = createStudioSession(secret);
  const cookie = `fvm_studio_session=${session}`;
  try {
    process.env.NODE_ENV = "test";
    process.env.STUDIO_SESSION_SECRET = secret;
    process.chdir(tempRoot);
    await mkdir(path.join(tempRoot, "game/data"), { recursive: true });
    await writeFile(path.join(tempRoot, "game/data/studioAssetRegistry.json"), JSON.stringify({ version: 1, assets: [asset] }, null, 2));

    async function patch(body) {
      return PATCH(new NextRequest("http://localhost/api/studio/assets", {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body)
      }));
    }

    const noPreview = await patch({
      id: asset.id,
      operation: "approve-cutout-animation",
      animationId: "attack",
      previewConfirmed: false,
      expectedRevision: 1
    });
    assert.equal(noPreview.status, 400);

    const approvedResponse = await patch({
      id: asset.id,
      operation: "approve-cutout-animation",
      animationId: "attack",
      previewConfirmed: true,
      expectedRevision: 1
    });
    const approvedData = await approvedResponse.json();
    assert.equal(approvedResponse.status, 200, JSON.stringify(approvedData));
    assert.equal(approvedData.asset.revision, 2);
    assert.equal(approvedData.asset.status, "testing");
    assert.equal(approvedData.asset.monsterProductionProfile.lifecycle.stage, "ready-to-test");
    assert.equal(approvedData.asset.monsterProductionProfile.lifecycle.testRecord, null);
    assert.ok(approvedData.asset.cutoutRigProfile.reviewedAnimations.includes("attack"));
    assert.ok(!approvedData.asset.cutoutRigProfile.needsReview.includes("attack"));
    assert.equal(approvedData.auditEntry.animationId, "attack");
    assert.equal(approvedData.auditEntry.action, "approved");
    assert.equal(approvedData.auditEntry.previewConfirmed, true);
    assert.equal(approvedData.auditEntry.reviewer.type, "authenticated-studio-session");
    assert.match(approvedData.auditEntry.reviewer.sessionId, /^[a-f0-9]{16}$/);
    assert.equal(approvedData.asset.cutoutRigProfile.animationReviewAudit.length, 1);

    const previousRevision = restoreStudioAssetRevision(approvedData.asset, 1);
    assert.ok(previousRevision.cutoutRigProfile.needsReview.includes("attack"));
    assert.ok(!previousRevision.cutoutRigProfile.reviewedAnimations.includes("attack"));

    const staleResponse = await patch({
      id: asset.id,
      operation: "approve-cutout-animation",
      animationId: "idle",
      previewConfirmed: true,
      expectedRevision: 1
    });
    const staleData = await staleResponse.json();
    assert.equal(staleResponse.status, 409);
    assert.equal(staleData.code, "STUDIO_ASSET_REVISION_CONFLICT");

    const missingResponse = await patch({
      id: asset.id,
      operation: "approve-cutout-animation",
      animationId: "idle",
      previewConfirmed: true,
      expectedRevision: 2
    });
    const missingData = await missingResponse.json();
    assert.equal(missingResponse.status, 409);
    assert.equal(missingData.code, "CUTOUT_ANIMATION_NOT_AVAILABLE");

    const repeatedResponse = await patch({
      id: asset.id,
      operation: "approve-cutout-animation",
      animationId: "attack",
      previewConfirmed: true,
      expectedRevision: 2
    });
    const repeatedData = await repeatedResponse.json();
    assert.equal(repeatedResponse.status, 200);
    assert.equal(repeatedData.alreadyReviewed, true);
    assert.equal(repeatedData.asset.revision, 2);
    assert.equal(repeatedData.asset.cutoutRigProfile.animationReviewAudit.length, 1);

    const registryPath = path.join(tempRoot, "game/data/studioAssetRegistry.json");
    const archivedRegistry = JSON.parse(await readFile(registryPath, "utf8"));
    archivedRegistry.assets[0].status = "archived";
    await writeFile(registryPath, JSON.stringify(archivedRegistry, null, 2));
    const archivedResponse = await patch({
      id: asset.id,
      operation: "approve-cutout-animation",
      animationId: "attack",
      previewConfirmed: true,
      expectedRevision: 2
    });
    const archivedData = await archivedResponse.json();
    assert.equal(archivedResponse.status, 409);
    assert.equal(archivedData.code, "STUDIO_ASSET_ARCHIVED");
  } finally {
    process.chdir(originalCwd);
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalSecret === undefined) delete process.env.STUDIO_SESSION_SECRET;
    else process.env.STUDIO_SESSION_SECRET = originalSecret;
    await rm(tempRoot, { recursive: true, force: true });
  }
});
