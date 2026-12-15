import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile, access, unlink as fsUnlink, mkdir as fsMkdir, rm as fsRm } from "node:fs/promises";
import sharp from "sharp";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server.js";
import { createStudioSession } from "../game/studio/signedSession.mjs";
import { planDeletion, verifyLocalAssetDeletion } from "../game/studio/assetDeletion.mjs";
import { collectProjectDependencies } from "../game/studio/dependencyDiscovery.mjs";
import { enumerateRecordFiles } from "../game/studio/assetRecordFiles.mjs";
import { withFileTransaction, withFileRollback } from "../game/studio/fileTransaction.mjs";
import { atomicWriteFile } from "../game/studio/atomicFile.mjs";
import { createStudioAtlasAnimationDefinition } from "../game/studio/atlasRuntime.mjs";
import { resolveAtlasAudioPreviewCues } from "../game/studio/atlasAudioCues.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";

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


test("deletion rollback restores an already-unlinked file when a later unlink fails, without rewriting the locked file", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-delete-unlink-rollback-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const registry = path.join(root, "registry.json");
  const deletedFirst = path.join(root, "first.png");
  const lockedLater = path.join(root, "locked.png");
  const backupRoot = path.join(root, ".studio-deletion-recovery");
  await writeFile(registry, "registry-before");
  await writeFile(deletedFirst, "first-before");
  await writeFile(lockedLater, "locked-before");

  let lockedUnlinkAttempts = 0;
  let lockedRewriteAttempts = 0;
  const fsOps = {
    readFile,
    mkdir: fsMkdir,
    rm: fsRm,
    unlink: async (target) => {
      if (path.resolve(target) === lockedLater) {
        lockedUnlinkAttempts += 1;
        throw Object.assign(new Error("EPERM: file is locked"), { code: "EPERM" });
      }
      return fsUnlink(target);
    },
    atomicWriteFile: async (target, bytes) => {
      if (path.resolve(target) === lockedLater) lockedRewriteAttempts += 1;
      return atomicWriteFile(target, bytes);
    }
  };

  let failure;
  try {
    await withFileTransaction({
      mutationPaths: [registry, deletedFirst, lockedLater],
      backupRoot,
      transactionId: "mid-delete-unlink-failure",
      fsOps,
      operation: async () => {
        await fsOps.atomicWriteFile(registry, "registry-after");
        await fsOps.unlink(deletedFirst);
        await fsOps.unlink(lockedLater);
      }
    });
  } catch (error) {
    failure = error;
  }

  assert.ok(failure, "the locked-file unlink must fail the transaction");
  assert.equal(failure.code, "EPERM");
  assert.equal(lockedUnlinkAttempts, 1, "the transaction must actually attempt to unlink the locked file");
  assert.equal(lockedRewriteAttempts, 0, "rollback must not rewrite the unchanged locked file");
  assert.equal(failure.rollbackErrors, undefined, "the earlier unlink and registry mutation must roll back cleanly");
  assert.equal(await readFile(registry, "utf8"), "registry-before");
  assert.equal(await readFile(deletedFirst, "utf8"), "first-before", "the file deleted before the failure must be restored");
  assert.equal(await readFile(lockedLater, "utf8"), "locked-before");
  await assert.rejects(access(backupRoot), { code: "ENOENT" });
});

test("add rollback restores changed files and does not rewrite a file whose write failed before mutation", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-add-write-rollback-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const written = path.join(root, "written.png");
  const blocked = path.join(root, "blocked.json");
  await writeFile(written, "written-before");
  await writeFile(blocked, "blocked-before");
  let blockedWriteAttempts = 0;
  const fsOps = {
    readFile,
    unlink: fsUnlink,
    atomicWriteFile: async (target, bytes) => {
      if (path.resolve(target) === blocked) {
        blockedWriteAttempts += 1;
        throw Object.assign(new Error("EPERM: file is locked"), { code: "EPERM" });
      }
      return atomicWriteFile(target, bytes);
    }
  };
  let failure;
  try {
    await withFileRollback([written, blocked], async () => {
      await atomicWriteFile(written, "written-after");
      await fsOps.atomicWriteFile(blocked, "blocked-after");
    }, fsOps);
  } catch (error) {
    failure = error;
  }
  assert.ok(failure);
  assert.equal(blockedWriteAttempts, 1, "the blocked write is attempted once; rollback must detect its unchanged bytes");
  assert.equal(failure.rollbackErrors, undefined);
  assert.equal(await readFile(written, "utf8"), "written-before");
  assert.equal(await readFile(blocked, "utf8"), "blocked-before");
});

test("post-delete verification detects IDs and asset paths embedded inside JSON string values", async (t) => {
  const { root } = await project(t, [], {
    audit: {
      assetCount: 0, totalBytes: 0, groups: {}, largeFiles: [], spritesheets: [], exactDuplicates: [],
      customRecords: [{ description: "stale atlas URL /assets/plants/p901.png", note: "orphan identity p901 remains in metadata" }]
    }
  });
  const result = await verifyLocalAssetDeletion({
    projectRoot: root,
    closureIds: ["p901"],
    filesToDelete: ["/assets/plants/p901.png"]
  });
  assert.equal(result.ok, false, "embedded references must not be mistaken for clean deletion");
  assert.ok(result.issues.some((issue) => String(issue.value).includes("/assets/plants/p901.png")));
  assert.ok(result.issues.some((issue) => String(issue.value).includes("p901")));
});

async function createAtlasUploadForm(type, name, audioStates) {
  const image = await sharp({
    create: { width: 64, height: 32, channels: 4, background: "#35a7ff" }
  }).png().toBuffer();
  const metadata = {
    frames: {
      idle0: { frame: { x: 0, y: 0, w: 16, h: 16 }, sourceSize: { w: 16, h: 16 }, spriteSourceSize: { x: 0, y: 0, w: 16, h: 16 } },
      idle1: { frame: { x: 16, y: 0, w: 16, h: 16 }, sourceSize: { w: 16, h: 16 }, spriteSourceSize: { x: 0, y: 0, w: 16, h: 16 } }
    },
    animations: {
      idle: ["idle0", "idle1"],
      walk: ["idle0", "idle1"],
      attack: ["idle0", "idle1"],
      hurt: ["idle0", "idle1"],
      death: ["idle0", "idle1"]
    },
    meta: { app: "https://www.codeandweb.com/texturepacker", size: { w: 64, h: 32 } }
  };
  const form = new FormData();
  form.set("type", type);
  form.set("name", name);
  form.set("atlasImage", new Blob([image], { type: "image/png" }), "atlas.png");
  form.set("atlasMetadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }), "atlas.json");
  if (audioStates.length) {
    form.set("atlasAudioStates", JSON.stringify(audioStates));
    audioStates.forEach((state, index) => {
      const wav = Buffer.concat([
        Buffer.from("RIFF"), Buffer.from([36, 0, 0, 0]), Buffer.from("WAVE"),
        Buffer.from("fmt "), Buffer.from([16, 0, 0, 0, 1, 0, 1, 0, 0x40, 0x1f, 0, 0, 0x80, 0x3e, 0, 0, 2, 0, 16, 0]),
        Buffer.from("data"), Buffer.from([0, 0, 0, 0])
      ]);
      form.append("atlasAudio", new Blob([wav], { type: "audio/wav" }), state + "-" + index + ".wav");
    });
  }
  return form;
}

for (const type of ["plant", "monster"]) {
  test("real Atlas import → Runtime/catalog audio binding → full deletion is consistent for " + type, async (t) => {
    const prefix = type === "plant" ? "p" : "m";
    const sibling = {
      id: prefix + "900", type, name: "Synthetic sibling", status: "draft",
      path: "/assets/" + (type === "plant" ? "plants" : "monsters") + "/" + prefix + "900.png"
    };
    const { root, call, post } = await project(t, [sibling]);
    const audioStates = type === "monster" ? ["walk", "death"] : ["attack", "hurt"];
    const imported = await post(await createAtlasUploadForm(type, "Synthetic imported " + type, audioStates));
    assert.equal(imported.status, 200, JSON.stringify(imported.data));
    const asset = imported.data.asset;
    const audioAssets = imported.data.audioAssets;
    assert.equal(asset.type, type);
    assert.equal(asset.name, "Synthetic imported " + type);
    assert.notEqual(asset.id, sibling.id);
    assert.equal(asset.atlasFrames.length, 2);
    assert.deepEqual(Object.keys(asset.atlasAnimations).sort(), ["attack", "death", "hurt", "idle", "walk"]);
    const runtimeAnimation = createStudioAtlasAnimationDefinition(asset, "lifecycle-" + asset.id, "idle", "runtime");
    assert.deepEqual(runtimeAnimation.frames.map((frame) => frame.frame), ["idle0", "idle1"]);
    assert.equal(runtimeAnimation.repeat, -1);

    assert.equal(audioAssets.length, 2);
    for (const audio of audioAssets) {
      assert.equal(audio.type, "audio");
      assert.equal(audio.ownerAssetId, asset.id);
      assert.ok(audioStates.includes(audio.ownerAudioState));
      await access(path.join(root, "public", audio.path.slice(1)));
      assert.ok((asset.atlasAudioAssets[audio.ownerAudioState] || []).includes(audio.id));
    }
    const catalogRecord = createStudioCatalogRecord(asset, [asset, ...audioAssets]);
    assert.equal(catalogRecord.atlasAudio.length, 2);
    for (const state of audioStates) {
      const cue = catalogRecord.atlasAudio.find((item) => item.state === state);
      assert.ok(cue, "catalog audio cue missing for " + state);
      assert.ok(audioAssets.some((audio) => audio.id === cue.assetId));
    }
    const previewCues = resolveAtlasAudioPreviewCues({
      asset: catalogRecord,
      animationName: audioStates[0],
      animations: asset.atlasAnimations
    });
    assert.equal(previewCues.length, 1);
    assert.equal(previewCues[0].assetId, audioAssets[0].id);
    assert.equal(previewCues[0].frameIndex, 0);

    if (type === "monster") {
      const walkSteps = asset.monsterProductionProfile.behavior.events.walk.steps;
      const generatedSoundStep = walkSteps.find((step) => step.kind === "sound" && step.sounds?.length);
      assert.ok(generatedSoundStep, "monster walk event must contain the imported sound");
      assert.equal(generatedSoundStep.sounds[0].assetId, audioAssets.find((audio) => audio.ownerAudioState === "walk").id);
    }

    const preview = await call({ id: asset.id, operation: "plan-delete" });
    assert.equal(preview.status, 200, JSON.stringify(preview.data));
    assert.equal(preview.data.canDelete, true, JSON.stringify(preview.data.plan?.blockers));
    for (const audio of audioAssets) assert.ok(preview.data.plan.entityIdsInDeletionClosure.includes(audio.id));
    const deleted = await call({ id: asset.id, operation: "confirm-delete", planToken: preview.data.planToken });
    assert.equal(deleted.status, 200, JSON.stringify(deleted.data));

    const registry = JSON.parse(await readFile(path.join(root, "game/data/studioAssetRegistry.json"), "utf8"));
    assert.deepEqual(registry.assets.map((item) => item.id), [sibling.id]);
    for (const deletedId of [asset.id, ...audioAssets.map((audio) => audio.id)]) {
      assert.ok(registry.deletedAssetIds.some((entry) => entry.id === deletedId), "missing reserved identity " + deletedId);
    }
    const ownedPaths = [
      ...enumerateRecordFiles(asset).filter((entry) => entry.ownedByRecord).map((entry) => entry.path),
      ...audioAssets.map((audio) => audio.path)
    ];
    for (const assetPath of ownedPaths) {
      await assert.rejects(access(path.join(root, "public", assetPath.slice(1))), { code: "ENOENT" });
    }
    await access(path.join(root, "public", sibling.path.slice(1)));
    const verification = await verifyLocalAssetDeletion({
      projectRoot: root,
      closureIds: [asset.id, ...audioAssets.map((audio) => audio.id)],
      filesToDelete: ownedPaths
    });
    assert.equal(verification.ok, true, JSON.stringify(verification.issues));
  });
}
