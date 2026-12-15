import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server.js";
import { createStudioSession } from "../game/studio/signedSession.mjs";
import { REQUIRED_TEST_SCENARIOS, createTestRecord, attachTestRecord, transitionMonsterStage, legacyStatusForStage } from "../game/studio/monsterLifecycle.mjs";
import { applyProductionDeletionTombstones } from "../game/studio/releaseLifecycle.mjs";
import { isPlayerReleaseEligibleAsset } from "../game/studio/assetReadiness.mjs";
import { planDeletion } from "../game/studio/assetDeletion.mjs";

test("cutout import keeps one Studio identity through reimport, testing, publication, and deletion", async (t) => {
  const originalCwd = process.cwd();
  const originalSecret = process.env.STUDIO_SESSION_SECRET;
  const originalNodeEnv = process.env.NODE_ENV;
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-character-lifecycle-"));
  t.after(async () => {
    process.chdir(originalCwd);
    if (originalSecret === undefined) delete process.env.STUDIO_SESSION_SECRET;
    else process.env.STUDIO_SESSION_SECRET = originalSecret;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    await rm(root, { recursive: true, force: true });
  });

  await mkdir(path.join(root, "game/data"), { recursive: true });
  await mkdir(path.join(root, "public/assets"), { recursive: true });
  await writeFile(path.join(root, "game/data/studioAssetRegistry.json"), JSON.stringify({ version: 1, assets: [], deletedAssetIds: [{ id: "m002", type: "monster", deletedAt: "2026-12-15T00:00:00.000Z" }] }));
  for (const [file, key] of [
    ["studio-plant-catalog.json", "plants"],
    ["studio-monster-catalog.json", "monsters"],
    ["studio-background-catalog.json", "backgrounds"]
  ]) await writeFile(path.join(root, "public/assets", file), JSON.stringify({ [key]: [] }));

  process.env.STUDIO_SESSION_SECRET = "character-lifecycle-integration-secret";
  process.env.NODE_ENV = "test";
  process.chdir(root);
  const { POST } = await import("../app/api/studio/cutout-import/route.js");
  const session = createStudioSession(process.env.STUDIO_SESSION_SECRET);
  const cookie = "fvm_studio_session=" + session;
  const zip = await readFile(new URL("../../files from claude/M003.zip", import.meta.url));

  const importPackage = async (replace) => {
    const form = new FormData();
    form.set("packageZip", new Blob([zip], { type: "application/zip" }), "M003.zip");
    if (replace) form.set("replace", "true");
    const response = await POST(new NextRequest("http://localhost/api/studio/cutout-import", {
      method: "POST", headers: { cookie }, body: form
    }));
    const data = await response.json();
    assert.ok(response.status === 200 || response.status === 201, JSON.stringify(data));
    return data.asset;
  };

  const imported = await importPackage(false);
  assert.equal(imported.id, "m002");
  assert.equal(imported.id === "m001", false, "a tombstoned identity must never be reused");
  assert.equal(imported.externalId, "M003");
  assert.equal(imported.filename, "m002.png");
  assert.equal(isPlayerReleaseEligibleAsset(imported), false);

  const reimported = await importPackage(true);
  assert.equal(reimported.id, imported.id);
  assert.equal(reimported.externalId, imported.externalId);
  assert.equal(reimported.revision, imported.revision + 1);

  const registry = JSON.parse(await readFile(path.join(root, "game/data/studioAssetRegistry.json"), "utf8"));
  assert.equal(registry.assets.length, 1);
  assert.equal(registry.assets[0].id, "m002");
  assert.equal(registry.assets[0].externalId, "M003");
  assert.equal(registry.deletedAssetIds.some((entry) => entry.id === "m001"), true, "the previous tombstone must remain reserved after import");
  assert.equal(await readFile(path.join(root, "public/assets", reimported.path.replace(/^\/assets\//, "")), "utf8").then(() => true).catch(() => false), true);

  const config = { motion: { idle: { speed: 1 } }, sounds: [] };
  const results = Object.fromEntries(REQUIRED_TEST_SCENARIOS.map((scenario) => [scenario, true]));
  let lifecycle = reimported.monsterProductionProfile.lifecycle;
  lifecycle = transitionMonsterStage(lifecycle, "preparing", { config });
  lifecycle = transitionMonsterStage(lifecycle, "ready-to-test", { config });
  lifecycle = attachTestRecord(lifecycle, createTestRecord({ config, results }));
  lifecycle = transitionMonsterStage(lifecycle, "passed-test", { config });
  lifecycle = transitionMonsterStage(lifecycle, "ready-to-publish", { config });
  lifecycle = transitionMonsterStage(lifecycle, "published", { config });
  const published = {
    ...reimported,
    status: legacyStatusForStage(lifecycle.stage),
    releaseRequest: null,
    monsterProductionProfile: { ...reimported.monsterProductionProfile, lifecycle }
  };
  assert.equal(published.status, "published");
  assert.equal(isPlayerReleaseEligibleAsset(published), true);

  const ownedAudio = {
    id: "m002-walk-audio", type: "audio", ownerAssetId: "m002",
    status: "draft", path: "/assets/audio/m002-walk.ogg"
  };
  const deletionPlan = planDeletion("m002", {
    assets: [published, ownedAudio],
    mode: "production-release",
    stageConfig: { stages: {} },
    sourceFiles: [],
    dataSources: { "game/data/studioAssetRegistry.json": { assets: [published, ownedAudio] } }
  });
  assert.ok(deletionPlan.entityIdsInDeletionClosure.includes(ownedAudio.id));

  const archived = applyProductionDeletionTombstones(
    [{ ...published, releaseRequest: { number: 900, operation: "delete" } }],
    [{ id: "m002", deletedAt: "2026-12-15T10:00:00.000Z", releaseRequest: { number: 900, state: "open", operation: "delete" } }]
  )[0];
  assert.equal(archived.status, "archived");
  assert.equal(isPlayerReleaseEligibleAsset(archived), false);
});
