import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  assetOwnedPaths,
  assetPathStillUsed,
  removeManifestAssetReferences,
  synchronizeAssetAudit,
  createProductionAssetDeletionPlan,
  verifyLocalAssetDeletion
} from "../game/studio/assetDeletion.mjs";

test("owned paths include current files, atlas metadata, audio, projectiles, and historical versions", () => {
  const asset = {
    path: "/assets/plants/current.png",
    atlasMetadataPath: "/assets/plants/current.json",
    audio: { path: "/assets/audio/current.ogg" },
    combat: { projectile: { path: "/assets/projectiles/current.png" } },
    versions: [{
      path: "/assets/plants/old.png",
      atlasMetadataPath: "/assets/plants/old.json",
      combat: { projectile: { path: "/assets/projectiles/old.png" } }
    }]
  };
  assert.deepEqual(assetOwnedPaths(asset), [
    "/assets/plants/current.png",
    "/assets/plants/current.json",
    "/assets/audio/current.ogg",
    "/assets/projectiles/current.png",
    "/assets/plants/old.png",
    "/assets/plants/old.json",
    "/assets/projectiles/old.png"
  ]);
});

test("a file remains protected while any current or historical asset revision uses it", () => {
  const remaining = [{
    id: "other",
    path: "/assets/plants/other.png",
    versions: [{
      path: "/assets/plants/shared-old.png",
      atlasMetadataPath: "/assets/plants/shared-atlas.json"
    }]
  }];
  assert.equal(assetPathStillUsed(remaining, "/assets/plants/shared-old.png"), true);
  assert.equal(assetPathStillUsed(remaining, "/assets/plants/shared-atlas.json"), true);
  assert.equal(assetPathStillUsed(remaining, "/assets/plants/not-used.png"), false);
});

test("manifest cleanup removes references from both canonical assets and groups and recalculates totals", () => {
  const manifest = {
    assets: [
      { key: "plant-a", url: "/assets/plants/a.png", group: "plants", bytes: 100 },
      { key: "plant-b", url: "/assets/plants/b.png", group: "plants", bytes: 200 },
      { key: "sound", url: "/assets/audio/hit.ogg", group: "audio", bytes: 50 }
    ],
    groups: {
      plants: [
        { key: "plant-a", url: "/assets/plants/a.png", group: "plants", bytes: 100 },
        { key: "plant-b", url: "/assets/plants/b.png", group: "plants", bytes: 200 }
      ],
      audio: [{ key: "sound", url: "/assets/audio/hit.ogg", group: "audio", bytes: 50 }]
    }
  };
  const result = removeManifestAssetReferences(manifest, ["/assets/plants/a.png"]);
  assert.deepEqual(result.assets.map((item) => item.url), ["/assets/plants/b.png", "/assets/audio/hit.ogg"]);
  assert.deepEqual(result.groups.plants.map((item) => item.url), ["/assets/plants/b.png"]);
  assert.equal(result.assetCount, 2);
  assert.equal(result.totalBytes, 250);
  assert.ok(Number.isFinite(Date.parse(result.generatedAt)));
});

test("asset audit is rebuilt from the canonical manifest rather than stale group totals", () => {
  const manifest = {
    generatedAt: "2026-11-25T00:00:00.000Z",
    assets: [
      { url: "/assets/plants/b.png", group: "plants", bytes: 200 },
      { url: "/assets/audio/hit.ogg", group: "audio", bytes: 50 }
    ],
    groups: {
      plants: [{ url: "/assets/plants/b.png" }],
      audio: [{ url: "/assets/audio/hit.ogg" }]
    }
  };
  const audit = synchronizeAssetAudit({
    assetCount: 99,
    totalBytes: 9999,
    groups: { plants: { assetCount: 99, totalBytes: 9999 } },
    largeFiles: [{ url: "/assets/plants/deleted.png" }, { url: "/assets/plants/b.png" }],
    spritesheets: [{ url: "/assets/plants/deleted.png" }],
    exactDuplicates: [{ file: "plants/deleted.png", identicalTo: "plants/b.png" }]
  }, manifest);
  assert.equal(audit.assetCount, 2);
  assert.equal(audit.totalBytes, 250);
  assert.deepEqual(audit.groups, {
    plants: { assetCount: 1, totalBytes: 200 },
    audio: { assetCount: 1, totalBytes: 50 }
  });
  assert.deepEqual(audit.largeFiles.map((item) => item.url), ["/assets/plants/b.png"]);
  assert.equal(audit.spritesheets.length, 0);
  assert.equal(audit.exactDuplicates.length, 0);
});

test("legacy stage background values do not block deletion of an unreferenced background asset",()=>{
 const asset={id:"forest-stage",type:"background",status:"published",path:"/assets/backgrounds/forest-stage.jpg"};
 const plan=createProductionAssetDeletionPlan({registry:{assets:[asset]},assetId:asset.id,stageConfig:{stages:{"2":{background:asset.path}}}});
 assert.equal(plan.asset.id,asset.id);
 assert.equal(plan.canDelete,true);
});


test("manifest cleanup removes stale atlas metadata links without removing the live sprite image", () => {
  const manifest = {
    assets: [{
      key: "atlas-plant",
      url: "/assets/plants/atlas.png",
      atlasMetadataPath: "/assets/plants/atlas.json",
      atlas: { jsonPath: "/assets/plants/atlas-extra.json", frameCount: 24 },
      group: "plants",
      bytes: 1200
    }],
    groups: {
      plants: [{
        key: "atlas-plant",
        url: "/assets/plants/atlas.png",
        atlasMetadataPath: "/assets/plants/atlas.json",
        atlas: { jsonPath: "/assets/plants/atlas-extra.json", frameCount: 24 },
        group: "plants",
        bytes: 1200
      }]
    }
  };

  const result = removeManifestAssetReferences(manifest, [
    "/assets/plants/atlas.json",
    "/assets/plants/atlas-extra.json"
  ]);

  assert.equal(result.assets.length, 1);
  assert.equal(result.assets[0].url, "/assets/plants/atlas.png");
  assert.equal("atlasMetadataPath" in result.assets[0], false);
  assert.equal("jsonPath" in result.assets[0].atlas, false);
  assert.equal(result.groups.plants[0].url, "/assets/plants/atlas.png");
  assert.equal("atlasMetadataPath" in result.groups.plants[0], false);
  assert.equal("jsonPath" in result.groups.plants[0].atlas, false);
  assert.equal(result.assetCount, 1);
  assert.equal(result.totalBytes, 1200);
});

test("universal package resource paths are owned and participate in shared-use checks", () => {
  const asset = {
    id: "universal-one",
    path: "/assets/universal/preview.png",
    universalPackage: { resourcePaths: { preview: "/assets/universal/preview.png", atlas: "/assets/universal/atlas.json" } }
  };
  assert.deepEqual(assetOwnedPaths(asset), ["/assets/universal/preview.png", "/assets/universal/atlas.json"]);
  const consumer = { id: "universal-two", universalPackage: { resourcePaths: { shared: "/assets/universal/atlas.json" } } };
  assert.equal(assetPathStillUsed([consumer], "/assets/universal/atlas.json"), true);
});

test("post-delete verification detects stale records, stage references, manifest paths and files", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-delete-verify-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const writeJson = async (relative, value) => {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, JSON.stringify(value));
  };
  const deletedPath = "/assets/plants/oak.png";
  await writeJson("game/data/studioAssetRegistry.json", { assets: [{ id: "oak", path: deletedPath }], deletedAssetIds: [{ id: "oak" }] });
  await writeJson("game/data/stageEncounterConfig.json", { stages: { one: { plants: [{ id: "oak" }] } } });
  await writeJson("public/assets/studio-plant-catalog.json", { plants: [{ id: "oak", path: deletedPath }] });
  await writeJson("public/assets/studio-monster-catalog.json", { monsters: [] });
  await writeJson("public/assets/studio-background-catalog.json", { backgrounds: [] });
  await writeJson("public/assets/studio-test/plant-catalog.json", { plants: [{ id: "oak", path: deletedPath }] });
  await writeJson("public/assets/asset-manifest.json", { assets: [{ key: "oak", url: deletedPath }] });
  await writeJson("public/assets/asset-audit.json", { largeFiles: [{ url: deletedPath }] });
  const image = path.join(root, "public/assets/plants/oak.png");
  await mkdir(path.dirname(image), { recursive: true });
  await writeFile(image, "still here");

  const result = await verifyLocalAssetDeletion({ projectRoot: root, closureIds: ["oak"], filesToDelete: [deletedPath] });
  assert.equal(result.ok, false);
  const sources = result.issues.map((issue) => issue.source);
  for (const source of ["game/data/studioAssetRegistry.json", "game/data/stageEncounterConfig.json", "public/assets/studio-plant-catalog.json", "public/assets/studio-test/plant-catalog.json", "public/assets/asset-manifest.json", "public/assets/asset-audit.json", "file"]) {
    assert.ok(sources.includes(source), source);
  }
});

test("post-delete verification accepts clean indexes and a deletion tombstone", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-delete-verify-clean-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const writeJson = async (relative, value) => {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, JSON.stringify(value));
  };
  await writeJson("game/data/studioAssetRegistry.json", { assets: [], deletedAssetIds: [{ id: "oak" }] });
  await writeJson("game/data/stageEncounterConfig.json", { stages: { one: { plants: [] } } });
  await writeJson("public/assets/studio-plant-catalog.json", { plants: [] });
  await writeJson("public/assets/studio-monster-catalog.json", { monsters: [] });
  await writeJson("public/assets/studio-background-catalog.json", { backgrounds: [] });
  await writeJson("public/assets/studio-test/plant-catalog.json", { plants: [] });
  await writeJson("public/assets/asset-manifest.json", { assets: [] });
  await writeJson("public/assets/asset-audit.json", { largeFiles: [] });
  const result = await verifyLocalAssetDeletion({ projectRoot: root, closureIds: ["oak"], filesToDelete: ["/assets/plants/oak.png"] });
  assert.deepEqual(result, { ok: true, issues: [] });
});

test("manifest cleanup removes the deleted asset identity while preserving another owner of its shared path", () => {
  const sharedPath = "/assets/plants/shared.png";
  const manifest = {
    assets: [
      { key: "oak", url: sharedPath, group: "plants", bytes: 100 },
      { key: "birch", url: sharedPath, group: "plants", bytes: 100 }
    ],
    groups: { plants: [
      { key: "oak", url: sharedPath, group: "plants", bytes: 100 },
      { key: "birch", url: sharedPath, group: "plants", bytes: 100 }
    ] }
  };
  const result = removeManifestAssetReferences(manifest, [], ["oak"]);
  assert.deepEqual(result.assets.map((item) => item.key), ["birch"]);
  assert.deepEqual(result.groups.plants.map((item) => item.key), ["birch"]);
});


test("post-delete verification does not treat a longer hyphenated identity as a deleted identity", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-delete-verify-prefix-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const writeJson = async (relative, value) => {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, JSON.stringify(value));
  };

  await writeJson("game/data/studioAssetRegistry.json", { assets: [], deletedAssetIds: [{ id: "m004" }] });
  await writeJson("game/data/stageEncounterConfig.json", {
    stages: { one: { plants: [{ id: "m004-9-m004-9-atlas" }], monsters: [] } }
  });
  await writeJson("public/assets/studio-plant-catalog.json", { plants: [] });
  await writeJson("public/assets/studio-monster-catalog.json", { monsters: [] });
  await writeJson("public/assets/studio-background-catalog.json", { backgrounds: [] });
  await writeJson("public/assets/studio-test/plant-catalog.json", { plants: [] });
  await writeJson("public/assets/asset-manifest.json", { assets: [] });
  await writeJson("public/assets/asset-audit.json", {});

  const result = await verifyLocalAssetDeletion({
    projectRoot: root,
    closureIds: ["m004"],
    filesToDelete: []
  });
  assert.deepEqual(result, { ok: true, issues: [] });
});

test("post-delete verification still detects an exact deleted identity in a stage roster", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-delete-verify-exact-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const writeJson = async (relative, value) => {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, JSON.stringify(value));
  };

  await writeJson("game/data/studioAssetRegistry.json", { assets: [], deletedAssetIds: [{ id: "m004" }] });
  await writeJson("game/data/stageEncounterConfig.json", {
    stages: { one: { plants: [{ id: "m004" }], monsters: [] } }
  });
  await writeJson("public/assets/studio-plant-catalog.json", { plants: [] });
  await writeJson("public/assets/studio-monster-catalog.json", { monsters: [] });
  await writeJson("public/assets/studio-background-catalog.json", { backgrounds: [] });
  await writeJson("public/assets/studio-test/plant-catalog.json", { plants: [] });
  await writeJson("public/assets/asset-manifest.json", { assets: [] });
  await writeJson("public/assets/asset-audit.json", {});

  const result = await verifyLocalAssetDeletion({
    projectRoot: root,
    closureIds: ["m004"],
    filesToDelete: []
  });
  assert.equal(result.ok, false);
  assert.ok(result.issues.some(issue =>
    issue.source === "game/data/stageEncounterConfig.json" &&
    issue.value === "m004"
  ));
});
