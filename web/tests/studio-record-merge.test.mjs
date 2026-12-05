import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { executeUniversalImportWorkflow } from "../game/studio/universalImportWorkflow.mjs";
import { mergeRecord } from "../game/studio/recordMerge.mjs";
import { snapshotStudioAsset, restoreStudioAssetRevision } from "../game/studio/assetVersions.mjs";

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function packageManifest({ fit = "contain", description = "Producer v1", name = "Ownership Test Plant" } = {}) {
  return {
    packageFormat: "fvm-universal-package",
    packageVersion: 1,
    schemaVersion: "1.0",
    metadata: { packageId: "ownership-test-plant", name, description },
    assets: [{
      id: "ownership-test-plant",
      type: "plant",
      name,
      previewResourceId: "preview",
      componentIds: ["visual"]
    }],
    components: [{
      id: "visual",
      type: "VisualComponent",
      config: { resourceId: "preview", fit }
    }],
    capabilities: [],
    relationships: [],
    resources: [{
      id: "preview",
      path: "preview.png",
      type: "image",
      required: true,
      format: "png"
    }],
    dependencies: [],
    compatibility: { engine: "phaser", engineVersion: "3.90.0", minimumSchemaVersion: "1.0" },
    preview: { approximate: false }
  };
}

function packageFiles(manifest) {
  return new Map([
    ["manifest.json", new TextEncoder().encode(JSON.stringify(manifest))],
    ["preview.png", png]
  ]);
}

async function importPackage({ manifest, existingAsset = null, writes = null, conflictResolutions = {} }) {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-record-merge-"));
  try {
    const registry = { version: 1, assets: existingAsset ? [existingAsset] : [], deletedAssetIds: [] };
    const result = await executeUniversalImportWorkflow({
      manifest,
      files: packageFiles(manifest),
      existingAsset,
      replaceExisting: Boolean(existingAsset),
      conflictResolutions,
      existingAssets: registry.assets,
      registry,
      projectRoot: root,
      registryPath: path.join(root, "registry.json"),
      writeResource: async () => { if (writes) writes.resources += 1; },
      writeRegistry: async () => { if (writes) writes.registry += 1; }
    });
    return result;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("new package records declare producer and Studio field ownership with a producer baseline", async () => {
  const result = await importPackage({ manifest: packageManifest() });
  assert.equal(result.ok, true);
  assert.equal(result.record.fieldMeta.version, 1);
  assert.equal(result.record.fieldMeta.owners.type, "producer");
  assert.equal(result.record.fieldMeta.owners.name, "shared");
  assert.equal(result.record.fieldMeta.owners.universalPackage, "shared");
  assert.equal(result.record.fieldMeta.owners["universalPackage.manifest.components"], "shared");
  assert.equal(result.record.fieldMeta.owners.combat, "studio");
  assert.equal(result.record.fieldMeta.producerBaseline.name, "Ownership Test Plant");
  assert.deepEqual(result.record.fieldMeta.producerBaseline.universalPackage, result.record.universalPackage);
});

test("reimport preserves Studio-owned fields and nested Studio edits when producer values are unchanged", async () => {
  const first = await importPackage({ manifest: packageManifest() });
  const studioEdited = {
    ...first.record,
    combat: { behavior: "projectile", damage: 73, cooldownMs: 900 },
    fxProfile: { profile: { projectileScale: 1.4 } },
    universalPackage: {
      ...first.record.universalPackage,
      manifest: {
        ...first.record.universalPackage.manifest,
        components: [{
          ...first.record.universalPackage.manifest.components[0],
          config: { ...first.record.universalPackage.manifest.components[0].config, fit: "cover" }
        }]
      }
    }
  };

  const result = await importPackage({ manifest: packageManifest(), existingAsset: studioEdited });
  assert.equal(result.ok, true);
  assert.equal(result.record.universalPackage.manifest.components[0].config.fit, "cover");
  assert.deepEqual(result.record.combat, studioEdited.combat);
  assert.deepEqual(result.record.fxProfile, studioEdited.fxProfile);
  assert.equal(result.record.revision, studioEdited.revision + 1);
  assert.equal(result.record.fieldMeta.producerBaseline.universalPackage.manifest.components[0].config.fit, "contain");
});

test("producer and Studio changes to separate nested manifest fields merge without conflict", async () => {
  const first = await importPackage({ manifest: packageManifest() });
  const studioEdited = {
    ...first.record,
    universalPackage: {
      ...first.record.universalPackage,
      manifest: {
        ...first.record.universalPackage.manifest,
        components: [{
          ...first.record.universalPackage.manifest.components[0],
          config: { ...first.record.universalPackage.manifest.components[0].config, fit: "cover" }
        }]
      }
    }
  };

  const result = await importPackage({
    manifest: packageManifest({ description: "Producer v2" }),
    existingAsset: studioEdited
  });
  assert.equal(result.ok, true);
  assert.equal(result.record.universalPackage.manifest.metadata.description, "Producer v2");
  assert.equal(result.record.universalPackage.manifest.components[0].config.fit, "cover");
});

test("same-field producer and Studio edits return explicit conflict without writing resources or registry", async () => {
  const first = await importPackage({ manifest: packageManifest() });
  const studioEdited = {
    ...first.record,
    combat: { damage: 73 },
    universalPackage: {
      ...first.record.universalPackage,
      manifest: {
        ...first.record.universalPackage.manifest,
        components: [{
          ...first.record.universalPackage.manifest.components[0],
          config: { ...first.record.universalPackage.manifest.components[0].config, fit: "cover" }
        }]
      }
    }
  };
  const writes = { resources: 0, registry: 0 };
  const result = await importPackage({
    manifest: packageManifest({ fit: "native" }),
    existingAsset: studioEdited,
    writes
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, "STUDIO_WRITE_CONFLICT");
  assert.ok(result.conflicts.some((conflict) => conflict.field === "universalPackage.manifest.components" && conflict.reason === "both_changed"));
  assert.deepEqual(writes, { resources: 0, registry: 0 });
});

test("legacy record without field metadata is not overwritten when producer values differ", () => {
  const existing = {
    id: "ownership-test-plant",
    type: "plant",
    name: "Studio Renamed Plant",
    path: "/assets/plants/legacy.png",
    combat: { damage: 91 }
  };
  const incoming = {
    ...existing,
    name: "Producer Renamed Plant",
    path: "/assets/universal/images/ownership-test-plant/preview.png",
    universalPackage: { packageFormat: "fvm-universal-package" }
  };
  const result = mergeRecord(existing, incoming);
  assert.equal(result.ok, false);
  assert.ok(result.conflicts.some((conflict) => conflict.field === "name" && conflict.reason === "baseline_missing"));
});

test("field ownership metadata is retained in revision snapshots and restored versions", async () => {
  const first = await importPackage({ manifest: packageManifest() });
  const asset = {
    ...first.record,
    revision: 2,
    versions: [snapshotStudioAsset(first.record, 1)]
  };
  const snapshot = snapshotStudioAsset(asset, 2);
  assert.deepEqual(snapshot.fieldMeta, first.record.fieldMeta);
  const restored = restoreStudioAssetRevision(asset, 1);
  assert.deepEqual(restored.fieldMeta, first.record.fieldMeta);
});

test("explicit conflict choices can keep Studio values or accept producer values", async () => {
  const first = await importPackage({ manifest: packageManifest() });
  const studioEdited = {
    ...first.record,
    universalPackage: {
      ...first.record.universalPackage,
      manifest: {
        ...first.record.universalPackage.manifest,
        components: [{
          ...first.record.universalPackage.manifest.components[0],
          config: { ...first.record.universalPackage.manifest.components[0].config, fit: "cover" }
        }]
      }
    }
  };
  const manifest = packageManifest({ fit: "native" });
  const conflict = await importPackage({ manifest, existingAsset: studioEdited });
  assert.equal(conflict.code, "STUDIO_WRITE_CONFLICT");

  const keepStudio = await importPackage({
    manifest,
    existingAsset: studioEdited,
    conflictResolutions: { "universalPackage.manifest.components": "studio" }
  });
  assert.equal(keepStudio.ok, true);
  assert.equal(keepStudio.record.universalPackage.manifest.components[0].config.fit, "cover");
  assert.equal(keepStudio.record.fieldMeta.producerBaseline.universalPackage.manifest.components[0].config.fit, "native");

  const useProducer = await importPackage({
    manifest,
    existingAsset: studioEdited,
    conflictResolutions: { "universalPackage.manifest.components": "producer" }
  });
  assert.equal(useProducer.ok, true);
  assert.equal(useProducer.record.universalPackage.manifest.components[0].config.fit, "native");
});

test("stale and malformed conflict choices are rejected", () => {
  const existing = {
    id: "ownership-test-plant",
    type: "plant",
    name: "Studio Name",
    fieldMeta: { version: 1, producerBaseline: { name: "Producer Name" } }
  };
  const incoming = { id: existing.id, type: "plant", name: "New Producer Name" };
  const stale = mergeRecord(existing, incoming, { "unrelated.field": "studio" });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, "STUDIO_CONFLICT_STALE");

  const invalid = mergeRecord(existing, incoming, { name: "overwrite-everything" });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "INVALID_CONFLICT_RESOLUTION");
});

test("legacy records can be resolved explicitly against a missing producer baseline", () => {
  const existing = {
    id: "ownership-test-plant",
    type: "plant",
    name: "Studio Renamed Plant",
    path: "/assets/plants/legacy.png"
  };
  const incoming = {
    ...existing,
    name: "Producer Renamed Plant",
    path: "/assets/universal/images/ownership-test-plant/preview.png"
  };
  const keepStudio = mergeRecord(existing, incoming, { name: "studio", path: "studio" });
  assert.equal(keepStudio.ok, true);
  assert.equal(keepStudio.record.name, "Studio Renamed Plant");
  assert.equal(keepStudio.record.path, "/assets/plants/legacy.png");

  const useProducer = mergeRecord(existing, incoming, { name: "producer", path: "producer" });
  assert.equal(useProducer.ok, true);
  assert.equal(useProducer.record.name, "Producer Renamed Plant");
  assert.equal(useProducer.record.path, "/assets/universal/images/ownership-test-plant/preview.png");
});
