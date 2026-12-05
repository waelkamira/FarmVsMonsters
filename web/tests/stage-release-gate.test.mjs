import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { auditStudioStoredFiles } from "../game/studio/storedFileAudit.mjs";
import { evaluateStageReleaseGate } from "../game/studio/stageReleaseGate.mjs";
import { createStudioAnimationProfile } from "../game/studio/animationProfiles.mjs";
import { createStudioMonsterProfile } from "../game/studio/monsterProfiles.mjs";
import { createStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";

const config = {
  version: 1,
  stages: {
    1: {
      monsters: [{ id: "cave-scout", count: 1, wave: 1, enabled: true }],
      plants: [{ id: "thorn-plant", count: 1, visible: true, enabled: true }],
      background: "/assets/backgrounds/farm-battlefield-clean.svg",
      published: false,
      monstersConfigured: true,
      plantsConfigured: true
    }
  }
};

function assets(overrides = {}) {
  return [
    {
      id: "thorn-plant",
      name: "Thorn Plant",
      type: "plant",
      status: "published",
      path: "/assets/plants/thorn-plant.png",
      rows: 3,
      columns: 3,
      spriteSheet: true,
      combat: createStudioPlantCombatProfile({ behavior: "melee" }),
      animationProfile: createStudioAnimationProfile(null, 9),
      ...overrides.plant
    },
    {
      id: "cave-scout",
      name: "Cave Scout",
      type: "monster",
      status: "published",
      path: "/assets/monsters/cave-scout.png",
      rows: 3,
      columns: 3,
      spriteSheet: true,
      monsterProfile: createStudioMonsterProfile(),
      animationProfile: createStudioAnimationProfile(null, 9),
      ...overrides.monster
    },
    ...(overrides.extra || [])
  ];
}

async function withProjectFiles(registry, callback) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "fvm-stage-release-"));
  const required = [
    "/assets/backgrounds/farm-battlefield-clean.svg",
    ...registry.map((asset) => asset.path)
  ].filter(Boolean);
  try {
    for (const assetPath of required) {
      const filePath = path.join(cwd, "public", decodeURIComponent(assetPath.slice(1)));
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, "test asset");
    }
    const auditAssets = [
      ...registry,
      {
        id: "stage-release-background-1",
        type: "background",
        status: "published",
        path: config.stages["1"].background
      }
    ];
    const statuses = await auditStudioStoredFiles(auditAssets, { driver: "local", cwd });
    await callback(statuses);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

test("release gate accepts a configured stage when every required asset is published and present", async () => {
  const registry = assets();
  await withProjectFiles(registry, (statusByPath) => {
    const result = evaluateStageReleaseGate({ config, stageId: "1", assets: registry, statusByPath });
    assert.equal(result.eligible, true);
    assert.deepEqual(result.errors, []);
    assert.ok(result.fileAudit.present >= 3);
  });
});

test("release gate rejects testing, approved, draft, and pending assets", async () => {
  for (const status of ["testing", "approved", "pending", "draft"]) {
    const registry = assets({ plant: { status } });
    await withProjectFiles(registry, (statusByPath) => {
      const result = evaluateStageReleaseGate({ config, stageId: "1", assets: registry, statusByPath });
      assert.equal(result.eligible, false);
      assert.ok(result.errors.some((error) => error.code === "ASSET_NOT_PUBLISHED"));
    });
  }
  const registry = assets({ plant: { releaseRequest: { number: 44, state: "open" } } });
  await withProjectFiles(registry, (statusByPath) => {
    const result = evaluateStageReleaseGate({ config, stageId: "1", assets: registry, statusByPath });
    assert.equal(result.eligible, false);
    assert.ok(result.errors.some((error) => error.code === "ASSET_NOT_PUBLISHED"));
  });
});

test("release gate rejects missing files, unresolved asset references, and unreviewed motion", async () => {
  const missingFileRegistry = assets();
  await withProjectFiles(missingFileRegistry, (statusByPath) => {
    delete statusByPath["/assets/plants/thorn-plant.png"];
    const result = evaluateStageReleaseGate({ config, stageId: "1", assets: missingFileRegistry, statusByPath });
    assert.equal(result.eligible, false);
    assert.ok(result.errors.some((error) => error.code === "ASSET_INTEGRITY_FAILED"));
  });

  const unresolvedRegistry = assets({
    plant: {
      combat: {
        ...createStudioPlantCombatProfile({ behavior: "melee" }),
        mode: "projectile",
        projectile: { id: "missing-shot", path: "/assets/projectiles/missing-shot.png", managed: true }
      }
    }
  });
  await withProjectFiles(unresolvedRegistry, (statusByPath) => {
    const result = evaluateStageReleaseGate({ config, stageId: "1", assets: unresolvedRegistry, statusByPath });
    assert.equal(result.eligible, false);
    assert.ok(result.errors.some((error) => error.code === "ASSET_REFERENCE_UNRESOLVED"));
  });

  const unreviewedRegistry = assets({ monster: { cutoutRigProfile: { needsReview: ["jump"] } } });
  await withProjectFiles(unreviewedRegistry, (statusByPath) => {
    const result = evaluateStageReleaseGate({ config, stageId: "1", assets: unreviewedRegistry, statusByPath });
    assert.equal(result.eligible, false);
    assert.ok(result.errors.some((error) => error.code === "ASSET_MOTION_UNREVIEWED"));
  });
});

test("release gate rejects empty or unconfigured rosters and does not normalize invalid stage IDs", async () => {
  const registry = assets();
  await withProjectFiles(registry, (statusByPath) => {
    const empty = {
      ...config,
      stages: { 1: { ...config.stages["1"], monsters: [], plants: [] } }
    };
    const result = evaluateStageReleaseGate({ config: empty, stageId: "1", assets: registry, statusByPath });
    assert.equal(result.eligible, false);
    assert.ok(result.errors.some((error) => error.code === "STAGE_PLANTS_EMPTY"));
    assert.ok(result.errors.some((error) => error.code === "STAGE_MONSTERS_EMPTY"));
    assert.throws(() => evaluateStageReleaseGate({ config, stageId: "101", assets: registry, statusByPath }), /not present/);
  });
});
