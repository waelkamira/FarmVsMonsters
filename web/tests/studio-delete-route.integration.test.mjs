import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server.js";
import { createStudioSession } from "../game/studio/signedSession.mjs";
import { planDeletion, verifyLocalAssetDeletion } from "../game/studio/assetDeletion.mjs";
import { collectProjectDependencies } from "../game/studio/dependencyDiscovery.mjs";
import { enumerateRecordFiles } from "../game/studio/assetRecordFiles.mjs";

const secret = "studio-delete-route-integration-secret";
const json = (value) => JSON.stringify(value, null, 2) + "\n";

async function project(t, assets, options = {}) {
  const previous = { cwd: process.cwd(), secret: process.env.STUDIO_SESSION_SECRET, env: process.env.NODE_ENV };
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-delete-route-"));
  t.after(async () => {
    process.chdir(previous.cwd);
    if (previous.secret === undefined) delete process.env.STUDIO_SESSION_SECRET;
    else process.env.STUDIO_SESSION_SECRET = previous.secret;
    if (previous.env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.env;
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(path.join(root, "game/data"), { recursive: true });
  await mkdir(path.join(root, "public/assets/studio-test"), { recursive: true });
  await writeFile(path.join(root, "game/data/studioAssetRegistry.json"), json({ version: 1, assets, deletedAssetIds: [] }));
  await writeFile(path.join(root, "game/data/stageEncounterConfig.json"), json(options.stageConfig || { stages: {} }));
  for (const [file, key] of [
    ["studio-plant-catalog.json", "plants"],
    ["studio-monster-catalog.json", "monsters"],
    ["studio-background-catalog.json", "backgrounds"]
   ]) await writeFile(path.join(root, "public/assets", file), json(options.catalogs?.[file] || { [key]: [] }));
  await writeFile(path.join(root, "public/assets/studio-test/plant-catalog.json"), json(options.studioTestCatalog || { plants: [] }));
  await writeFile(path.join(root, "public/assets/asset-manifest.json"), json(options.manifest || { assets: [], groups: {}, assetCount: 0, totalBytes: 0 }));
  await writeFile(path.join(root, "public/assets/asset-audit.json"), json(options.audit || { assetCount: 0, totalBytes: 0, groups: {}, largeFiles: [], spritesheets: [], exactDuplicates: [] }));
  for (const asset of assets) {
    for (const file of enumerateRecordFiles(asset).filter((entry) => entry.ownedByRecord && entry.path.startsWith("/assets/"))) {
      const target = path.join(root, "public", file.path.slice(1));
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, Buffer.from("asset:" + file.path));
    }
  }
  process.env.STUDIO_SESSION_SECRET = secret;
  process.env.NODE_ENV = "test";
  process.chdir(root);
  const { PATCH } = await import("../app/api/studio/assets/route.js");
  const session = createStudioSession(secret);
  const cookie = "fvm_studio_session=" + session;
  const call = async (body) => {
    const response = await PATCH(new NextRequest("http://localhost/api/studio/assets", {
      method: "PATCH", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body)
    }));
    return { status: response.status, data: await response.json() };
  };
  return { root, call };
}

test("PATCH plan-delete and confirm-delete remove real owned files and preserve shared files", async (t) => {
  const shared = "/assets/shared/common.png";
  const rootAsset = {
    id: "m004", type: "monster", status: "draft", path: "/assets/monsters/m004.png",
    versions: [{ path: "/assets/monsters/m004-v1.png" }],
    universalPackage: { resourcePaths: { atlas: "/assets/universal/m004-atlas.png", audio: "/assets/universal/m004-audio.ogg" } },
    dependencies: [{ kind: "embedded-file", path: shared, ownership: "shared" }]
  };
  const childDraft = { id: "m004-audio", type: "audio", status: "draft", ownerAssetId: "m004", path: "/assets/audio/m004.ogg" };
  const childArchived = { id: "m004-old", type: "audio", status: "archived", ownerAssetId: "m004", path: "/assets/audio/m004-old.ogg" };
  const sharedDraft = { id: "draft-user", type: "plant", status: "draft", path: shared };
  const sharedArchived = { id: "archived-user", type: "plant", status: "archived", path: shared };
  const { root, call } = await project(t, [rootAsset, childDraft, childArchived, sharedDraft, sharedArchived]);
  const preview = await call({ id: "m004", operation: "plan-delete" });
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal(preview.data.canDelete, true, JSON.stringify(preview.data.plan?.blockers));
  assert.ok(preview.data.plan.entityIdsInDeletionClosure.includes("m004-audio"));
  assert.ok(preview.data.plan.entityIdsInDeletionClosure.includes("m004-old"));
  assert.ok(preview.data.plan.sharedFilesToKeep.some((item) => item.path === shared));
  const result = await call({ id: "m004", operation: "confirm-delete", planToken: preview.data.planToken });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  for (const file of [
    rootAsset.path, rootAsset.versions[0].path,
    ...Object.values(rootAsset.universalPackage.resourcePaths),
    childDraft.path, childArchived.path
  ]) await assert.rejects(access(path.join(root, "public", file.slice(1))), { code: "ENOENT" });
  await access(path.join(root, "public", shared.slice(1)));
  const registry = JSON.parse(await readFile(path.join(root, "game/data/studioAssetRegistry.json"), "utf8"));
  assert.deepEqual(registry.assets.map((item) => item.id).sort(), ["archived-user", "draft-user"]);
});

test("PATCH plan-delete blocks a file dependency with unknown ownership", async (t) => {
  const asset = {
    id: "m006", type: "monster", status: "draft", path: "/assets/monsters/m006.png",
    dependencies: [{ path: "/assets/unknown/shared-or-owned.bin" }]
  };
  const { call } = await project(t, [asset]);
  const preview = await call({ id: "m006", operation: "plan-delete" });
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal(preview.data.canDelete, false);
  assert.ok(preview.data.plan.blockers.some((message) => /ownership is unknown/i.test(message)));
  assert.ok(preview.data.plan.unresolvedDependencies.some((item) => item.path === "/assets/unknown/shared-or-owned.bin"));
});

test("production deletion closure includes owned draft and archived child records", async () => {
  const parent = { id: "m010", type: "monster", status: "published", path: "/assets/monsters/m010.png" };
  const draftChild = { id: "m010-draft-audio", type: "audio", status: "draft", ownerAssetId: "m010", path: "/assets/audio/m010-draft.ogg" };
  const archivedChild = { id: "m010-archived-audio", type: "audio", status: "archived", ownerAssetId: "m010", path: "/assets/audio/m010-archived.ogg" };
  const plan = await planDeletion("m010", {
    assets: [parent, draftChild, archivedChild],
    mode: "production-release",
    stageConfig: { stages: {} },
    sourceFiles: [],
    dataSources: {}
  });
  assert.ok(plan.entityIdsInDeletionClosure.includes("m010-draft-audio"));
  assert.ok(plan.entityIdsInDeletionClosure.includes("m010-archived-audio"));
  assert.ok(plan.filesToDelete.includes(draftChild.path));
  assert.ok(plan.filesToDelete.includes(archivedChild.path));
});
