import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createStudioSession } from "../game/studio/signedSession.mjs";
import { createStageReleasePostHandler } from "../app/api/studio/stage-release/route.js";
import { createStudioAnimationProfile } from "../game/studio/animationProfiles.mjs";
import { createStudioMonsterProfile } from "../game/studio/monsterProfiles.mjs";
import { createStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";

const sessionSecret = "issue-492-test-session-secret";
const stageConfig = {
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

function createRegistry(plantStatus = "published") {
  return {
    version: 1,
    assets: [
      {
        id: "thorn-plant",
        name: "Thorn Plant",
        type: "plant",
        status: plantStatus,
        path: "/assets/plants/thorn-plant.png",
        rows: 3,
        columns: 3,
        spriteSheet: true,
        combat: createStudioPlantCombatProfile({ behavior: "melee" }),
        animationProfile: createStudioAnimationProfile(null, 9)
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
        animationProfile: createStudioAnimationProfile(null, 9)
      }
    ]
  };
}

async function withTemporaryStudioProject({ plantStatus, plantOverrides = {}, monsterOverrides = {}, omitPlantFile = false, config = stageConfig }, callback) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "fvm-stage-release-route-"));
  const previousCwd = process.cwd();
  const env = {
    NODE_ENV: process.env.NODE_ENV,
    STUDIO_SESSION_SECRET: process.env.STUDIO_SESSION_SECRET,
    STUDIO_GITHUB_TOKEN: process.env.STUDIO_GITHUB_TOKEN
  };
  try {
    await mkdir(path.join(cwd, "game", "data"), { recursive: true });
    await mkdir(path.join(cwd, "public", "assets", "backgrounds"), { recursive: true });
    await mkdir(path.join(cwd, "public", "assets", "plants"), { recursive: true });
    await mkdir(path.join(cwd, "public", "assets", "monsters"), { recursive: true });
    await writeFile(path.join(cwd, "game", "data", "stageEncounterConfig.json"), JSON.stringify(config));
    const registry = createRegistry(plantStatus);
    Object.assign(registry.assets[0], plantOverrides);
    Object.assign(registry.assets[1], monsterOverrides);
    await writeFile(path.join(cwd, "game", "data", "studioAssetRegistry.json"), JSON.stringify(registry));
    await writeFile(path.join(cwd, "public", "assets", "backgrounds", "farm-battlefield-clean.svg"), "<svg/>");
    if (!omitPlantFile) await writeFile(path.join(cwd, "public", "assets", "plants", "thorn-plant.png"), "image");
    await writeFile(path.join(cwd, "public", "assets", "monsters", "cave-scout.png"), "image");

    process.env.NODE_ENV = "test";
    process.env.STUDIO_SESSION_SECRET = sessionSecret;
    process.env.STUDIO_GITHUB_TOKEN = "test-token";
    process.chdir(cwd);
    await callback(cwd);
  } finally {
    process.chdir(previousCwd);
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(cwd, { recursive: true, force: true });
  }
}

function request(body, authenticated = true) {
  const session = authenticated ? createStudioSession(sessionSecret) : "";
  return {
    cookies: { get: () => ({ value: session }) },
    json: async () => body
  };
}

const confirmedRequest = (overrides = {}) => request({
  stage: 1,
  confirmedTested: true,
  confirmedReport: true,
  ...overrides
});

test("stage-release API requires an authorized Studio session and a valid stage ID", async () => {
  await withTemporaryStudioProject({}, async () => {
    const handler = createStageReleasePostHandler();
    assert.equal((await handler(request({}, false))).status, 401);
    const response = await handler(confirmedRequest({ stage: "1.2" }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "INVALID_STAGE_ID");
  });
});

test("stage-release API rejects testing and approved assets before syncing or publishing", async () => {
  for (const status of ["testing", "approved", "pending"]) {
    await withTemporaryStudioProject({ plantStatus: status }, async () => {
      let syncCalls = 0;
      const handler = createStageReleasePostHandler({
        syncSourceAssets: async () => { syncCalls += 1; return { stdout: "" }; },
        githubRequest: async () => { throw new Error("release must be blocked before GitHub access"); }
      });
      const response = await handler(confirmedRequest());
      const payload = await response.json();
      assert.equal(response.status, 409);
      assert.equal(payload.code, "STAGE_RELEASE_BLOCKED");
      assert.ok(payload.details.some((error) => error.code === "ASSET_NOT_PUBLISHED"));
      assert.equal(syncCalls, 0);
    });
  }
});

test("stage-release API blocks a missing required file using the stored-file audit", async () => {
  await withTemporaryStudioProject({ plantStatus: "published", omitPlantFile: true }, async () => {
    const handler = createStageReleasePostHandler({
      syncSourceAssets: async () => { throw new Error("release must be blocked before sync"); },
      githubRequest: async () => { throw new Error("release must be blocked before GitHub access"); }
    });
    const response = await handler(confirmedRequest());
    const payload = await response.json();
    assert.equal(response.status, 409);
    assert.equal(payload.code, "STAGE_RELEASE_BLOCKED");
    assert.ok(payload.details.some((error) => error.code === "ASSET_INTEGRITY_FAILED"));
  });
});

test("stage-release API blocks unresolved dependencies and unreviewed motion states", async () => {
  const invalidProjectilePlant = {
    combat: createStudioPlantCombatProfile({
      behavior: "projectile",
      projectile: {
        id: "missing-shot",
        path: "/assets/projectiles/missing-shot.png",
        managed: true
      }
    })
  };
  await withTemporaryStudioProject({ plantStatus: "published", plantOverrides: invalidProjectilePlant }, async () => {
    const handler = createStageReleasePostHandler();
    const response = await handler(confirmedRequest());
    const payload = await response.json();
    assert.equal(response.status, 409);
    assert.ok(payload.details.some((error) => error.code === "ASSET_REFERENCE_UNRESOLVED"));
  });

  await withTemporaryStudioProject({
    plantStatus: "published",
    monsterOverrides: { cutoutRigProfile: { needsReview: ["jump"] } }
  }, async () => {
    const handler = createStageReleasePostHandler();
    const response = await handler(confirmedRequest());
    const payload = await response.json();
    assert.equal(response.status, 409);
    assert.ok(payload.details.some((error) => error.code === "ASSET_MOTION_UNREVIEWED"));
  });
});

test("stage-release API rejects malformed stored configuration without repairing it", async () => {
  const malformedConfig = structuredClone(stageConfig);
  malformedConfig.stages["1"].monsters[0].count = 0;
  await withTemporaryStudioProject({ plantStatus: "published", config: malformedConfig }, async (cwd) => {
    const before = await readFile(path.join(cwd, "game", "data", "stageEncounterConfig.json"), "utf8");
    const handler = createStageReleasePostHandler();
    const response = await handler(confirmedRequest());
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "INVALID_STAGE_CONFIG");
    assert.equal(await readFile(path.join(cwd, "game", "data", "stageEncounterConfig.json"), "utf8"), before);
  });
});

test("stage-release API fails closed when the stored-file audit cannot verify required files", async () => {
  await withTemporaryStudioProject({ plantStatus: "published" }, async () => {
    const handler = createStageReleasePostHandler({
      storedFileAudit: async (entries) => Object.fromEntries(entries.map((asset) => [asset.path, "unknown"]).filter(([assetPath]) => assetPath))
    });
    const response = await handler(confirmedRequest());
    const payload = await response.json();
    assert.equal(response.status, 409);
    assert.ok(payload.details.some((error) => error.code === "ASSET_INTEGRITY_FAILED"));
  });
});

test("stage-release API publishes a valid release only after storage and integrity checks", async () => {
  await withTemporaryStudioProject({ plantStatus: "published" }, async (cwd) => {
    const githubCalls = [];
    const handler = createStageReleasePostHandler({
      syncSourceAssets: async () => ({ stdout: "source synchronized" }),
      githubRequest: async (_token, url, options = {}) => {
        githubCalls.push({ url, options });
        return url.includes("/commits/")
          ? { sha: "a".repeat(40) }
          : {};
      }
    });
    const response = await handler(confirmedRequest());
    const payload = await response.json();
    const savedConfig = JSON.parse(await readFile(path.join(cwd, "game", "data", "stageEncounterConfig.json"), "utf8"));
    assert.equal(response.status, 202);
    assert.equal(payload.success, true);
    assert.equal(savedConfig.stages["1"].published, true);
    assert.equal(githubCalls.length, 2);
    assert.match(githubCalls[1].url, /studio-release\.yml\/dispatches/);
  });
});
