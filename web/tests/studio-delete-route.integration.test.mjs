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
  await writeFile(path.join(root, "game/data/studioAssetRegistry.json"), json({ version: 1, assets, deletedAssetIds: options.deletedAssetIds || [] }));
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
  const { POST, PATCH } = await import("../app/api/studio/assets/route.js");
  const session = createStudioSession(secret);
  const cookie = "fvm_studio_session=" + session;
  const call = async (body) => {
    const response = await PATCH(new NextRequest("http://localhost/api/studio/assets", {
      method: "PATCH", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body)
    }));
    return { status: response.status, data: await response.json() };
  };
  const post = async (form) => {
    const response = await POST(new NextRequest("http://localhost/api/studio/assets", {
      method: "POST", headers: { cookie }, body: form
    }));
    return { status: response.status, data: await response.json() };
  };
  return { root, call, post };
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
  assert.equal(Object.hasOwn(result.data, "recoveryBackupDir"), false);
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

test("PATCH archive refuses a monster referenced by a stage wave", async (t) => {
  const monster = { id: "m010", type: "monster", status: "draft", path: "/assets/monsters/m010.png" };
  const { root, call } = await project(t, [monster], {
    stageConfig: { stages: { "1": { plants: [], monsters: [{ id: "m010", wave: 2 }] } } }
  });
  const stage = JSON.parse(await readFile(path.join(root, "game/data/stageEncounterConfig.json"), "utf8"));
  assert.equal(stage.stages["1"].monsters[0].id, "m010");
  const response = await call({ id: "m010", operation: "archive" });
  assert.equal(response.status, 409, JSON.stringify(response.data));
  assert.match(response.data.error, /الموجة/);
});

test("PATCH requires a deletion plan and reports repeated deletion as alreadyDeleted", async (t) => {
  const asset = { id: "m012", type: "monster", status: "draft", path: "/assets/monsters/m012.png" };
  const { call } = await project(t, [asset]);
  const unplanned = await call({ id: "m012", operation: "delete" });
  assert.equal(unplanned.status, 409);
  assert.equal(unplanned.data.code, "STUDIO_DELETE_PLAN_REQUIRED");

  const preview = await call({ id: "m012", operation: "plan-delete" });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.canDelete, true);
  const deleted = await call({ id: "m012", operation: "confirm-delete", planToken: preview.data.planToken });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.data));
  const repeated = await call({ id: "m012", operation: "delete" });
  assert.equal(repeated.status, 200);
  assert.equal(repeated.data.alreadyDeleted, true);
});

test("PATCH deletion cleans populated catalogs, stage background, Manifest, Audit, and Studio test catalog", async (t) => {
  const monster = { id: "m013", type: "monster", status: "draft", path: "/assets/monsters/m013.png" };
  const childAudio = { id: "m013-audio", type: "audio", status: "archived", ownerAssetId: "m013", path: "/assets/audio/m013.ogg" };
  const { root, call } = await project(t, [monster, childAudio], {
    stageConfig: { stages: { "1": { plants: [], monsters: [{ id: "m013", wave: 1 }] } } },
    catalogs: {
      "studio-plant-catalog.json": { plants: [] },
      "studio-monster-catalog.json": { monsters: [{ id: "m013", path: monster.path }] },
      "studio-background-catalog.json": { backgrounds: [] }
    },
    studioTestCatalog: { plants: [{ id: "m013", path: monster.path }] },
    manifest: { assets: [
      { id: "m013", url: monster.path, group: "monsters", bytes: 11 },
      { id: childAudio.id, url: childAudio.path, group: "audio", bytes: 12 }
    ], assetCount: 2, totalBytes: 23, groups: {} },
    audit: {
      assetCount: 2, totalBytes: 23, groups: {},
      largeFiles: [{ id: "m013", url: monster.path }],
      spritesheets: [{ id: "m013", url: monster.path }],
      exactDuplicates: []
    }
  });
  const preview = await call({ id: "m013", operation: "plan-delete" });
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal(preview.data.canDelete, true, JSON.stringify(preview.data.plan?.blockers));
  assert.ok(preview.data.plan.entityIdsInDeletionClosure.includes(childAudio.id));
  const result = await call({ id: "m013", operation: "confirm-delete", planToken: preview.data.planToken });
  assert.equal(result.status, 200, JSON.stringify(result.data));

  const readJson = async (relative) => JSON.parse(await readFile(path.join(root, relative), "utf8"));
  assert.deepEqual((await readJson("public/assets/studio-monster-catalog.json")).monsters, []);
  assert.deepEqual((await readJson("public/assets/studio-background-catalog.json")).backgrounds, []);
  assert.deepEqual((await readJson("public/assets/studio-test/plant-catalog.json")).plants, []);
  const stage = await readJson("game/data/stageEncounterConfig.json");
  assert.deepEqual(stage.stages["1"].monsters, []);
  const manifest = await readJson("public/assets/asset-manifest.json");
  const audit = await readJson("public/assets/asset-audit.json");
  assert.equal(manifest.assetCount, 0);
  assert.equal(audit.assetCount, 0);
  assert.deepEqual(audit.largeFiles, []);
  assert.deepEqual(audit.spritesheets, []);
  await assert.rejects(access(path.join(root, "public", monster.path.slice(1))), { code: "ENOENT" });
  await assert.rejects(access(path.join(root, "public", childAudio.path.slice(1))), { code: "ENOENT" });

  const rediscovered = await collectProjectDependencies("m013", { projectRoot: root });
  assert.deepEqual(rediscovered.codeReferences, []);
  assert.equal(rediscovered.assets.some((asset) => asset.id === "m013" || asset.id === childAudio.id), false);
  assert.equal(rediscovered.referenceAssets.some((asset) => asset.id === "m013" || asset.id === childAudio.id), false);
  for (const [source, document] of Object.entries(rediscovered.dataSources)) {
    if (source === "game/data/studioAssetRegistry.json") continue; // tombstones intentionally retain deleted identity history
    assert.equal(JSON.stringify(document).includes('"m013"'), false, source);
    assert.equal(JSON.stringify(document).includes(monster.path), false, source);
    assert.equal(JSON.stringify(document).includes(childAudio.path), false, source);
  }
  const verification = await verifyLocalAssetDeletion({
    projectRoot: root,
    closureIds: ["m013", childAudio.id],
    filesToDelete: [monster.path, childAudio.path]
  });
  assert.equal(verification.ok, true, JSON.stringify(verification.issues));
});

test("PATCH verification failure rolls back every changed file and removes recovery directories", async (t) => {
  const asset = { id: "m014", type: "monster", status: "draft", path: "/assets/monsters/m014.png" };
  const { root, call } = await project(t, [asset], {
    catalogs: { "studio-monster-catalog.json": { monsters: [{ id: "m014", path: asset.path }] } },
    manifest: { assets: [{ id: "m014", url: asset.path, group: "monsters", bytes: 8 }], assetCount: 1, totalBytes: 8, groups: {} },
    audit: {
      assetCount: 1, totalBytes: 8, groups: {}, largeFiles: [], spritesheets: [], exactDuplicates: [],
      customRecords: [{ id: "m014", url: asset.path }]
    }
  });
  const paths = [
    "game/data/studioAssetRegistry.json",
    "game/data/stageEncounterConfig.json",
    "public/assets/studio-monster-catalog.json",
    "public/assets/asset-manifest.json",
    "public/assets/asset-audit.json",
    "public/assets/studio-test/plant-catalog.json"
  ];
  const before = new Map(await Promise.all(paths.map(async (relative) => [relative, await readFile(path.join(root, relative))])));
  const preview = await call({ id: "m014", operation: "plan-delete" });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.canDelete, true, JSON.stringify(preview.data.plan?.blockers));
  const result = await call({ id: "m014", operation: "confirm-delete", planToken: preview.data.planToken });
  assert.notEqual(result.status, 200);
  assert.match(result.data.error, /Post-delete verification failed/);
  for (const [relative, bytes] of before) assert.deepEqual(await readFile(path.join(root, relative)), bytes, relative);
  await access(path.join(root, "public", asset.path.slice(1)));
  await assert.rejects(access(path.join(root, ".studio-deletion-recovery")), { code: "ENOENT" });
});

test("plan-delete includes every historical revision file in its executable plan", async (t) => {
  const asset = {
    id: "m015", type: "monster", status: "draft", path: "/assets/monsters/m015.png",
    versions: [
      { path: "/assets/monsters/m015-v1.png" },
      { path: "/assets/monsters/m015-v2.png", universalPackage: { resourcePaths: { atlas: "/assets/monsters/m015-v2-atlas.png" } } }
    ]
  };
  const { call } = await project(t, [asset]);
  const preview = await call({ id: "m015", operation: "plan-delete" });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.canDelete, true, JSON.stringify(preview.data.plan?.blockers));
  for (const file of [asset.path, ...asset.versions.map((version) => version.path), asset.versions[1].universalPackage.resourcePaths.atlas]) {
    assert.ok(preview.data.plan.filesToDelete.includes(file), `historical file missing from deletion plan: ${file}`);
  }
});


test("PATCH clone rejects a tombstoned identity even when its normalized form differs", async (t) => {
  const asset = { id: "m020", type: "monster", status: "draft", path: "/assets/monsters/m020.png" };
  const { root, call } = await project(t, [asset], {
    deletedAssetIds: [{ id: "M-021.PNG", type: "monster", deletedAt: "2026-12-15T00:00:00.000Z" }]
  });
  const result = await call({ id: "m020", operation: "clone", newId: "m021", newName: "Clone must not be created" });
  assert.equal(result.status, 409, JSON.stringify(result.data));
  assert.equal(result.data.code, "STUDIO_ASSET_ID_COLLISION");
  const registry = JSON.parse(await readFile(path.join(root, "game/data/studioAssetRegistry.json"), "utf8"));
  assert.deepEqual(registry.assets.map((item) => item.id), ["m020"]);
  assert.equal(registry.deletedAssetIds.length, 1);
});

test("PATCH restore-version refuses a deleted historical file without recreating it", async (t) => {
  const asset = {
    id: "m022", type: "monster", status: "draft",
    path: "/assets/monsters/m022-current.png",
    versions: [{ versionNumber: 1, path: "/assets/monsters/m022-deleted-v1.png" }]
  };
  const { root, call } = await project(t, [asset]);
  const missingHistoricalPath = path.join(root, "public", asset.versions[0].path.slice(1));
  await rm(missingHistoricalPath, { force: true });

  const result = await call({ id: "m022", operation: "restore-version", versionNumber: 1 });
  assert.equal(result.status, 409, JSON.stringify(result.data));
  assert.equal(result.data.code, "STUDIO_VERSION_RESTORE_UNAVAILABLE");
  await assert.rejects(access(missingHistoricalPath), { code: "ENOENT" });
  await access(path.join(root, "public", asset.path.slice(1)));
  const registry = JSON.parse(await readFile(path.join(root, "game/data/studioAssetRegistry.json"), "utf8"));
  assert.equal(registry.assets[0].path, asset.path);
});


test("Atlas POST allocates past a tombstoned identity before validating the uploaded files", async (t) => {
  const { root, post } = await project(t, [], {
    deletedAssetIds: [{ id: "m001", type: "monster", deletedAt: "2026-12-15T00:00:00.000Z" }]
  });
  const form = new FormData();
  form.set("type", "monster");
  form.set("name", "Synthetic Atlas Import");
  form.set("atlasImage", new Blob([], { type: "image/png" }), "atlas.png");

  const result = await post(form);
  assert.equal(result.status, 400, JSON.stringify(result.data));
  assert.match(result.data.error, /Choose both an Atlas image and its JSON metadata/);
  assert.notEqual(result.data.code, "STUDIO_ASSET_ID_TOMBSTONED");
  const registry = JSON.parse(await readFile(path.join(root, "game/data/studioAssetRegistry.json"), "utf8"));
  assert.deepEqual(registry.assets, []);
  assert.equal(registry.deletedAssetIds.some((entry) => entry.id === "m001"), true);
});
