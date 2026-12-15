import test from "node:test";
import assert from "node:assert/strict";
import { planDeletion } from "../game/studio/assetDeletion.mjs";

const plant = (overrides = {}) => ({ id: "plant-one", type: "plant", status: "draft", path: "/assets/plants/one.png", ...overrides });

test("shared asset paths stay in the plan and are never marked for deletion", () => {
  const root = plant();
  const other = plant({ id: "plant-two", path: root.path });
  const plan = planDeletion(root.id, { assets: [root, other] });
  assert.ok(plan.sharedFilesToKeep.some(({ path }) => path === root.path));
  assert.ok(!plan.filesToDelete.includes(root.path));
});

test("owned managed projectile is included by stable ID in the deletion closure", () => {
  const root = plant({ combat: { projectile: { id: "shot-one", managed: true } } });
  const projectile = { id: "shot-one", type: "plantProjectile", path: "/assets/projectiles/one.png" };
  const plan = planDeletion(root.id, { assets: [root, projectile] });
  assert.deepEqual(plan.entityIdsInDeletionClosure, [root.id, projectile.id]);
  assert.ok(plan.filesToDelete.includes(projectile.path));
});

test("shared managed projectile remains independent when its character is deleted", () => {
  const root = plant({ combat: { projectile: { id: "shared-shot", path: "/assets/projectiles/shared.png", managed: true, ownership: "shared" } } });
  const projectile = { id: "shared-shot", type: "plantProjectile", path: "/assets/projectiles/shared.png" };
  const plan = planDeletion(root.id, { assets: [root, projectile] });
  assert.deepEqual(plan.entityIdsInDeletionClosure, [root.id]);
  assert.ok(plan.sharedFilesToKeep.some(({ path }) => path === projectile.path));
  assert.ok(!plan.filesToDelete.includes(projectile.path));
});

test("Atlas movement audio assets owned by a character are included in its deletion closure", () => {
  const root = plant({ atlasAudioAssets: { attack: ["atlas-audio-one"] } });
  const audio = { id: "atlas-audio-one", type: "audio", ownerAssetId: root.id, ownerAudioState: "attack", path: "/assets/audio/attack.ogg" };
  const plan = planDeletion(root.id, { assets: [root, audio] });
  assert.ok(plan.entityIdsInDeletionClosure.includes(audio.id));
  assert.ok(plan.filesToDelete.includes(audio.path));
});

test("ownerAssetId alone includes every owned record, including archived Atlas audio, in deletion closure", () => {
  const root = plant();
  const owned = [
    { id: "old-attack-audio", type: "audio", name: "صوت هجوم قديم مؤرشف", ownerAssetId: root.id, status: "archived", path: "/assets/audio/old-attack.ogg" },
    { id: "old-hurt-audio", type: "audio", ownerAssetId: root.id, status: "draft", path: "/assets/audio/old-hurt.ogg" }
  ];
  const registry = { assets: [root, ...owned] };
  const plan = planDeletion(root.id, {
    assets: registry.assets,
    dataSources: { "game/data/studioAssetRegistry.json": registry }
  });
  assert.ok(owned.every((item) => plan.entityIdsInDeletionClosure.includes(item.id)));
  assert.ok(owned.every((item) => plan.filesToDelete.includes(item.path)));
  assert.equal(plan.blockingDataReferences.length, 0);
  assert.equal(plan.canDelete, true);
});

test("nested owned rig parts are traversed transitively", () => {
  const root = plant({ rigProfile: { bones: [{ id: "body", part: { assetId: "part-body", ownership: "owned" } }] } });
  const body = { id: "part-body", type: "item", path: "/assets/parts/body.png", dependencies: [{ id: "part-leaf", ownership: "owned" }] };
  const leaf = { id: "part-leaf", type: "item", path: "/assets/parts/leaf.png" };
  const plan = planDeletion(root.id, { assets: [root, body, leaf] });
  assert.deepEqual(new Set(plan.entityIdsInDeletionClosure), new Set([root.id, body.id, leaf.id]));
  assert.ok(plan.filesToDelete.includes(leaf.path));
});

test("entity effect and audio relationships are represented as stable-ID dependencies", () => {
  const root = plant({
    dependencyRefs: { "impact-effect": [{ id: "spark", ownership: "owned" }] },
    audio: { id: "hit-sound", ownership: "owned" }
  });
  const effect = { id: "spark", type: "effect", path: "/assets/effects/spark.png" };
  const audio = { id: "hit-sound", type: "audio", path: "/assets/audio/hit.ogg" };
  const plan = planDeletion(root.id, { assets: [root, effect, audio] });
  assert.ok(plan.entityIdsInDeletionClosure.includes(effect.id));
  assert.ok(plan.entityIdsInDeletionClosure.includes(audio.id));
});

test("stage use is reported and removed as part of the managed deletion transaction", () => {
  const root = plant();
  const plan = planDeletion(root.id, { assets: [root], stageConfig: { stages: { stageOne: { plants: [{ id: root.id }] } } } });
  assert.equal(plan.affectedStages[0].stageId, "stageOne");
  assert.equal(plan.canDelete, true);
  assert.equal(plan.blockingDataReferences.length, 0);
});

test("local-draft and production-release contexts apply different release guards", () => {
  const root = plant();
  const local = planDeletion(root.id, { assets: [root], mode: "local-draft" });
  const production = planDeletion(root.id, { assets: [root], mode: "production-release" });
  assert.equal(local.canDelete, true);
  assert.equal(production.canDelete, false);
  assert.notEqual(local.mode, production.mode);
});

test("old revision files are retained for restoration", () => {
  const root = plant({ versions: [{ versionNumber: 1, path: "/assets/plants/one-v1.png" }] });
  const plan = planDeletion(root.id, { assets: [root] });
  assert.ok(plan.sharedFilesToKeep.some(({ path, reason }) => path === "/assets/plants/one-v1.png" && reason === "retained-for-version-restore"));
  assert.ok(!plan.filesToDelete.includes("/assets/plants/one-v1.png"));
});

test("unresolved dependencies and cycles are visible and fail closed", () => {
  const cyclic = plant({ dependencies: [{ id: "branch", ownership: "owned" }] });
  const branch = { id: "branch", type: "item", path: "/assets/items/branch.png", dependencies: [{ id: cyclic.id, ownership: "owned" }] };
  const missing = plant({ id: "missing-ref", dependencies: [{ id: "not-registered", ownership: "owned" }] });
  const cyclePlan = planDeletion(cyclic.id, { assets: [cyclic, branch] });
  const missingPlan = planDeletion(missing.id, { assets: [missing] });
  assert.ok(cyclePlan.cycles.length > 0);
  assert.equal(cyclePlan.canDelete, false);
  assert.equal(missingPlan.unresolvedDependencies.length, 1);
  assert.equal(missingPlan.canDelete, false);
});

test("supplied code references are reported and block an unsafe deletion", () => {
  const root = plant();
  const plan = planDeletion(root.id, { assets: [root], codeReferences: [{ id: root.id, file: "game/rules/plants.mjs", line: 12 }] });
  assert.equal(plan.codeReferences.length, 1);
  assert.equal(plan.canDelete, false);
});

test("static source and catalog references are included in the report", () => {
  const root = plant();
  const plan = planDeletion(root.id, {
    assets: [root],
    sourceFiles: [{ path: "game/rules/plants.mjs", content: `const plant = "${root.id}";` }],
    dataSources: { catalog: { plants: [{ id: root.id }] }, manifest: { assets: [{ url: root.path }] } }
  });
  assert.equal(plan.codeReferences[0].file, "game/rules/plants.mjs");
  assert.ok(plan.dataReferences.some((reference) => reference.source === "catalog"));
  assert.ok(plan.dataReferences.some((reference) => reference.source === "manifest"));
  assert.equal(plan.canDelete, false);
});

test("deletion planning does not mutate supplied entities or stage data", () => {
  const root = plant({ dependencies: [{ id: "spark", ownership: "owned" }] });
  const effect = { id: "spark", type: "effect", path: "/assets/effects/spark.png" };
  const assets = [root, effect];
  const before = structuredClone(assets);
  planDeletion(root.id, { assets });
  assert.deepEqual(assets, before);
});

test("managed manifest, audit, and the entity's own catalog record are cleanable indexes", () => {
  const root = plant();
  const plan = planDeletion(root.id, {
    assets: [root],
    dataSources: {
      "public/assets/studio-plant-catalog.json": { plants: [{ id: root.id, path: root.path }] },
      "public/assets/asset-manifest.json": { assets: [{ url: root.path }] },
      "public/assets/asset-audit.json": { largeFiles: [{ url: root.path }] }
    }
  });
  assert.equal(plan.dataReferences.length, 3);
  assert.equal(plan.blockingDataReferences.length, 0);
  assert.equal(plan.canDelete, true);
});

test("an entity's own registry row and catalog row are cleanable indexes", () => {
  const root = plant({ combat: { projectile: { id: "shot-one", path: "/assets/projectiles/shot.png", managed: false } } });
  const plan = planDeletion(root.id, {
    assets: [root],
    dataSources: {
      "game/data/studioAssetRegistry.json": { assets: [root] },
      "public/assets/studio-plant-catalog.json": { plants: [{ id: root.id, path: root.path }] }
    }
  });
  assert.equal(plan.blockingDataReferences.length, 0);
  assert.equal(plan.canDelete, true);
});

test("a retained entity's registry reference is not hidden as a self-owned index", () => {
  const root = plant();
  const retained = plant({ id: "plant-two", dependencies: [{ id: root.id, ownership: "external" }] });
  const plan = planDeletion(root.id, {
    assets: [root, retained],
    dataSources: {
      "game/data/studioAssetRegistry.json": { assets: [root, retained] }
    }
  });
  assert.ok(plan.blockingDataReferences.some(reference => reference.source === "game/data/studioAssetRegistry.json"));
  assert.equal(plan.canDelete, false);
});

test("manifest and audit keys are cleanable when their record points to a file in the deletion set", () => {
  const root = plant();
  const plan = planDeletion(root.id, {
    assets: [root],
    dataSources: {
      "public/assets/asset-manifest.json": {
        groups: { plants: [{ key: root.id, url: root.path }] },
        assets: [{ key: root.id, url: root.path }]
      },
      "public/assets/asset-audit.json": {
        spritesheets: [{ key: root.id, url: root.path }]
      }
    }
  });
  assert.equal(plan.blockingDataReferences.length, 0);
  assert.equal(plan.canDelete, true);
});

test("a retained catalog record referencing the same file still blocks deletion", () => {
  const root = plant();
  const plan = planDeletion(root.id, {
    assets: [root],
    dataSources: {
      "public/assets/studio-plant-catalog.json": {
        plants: [
          { id: root.id, path: root.path },
          { id: "another-plant", path: root.path }
        ]
      }
    }
  });
  assert.ok(plan.blockingDataReferences.some((reference) => reference.source === "public/assets/studio-plant-catalog.json"));
  assert.equal(plan.canDelete, false);
});

test("stage references to owned dependency assets block deletion of the whole closure", () => {
  const root = plant({ combat: { projectile: { id: "shot-one", managed: true } } });
  const projectile = { id: "shot-one", type: "plantProjectile", path: "/assets/projectiles/one.png" };
  const plan = planDeletion(root.id, {
    assets: [root, projectile],
    stageConfig: { stages: { stageTwo: { plants: [{ id: projectile.id }] } } }
  });
  assert.equal(plan.canDelete, false);
  assert.ok(plan.affectedStages.some((stage) => stage.stageId === "stageTwo"));
  assert.ok(plan.blockingDataReferences.some((reference) => reference.entityId === projectile.id));
});

test("an owned dependency retained by another entity blocks the full deletion closure", () => {
  const root = plant({ combat: { projectile: { id: "shot-one", managed: true } } });
  const projectile = { id: "shot-one", type: "plantProjectile", path: "/assets/projectiles/one.png" };
  const consumer = plant({ id: "plant-two", combat: { projectile: { id: "shot-one", managed: true } } });
  const plan = planDeletion(root.id, { assets: [root, projectile, consumer] });
  assert.equal(plan.canDelete, false);
  assert.ok(plan.blockers.some((message) => message.includes("Retained entities depend")));
});

test("identifier-only manifest references are not treated as cleaned path indexes", () => {
  const root = plant();
  const plan = planDeletion(root.id, {
    assets: [root],
    dataSources: {
      "public/assets/asset-manifest.json": { assets: [{ key: root.id }] }
    }
  });
  assert.equal(plan.canDelete, false);
  assert.ok(plan.blockingDataReferences.some((reference) => reference.source === "public/assets/asset-manifest.json"));
});
