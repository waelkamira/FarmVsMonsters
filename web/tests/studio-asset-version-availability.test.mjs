import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { validateStudioAssetRevisionAvailability } from "../game/studio/assetVersionAvailability.server.mjs";

async function withPublicRoot(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-version-availability-"));
  const publicRoot = path.join(root, "public");
  try {
    await mkdir(path.join(publicRoot, "assets", "plants"), { recursive: true });
    await run(publicRoot);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("version restore is allowed when its owned files and asset dependencies still exist", async () => {
  await withPublicRoot(async (publicRoot) => {
    await writeFile(path.join(publicRoot, "assets", "plants", "old.png"), "image");
    await mkdir(path.join(publicRoot, "assets", "effects"), { recursive: true });
    await writeFile(path.join(publicRoot, "assets", "effects", "shared.json"), "{}");
    const asset = {
      id: "p001", type: "plant", path: "/assets/plants/current.png",
      versions: [{
        versionNumber: 1, path: "/assets/plants/old.png",
        dependencies: [{ id: "shared-effect", ownership: "shared" }]
      }]
    };
    const shared = { id: "shared-effect", type: "effect", path: "/assets/effects/shared.json" };
    const result = await validateStudioAssetRevisionAvailability({
      asset, assets: [asset, shared], versionNumber: 1, publicRoot
    });
    assert.equal(result.versionExists, true);
    assert.deepEqual(result.unavailableFiles, []);
    assert.deepEqual(result.unresolvedDependencies, []);
  });
});

test("version restore is blocked when a historical file was deleted", async () => {
  await withPublicRoot(async (publicRoot) => {
    const asset = {
      id: "p001", type: "plant", path: "/assets/plants/current.png",
      versions: [{ versionNumber: 1, path: "/assets/plants/deleted-old.png" }]
    };
    const result = await validateStudioAssetRevisionAvailability({
      asset, assets: [asset], versionNumber: 1, publicRoot
    });
    assert.deepEqual(result.unavailableFiles, ["/assets/plants/deleted-old.png"]);
  });
});

test("version restore is blocked when an older revision references a deleted asset identity", async () => {
  await withPublicRoot(async (publicRoot) => {
    await writeFile(path.join(publicRoot, "assets", "plants", "old.png"), "image");
    const asset = {
      id: "p001", type: "plant", path: "/assets/plants/current.png",
      versions: [{
        versionNumber: 1, path: "/assets/plants/old.png",
        dependencies: [{ id: "deleted-projectile", ownership: "shared" }]
      }]
    };
    const result = await validateStudioAssetRevisionAvailability({
      asset, assets: [asset], versionNumber: 1, publicRoot
    });
    assert.equal(result.unresolvedDependencies.length, 1);
    assert.equal(result.unresolvedDependencies[0].targetId, "deleted-projectile");
  });
});

test("version restore rejects unsafe historical paths instead of resolving outside public assets", async () => {
  await withPublicRoot(async (publicRoot) => {
    const asset = {
      id: "p001", type: "plant", path: "/assets/plants/current.png",
      versions: [{ versionNumber: 1, path: "/assets/../private/deleted.png" }]
    };
    const result = await validateStudioAssetRevisionAvailability({
      asset, assets: [asset], versionNumber: 1, publicRoot
    });
    assert.deepEqual(result.unavailableFiles, ["/assets/../private/deleted.png"]);
  });
});

test("unknown versions remain distinguishable from unavailable historical files", async () => {
  const result = await validateStudioAssetRevisionAvailability({
    asset: { id: "p001", versions: [] }, assets: [], versionNumber: 7
  });
  assert.equal(result.versionExists, false);
});

test("version restore is blocked when a referenced asset exists but its file is missing", async () => {
  await withPublicRoot(async (publicRoot) => {
    await writeFile(path.join(publicRoot, "assets", "plants", "old.png"), "image");
    const asset = {
      id: "p001", type: "plant", path: "/assets/plants/current.png",
      versions: [{
        versionNumber: 1, path: "/assets/plants/old.png",
        dependencies: [{ id: "shared-effect", ownership: "shared" }]
      }]
    };
    const shared = { id: "shared-effect", type: "effect", path: "/assets/effects/missing.json" };
    const result = await validateStudioAssetRevisionAvailability({
      asset, assets: [asset, shared], versionNumber: 1, publicRoot
    });
    assert.deepEqual(result.unavailableFiles, ["/assets/effects/missing.json"]);
  });
});

test("version restore is blocked when a referenced asset is archived", async () => {
  await withPublicRoot(async (publicRoot) => {
    await writeFile(path.join(publicRoot, "assets", "plants", "old.png"), "image");
    const asset = {
      id: "p001", type: "plant", path: "/assets/plants/current.png",
      versions: [{
        versionNumber: 1, path: "/assets/plants/old.png",
        dependencies: [{ id: "archived-effect", ownership: "shared" }]
      }]
    };
    const archived = { id: "archived-effect", type: "effect", status: "archived", path: "/assets/effects/archived.json" };
    const result = await validateStudioAssetRevisionAvailability({
      asset, assets: [asset, archived], versionNumber: 1, publicRoot
    });
    assert.equal(result.unresolvedDependencies[0].reason, "archived");
  });
});
