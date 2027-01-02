import test from "node:test";
import assert from "node:assert/strict";
import { planDeletion, detachDeletedCharacterFromProjectiles } from "../game/studio/assetDeletion.mjs";

const plant = (overrides = {}) => ({ id: "plant-one", type: "plant", status: "draft", path: "/assets/plants/one.png", ...overrides });

test("shared asset paths stay in the plan and are never marked for deletion", () => {
  const root = plant();
  const other = plant({ id: "plant-two", path: root.path });
  const plan = planDeletion(root.id, { assets: [root, other] });
  assert.ok(plan.sharedFilesToKeep.some(({ path }) => path === root.path));
  assert.ok(!plan.filesToDelete.includes(root.path));
});

test("managed projectile remains in the independent library when its only character is deleted", () => {
  const root = plant({ combat: { projectile: { id: "shot-one", path: "/assets/projectiles/one.png", managed: true } } });
  const projectile = { id: "shot-one", type: "plantProjectile", ownerAssetId: root.id, path: "/assets/projectiles/one.png" };
  const plan = planDeletion(root.id, { assets: [root, projectile] });
  assert.deepEqual(plan.entityIdsInDeletionClosure, [root.id]);
  assert.ok(!plan.filesToDelete.includes(projectile.path));
  assert.ok(plan.sharedFilesToKeep.some(({ path }) => path === projectile.path));
  assert.equal(plan.canDelete, true);
});

test("shared managed projectile remains independent when its character is deleted", () => {
  const root = plant({ combat: { projectile: { id: "shared-shot", path: "/assets/projectiles/shared.png", managed: true, ownership: "shared" } } });
  const projectile = { id: "shared-shot", type: "plantProjectile", path: "/assets/projectiles/shared.png" };
  const plan = planDeletion(root.id, { assets: [root, projectile] });
  assert.deepEqual(plan.entityIdsInDeletionClosure, [root.id]);
  assert.ok(plan.sharedFilesToKeep.some(({ path }) => path === projectile.path));
  assert.ok(!plan.filesToDelete.includes(projectile.path));
});



test("one projectile can be linked to multiple characters and is blocked only when deleting the projectile itself", () => {
  const first = plant({ combat: { projectile: { id: "shared-shot", path: "/assets/projectiles/shared.png", managed: true } } });
  const second = plant({ id: "plant-two", combat: { projectile: { id: "shared-shot", path: "/assets/projectiles/shared.png", managed: true } } });
  const monster = { id: "monster-one", type: "monster", combat: { projectile: { id: "shared-shot", path: "/assets/projectiles/shared.png", managed: true } } };
  const projectile = { id: "shared-shot", type: "plantProjectile", path: "/assets/projectiles/shared.png" };
  const assets = [first, second, monster, projectile];

  for (const character of [first, second, monster]) {
    const plan = planDeletion(character.id, { assets });
    assert.deepEqual(plan.entityIdsInDeletionClosure, [character.id]);
    assert.ok(!plan.filesToDelete.includes(projectile.path));
    assert.equal(plan.canDelete, true);
  }

  const projectilePlan = planDeletion(projectile.id, { assets });
  assert.equal(projectilePlan.canDelete, false);
  assert.ok(projectilePlan.dependents.length >= 3);
  assert.ok(projectilePlan.blockers.some((message) => message.includes("Retained entities depend")));
});

test("deleting a character detaches its projectile library record without deleting it", () => {
  const projectile = { id: "shared-shot", type: "plantProjectile", ownerAssetId: "plant-one", path: "/assets/projectiles/shared.png" };
  const detached = detachDeletedCharacterFromProjectiles([projectile], ["plant-one"]);
  assert.deepEqual(detached, [{ id: "shared-shot", type: "plantProjectile", path: "/assets/projectiles/shared.png" }]);
  assert.equal(projectile.ownerAssetId, "plant-one");
});

test("Atlas movement audio assets owned by a character are included in its deletion closure", () => {
  const root = plant({ atlasAudioAssets: { attack: ["atlas-audio-one"] } });
  const audio = { id: "atlas-audio-one", type: "audio", ownerAssetId: root.id, ownerAudioState: "attack", path: "/assets/audio/attack.ogg" };
  const plan = planDeletion(root.id, { assets: [root, audio] });
  assert.ok(plan.entityIdsInDeletionClosure.includes(audio.id));
  assert.ok(plan.filesToDelete.includes(audio.path));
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

test("a retained catalog record keeps a shared file without blocking deletion of its owner", () => {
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
  assert.ok(plan.sharedFilesToKeep.some((file) => file.path === root.path));
  assert.ok(!plan.filesToDelete.includes(root.path));
  assert.equal(plan.canDelete, true);
});

test("stage references to an independent managed projectile do not block owner deletion", () => {
  const root = plant({ combat: { projectile: { id: "shot-one", managed: true } } });
  const projectile = { id: "shot-one", type: "plantProjectile", path: "/assets/projectiles/one.png" };
  const plan = planDeletion(root.id, {
    assets: [root, projectile],
    stageConfig: { stages: { stageTwo: { plants: [{ id: projectile.id }] } } }
  });
  assert.equal(plan.canDelete, true);
  assert.deepEqual(plan.entityIdsInDeletionClosure, [root.id]);
  assert.ok(!plan.affectedStages.some((stage) => stage.stageId === "stageTwo"));
  assert.ok(!plan.filesToDelete.includes(projectile.path));
});

test("an owned projectile shared with a retained entity is preserved while its owner can be deleted", () => {
  const root = plant({ combat: { projectile: { id: "shot-one", path: "/assets/projectiles/one.png", managed: true } } });
  const projectile = { id: "shot-one", type: "plantProjectile", ownerAssetId: root.id, path: "/assets/projectiles/one.png" };
  const consumer = plant({ id: "plant-two", combat: { projectile: { id: "shot-one", path: projectile.path, managed: true } } });
  const plan = planDeletion(root.id, {
    assets: [root, projectile, consumer],
    dataSources: {
      "game/data/studioAssetRegistry.json": {
        assets: [root, projectile, consumer]
      }
    }
  });
  assert.deepEqual(plan.entityIdsInDeletionClosure, [root.id]);
  assert.equal(plan.canDelete, true, JSON.stringify({ blockers: plan.blockers, unresolved: plan.unresolvedDependencies, dependents: plan.dependents, blockingDataReferences: plan.blockingDataReferences, closure: plan.entityIdsInDeletionClosure, dependencies: plan.dependencies }, null, 2));
  assert.ok(!plan.filesToDelete.includes(projectile.path));
  assert.equal(plan.blockingDataReferences.length, 0);
  assert.equal(plan.blockers.some((message) => message.includes("Retained entities depend")), false);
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

test("AST discovery results prevent comment-only character IDs from blocking deletion", () => {
  const root = plant({ id: "m004" });
  const plan = planDeletion(root.id, {
    assets: [root],
    // The full-project discovery pass parses JavaScript and returns an empty
    // authoritative reference list. This comment-only mention is not a use.
    codeReferences: [],
    sourceFiles: [{
      path: "game/studio/studioAssetIdentity.mjs",
      content: [
        'const CHARACTER_PREFIXES = Object.freeze({ plant: "p", monster: "m", farmer: "f" });',
        '/**',
        ' * Separators and case are ignored so M004, m-004, m 004 and m004.png',
        ' * cannot become separate identities.',
        ' */'
      ].join("\n")
    }]
  });
  assert.equal(plan.codeReferences.length, 0);
  assert.equal(plan.canDelete, true);
});

test("local deletion can include historical revision files when explicitly requested", () => {
  const root = plant({ versions: [{ versionNumber: 1, path: "/assets/plants/one-v1.png" }] });
  const plan = planDeletion(root.id, { assets: [root], keepHistoricalVersions: false });
  assert.ok(plan.filesToDelete.includes("/assets/plants/one-v1.png"));
  assert.ok(!plan.sharedFilesToKeep.some(({ path }) => path === "/assets/plants/one-v1.png"));
});

test("production deletion includes unpublished owned children in the deletion closure", () => {
  const root = plant({ status: "published" });
  const child = { id: "owned-audio", type: "audio", status: "draft", ownerAssetId: root.id, path: "/assets/audio/owned.ogg" };
  const plan = planDeletion(root.id, { assets: [root, child], mode: "production-release" });
  assert.ok(plan.entityIdsInDeletionClosure.includes(child.id));
  assert.ok(plan.filesToDelete.includes(child.path));
});

test("production deletion retains files referenced by draft and archived assets", () => {
  const root = plant({ status: "published" });
  const draftConsumer = plant({ id: "draft-consumer", status: "draft", path: root.path });
  const archivedConsumer = plant({ id: "archived-consumer", status: "archived", path: root.path });
  for (const consumer of [draftConsumer, archivedConsumer]) {
    const plan = planDeletion(root.id, { assets: [root, consumer], mode: "production-release" });
    assert.ok(plan.sharedFilesToKeep.some(({ path }) => path === root.path));
    assert.ok(!plan.filesToDelete.includes(root.path));
  }
});

test("unknown dependency ownership blocks deletion even when its target exists", () => {
  const root = plant({ dependencies: [{ id: "uncertain-child" }] });
  const child = { id: "uncertain-child", type: "item", path: "/assets/items/uncertain.png" };
  const plan = planDeletion(root.id, { assets: [root, child] });
  assert.equal(plan.canDelete, false);
  assert.ok(plan.blockers.some((message) => /ownership|ملكية|مالك/i.test(message)));
});


test("data reference blockers identify the exact source field and retaining entity", () => {
  const root = plant({ id: "volcanic-mushroom" });
  const retained = plant({
    id: "retained-plant",
    name: "Retained Plant",
    dependencies: [{ id: root.id, ownership: "shared" }]
  });
  const plan = planDeletion(root.id, {
    assets: [root, retained],
    dataSources: {
      "game/data/stageEncounterConfig.json": {
        stages: {
          "stage-1": {
            plants: [{ id: root.id, projectileId: "proj-magma-nut" }]
          }
        }
      }
    }
  });
  const reference = plan.dataReferences.find((item) => item.value === root.id);
  assert.ok(reference);
  assert.equal(reference.source, "game/data/stageEncounterConfig.json");
  assert.match(reference.path, /stage-1/);
  assert.equal(reference.field, "id");
  assert.ok(plan.dependents.some((item) => item.assetId === retained.id));
});
