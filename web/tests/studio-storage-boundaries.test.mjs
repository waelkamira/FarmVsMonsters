import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { atomicWriteFile } from "../game/studio/atomicFile.mjs";
import { withFileRollback } from "../game/studio/fileTransaction.mjs";
import { readFile, readdir, mkdir, writeFile, rename, unlink } from "node:fs/promises";
import { getLocalGitStatus } from "../game/studio/localGitStatus.mjs";
import { getStudioStorageDriver, canWriteStudioStorage } from "../game/studio/storageDriver.mjs";
import { importManifestPlants } from "../game/studio/assetLibraryImport.mjs";
import { getStageAssetReferences } from "../game/studio/stageMonsterReferences.mjs";

const assetsRoute = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const stageRoute = readFileSync(new URL("../app/api/studio/stage-encounters/route.js", import.meta.url), "utf8");
const testingRoute = readFileSync(new URL("../app/api/studio/testing/route.js", import.meta.url), "utf8");
const stageReleaseRoute = readFileSync(new URL("../app/api/studio/stage-release/route.js", import.meta.url), "utf8");
const releaseCenterRoute = readFileSync(new URL("../app/api/studio/release-center/route.js", import.meta.url), "utf8");

test("asset Manifest and Audit generation is explicit, not an automatic dev/build side effect", () => {
  const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(packageJson.scripts.predev, undefined);
  assert.equal(packageJson.scripts.prebuild, undefined);
  assert.equal(packageJson.scripts["assets:manifest"], "node scripts/build-asset-manifest.mjs");
});

test("development always uses local Studio storage even with a stale GitHub setting and token", () => {
  const env = { NODE_ENV: "development", STUDIO_STORAGE_DRIVER: "github", STUDIO_GITHUB_TOKEN: "configured" };
  assert.equal(getStudioStorageDriver(env), "local");
  assert.equal(canWriteStudioStorage(env), true);
});

test("local gameplay may read only the local testing catalogs without a Studio session", () => {
  const start = assetsRoute.indexOf("export async function GET(req)");
  const end = assetsRoute.indexOf("export async function POST(req)", start);
  const get = assetsRoute.slice(start, end);
  assert.match(get, /driver==="local"&&\(catalog==="testing"\|\|catalog==="testing-monsters"\)/);
  assert.match(get, /if\(!authorized\(req\)&&!localGameCatalog\)/);
  assert.match(get, /const localCatalog=req\.nextUrl\.searchParams\.get\("catalog"\)/);
});

test("production GitHub mode is readable but not directly writable", () => {
  const env = { NODE_ENV: "production", STUDIO_STORAGE_DRIVER: "local", STUDIO_GITHUB_TOKEN: "configured" };
  assert.equal(getStudioStorageDriver(env), "github");
  assert.equal(canWriteStudioStorage(env), false);
});

test("opening the asset library GET cannot write, hydrate, or sync files", () => {
  const start = assetsRoute.indexOf("export async function GET(req)");
  const end = assetsRoute.search(/export async function POST\(req(?:,|\))/);
  const get = assetsRoute.slice(start, end);
  assert.doesNotMatch(get, /hydratePlantLibrary|saveLocalRegistry|writeFile\(|githubPut\(|githubDelete/);
  assert.match(get, /const driver=getStudioStorageDriver\(\)/);
});

test("Studio GET reconciles finalized removals from the production tombstone registry", () => {
  const start = assetsRoute.indexOf("export async function GET(req)");
  const end = assetsRoute.search(/export async function POST\(req(?:,|\))/);
  const get = assetsRoute.slice(start, end);
  assert.match(get, /githubGetDocument\(REGISTRY_PATH,token,process\.env\.STUDIO_PUBLISH_BRANCH\|\|"main"\)/);
  assert.match(get, /if\(!productionDocument\)throw new Error\("Production Studio registry is unavailable/);
  assert.match(get, /applyProductionDeletionTombstones\(assets,productionRegistry\.deletedAssetIds\)/);
  assert.doesNotMatch(get, /githubPut\(|githubDeleteIfExists|saveLocalRegistry/);
});

test("manifest import is an explicit authenticated local-only operation", () => {
  const start = assetsRoute.indexOf('if(operation==="import-manifest")');
  const end = assetsRoute.indexOf('if(operation==="set-effects")', start);
  const action = assetsRoute.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(action, /if\s*\(!canWriteStudioStorage\(\)\)/);
  assert.match(action, /asset-manifest\.json/);
  assert.match(action, /importManifestPlants\(/);
  assert.match(action, /importManifestMonsters\(/);
  assert.match(action, /saveLocalRegistry\(result\.registry,registrySha\)/);
  assert.doesNotMatch(action, /fetch\(|githubPut|STUDIO_GITHUB_TOKEN/);
});

test("manifest import adds only absent assets and preserves tombstoned and existing records", () => {
  const original = { id: "existing-plant", type: "plant", status: "testing", hp: 321, updatedAt: "kept" };
  const registry = { version: 1, assets: [original], deletedAssetIds: [{ id: "deleted-plant" }] };
  const manifest = { assets: [
    { url: "/assets/plants/existing-plant.png", group: "plants" },
    { url: "/assets/plants/deleted-plant.png", group: "plants" },
    { url: "/assets/plants/new-plant.png", group: "plants", frameCount: 4 }
  ] };
  const result = importManifestPlants(registry, manifest, { plants: [] }, "2026-11-27T00:00:00.000Z");
  assert.equal(result.imported, 1);
  assert.deepEqual(result.registry.assets[0], original);
  assert.equal(result.registry.assets.some((asset) => asset.id === "deleted-plant"), false);
  assert.equal(result.registry.assets.find((asset) => asset.id === "new-plant").status, "draft");
  const repeated = importManifestPlants(result.registry, manifest, { plants: [] }, "2026-11-28T00:00:00.000Z");
  assert.equal(repeated.imported, 0);
  assert.equal(repeated.registry.assets.length, result.registry.assets.length);
});

test("local uploads and clones reject every deleted identity, including normalized variants", () => {
  const start = assetsRoute.search(/export async function POST\(req(?:,|\))/);
  const end = assetsRoute.indexOf("export async function PATCH(req)", start);
  const post = assetsRoute.slice(start, end);
  assert.match(post, /tombstoneKeys=new Set/);
  assert.match(post, /normalizeStudioIdentity\(id\)/);
  assert.match(post, /code:"STUDIO_ASSET_ID_TOMBSTONED"/);
  assert.match(post, /assertStudioIdentityAvailable\(id,/);
  assert.equal(post.includes("deletedAssetIds:(Array.isArray(old.deletedAssetIds)?old.deletedAssetIds:[]).filter"), false);
  const patchStart = assetsRoute.indexOf("export async function PATCH(req)");
  const cloneStart = assetsRoute.indexOf('if(operation==="clone")', patchStart);
  const cloneEnd = assetsRoute.indexOf('if(operation==="archive")', cloneStart);
  const clone = assetsRoute.slice(cloneStart, cloneEnd);
  assert.match(clone, /assertStudioIdentityAvailable\(newId,/);
  assert.match(clone, /deletedAssetIds:registry\.deletedAssetIds/);
  assert.match(assetsRoute, /const tombstone=\{id:asset\.id,type:asset\.type,path:asset\.path,filename:asset\.filename,deletedAt:asset\.deletedAt\|\|releaseRequest\.requestedAt\|\|new Date\(\)\.toISOString\(\),releaseRequest:\{\.\.\.releaseRequest,operation:"delete"\}\}/);
});

test("manifest import compares tombstones and existing IDs after normalization", () => {
  const registry = { version: 1, assets: [], deletedAssetIds: [{ id: "M-004" }] };
  const manifest = { assets: [
    { url: "/assets/plants/m004.png", group: "plants" },
    { url: "/assets/plants/m005.png", group: "plants" }
  ] };
  const result = importManifestPlants(registry, manifest, { plants: [] }, "2026-11-27T00:00:00.000Z");
  assert.equal(result.imported, 1);
  assert.equal(result.registry.assets[0].id, "m005");
  assert.deepEqual(result.skippedDeleted, ["m004"]);
});

test("explicit import preserves real grouped Manifest Atlas and animation metadata", () => {
  const atlasAsset = {
    url: "/assets/plants/oak.png",
    group: "plants",
    type: "spritesheet",
    width: 3600,
    height: 150,
    bytes: 42000,
    sha256: "abc123",
    rows: 1,
    columns: 24,
    frameCount: 24,
    frameConfig: { frameWidth: 150, frameHeight: 150, margin: 0, spacing: 0 },
    atlasMetadataPath: "/assets/plants/oak.json",
    atlasClips: { idle: { startFrame: 0, endFrame: 7 }, attack: { startFrame: 8, endFrame: 17 }, hurt: { startFrame: 18, endFrame: 23 } },
    animationProfile: { idle: { startFrame: 0, endFrame: 7, fps: 8, loop: true }, attack: { startFrame: 8, endFrame: 17, fps: 12, loop: false } },
    customManifestMetadata: { license: "CC0", source: "fixture" }
  };
  const manifest = { version: 1, groups: { plants: [atlasAsset] }, assetCount: 1, totalBytes: 42000 };
  const result = importManifestPlants({ version: 1, assets: [] }, manifest, { plants: [] }, "2026-11-27T00:00:00.000Z");
  assert.equal(result.imported, 1);
  const imported = result.registry.assets[0];
  for (const key of ["width", "height", "bytes", "sha256", "frameConfig", "atlasMetadataPath", "atlasClips", "animationProfile", "customManifestMetadata"]) {
    assert.deepEqual(imported[key], atlasAsset[key], `${key} was preserved`);
  }
  assert.equal(imported.rows, 1);
  assert.equal(imported.columns, 24);
  assert.equal(imported.frameCount, 24);
  assert.equal(imported.spriteSheet, true);
  assert.equal(imported.status, "draft");
});

test("manifest import includes plants that exist only in the published catalog", () => {
  const result = importManifestPlants(
    { version: 1, assets: [] },
    { assets: [] },
    { plants: [{ id: "catalog-only-plant", name: "Catalog Only", path: "/assets/plants/catalog-only-plant.png" }] },
    "2026-11-27T00:00:00.000Z"
  );
  assert.equal(result.imported, 1);
  assert.equal(result.registry.assets[0].id, "catalog-only-plant");
  assert.equal(result.registry.assets[0].status, "published");
});

test("manifest import resolves hashed published paths and preserves tombstones", () => {
  const digest = "a".repeat(64);
  const publishedPath = "/assets/plants/oak-" + digest + ".png";
  const published = importManifestPlants(
    { version: 1, assets: [] },
    { assets: [{ url: publishedPath, group: "plants" }] },
    { plants: [{ id: "oak", name: "Oak", path: publishedPath, publishedAt: "2026-11-20T00:00:00.000Z" }] },
    "2026-11-27T00:00:00.000Z"
  );
  assert.equal(published.imported, 1);
  assert.equal(published.registry.assets[0].id, "oak");
  assert.equal(published.registry.assets[0].status, "published");

  const tombstoned = importManifestPlants(
    { version: 1, assets: [], deletedAssetIds: [{ id: "oak", path: publishedPath }] },
    { assets: [{ url: publishedPath, group: "plants" }] },
    { plants: [] },
    "2026-11-27T00:00:00.000Z"
  );
  assert.equal(tombstoned.imported, 0);
  assert.equal(tombstoned.registry.assets.length, 0);
  assert.deepEqual(tombstoned.skippedDeleted, ["oak"]);
});

test("local effects and test preparation do not use GitHub operations", () => {
  const effectsStart = assetsRoute.indexOf("async function setAssetEffects");
  const effectsEnd = assetsRoute.indexOf("\n}", effectsStart);
  const effects = assetsRoute.slice(effectsStart, effectsEnd);
  const localBranchStart = assetsRoute.indexOf('if(driver!=="github"){', assetsRoute.indexOf("export async function PATCH(req)"));
  const localBranchEnd = assetsRoute.indexOf('const token=process.env.STUDIO_GITHUB_TOKEN,targetBranch=', localBranchStart);
  const localBranch = assetsRoute.slice(localBranchStart, localBranchEnd);
  assert.match(effects, /await saveLocalRegistry\(registry,registrySha\)/);
  assert.match(localBranch, /operation==="prepare-test"/);
  assert.match(localBranch, /await access\(/);
  assert.doesNotMatch(localBranch, /fetch\(|githubPut|githubGetBytes/);
  assert.match(testingRoute, /const driver = getStudioStorageDriver\(\)/);
});

test("production stage edits are read-only and local saves never write GitHub directly", () => {
  const start = stageRoute.indexOf("export async function PATCH(req)");
  const end = stageRoute.indexOf("\n}", start);
  const patch = stageRoute.slice(start, end);
  assert.match(patch, /if\(driver!=="local"\)/);
  assert.match(patch, /LOCAL_WORKSPACE_REQUIRED/);
  assert.match(patch, /if\(!authorized\(req\)\)/);
  assert.doesNotMatch(patch, /writeGithub|writeStageEncounterGitHub|githubPut/);
});

test("stage reference checks cover both plant and monster rosters", () => {
  const references = getStageAssetReferences({ stages: {
    "1": { plants: [{ id: "oak", enabled: true }], monsters: [{ id: "cave-brute", wave: 2 }] }
  } }, "oak");
  assert.deepEqual(references.map((item) => [item.stageId, item.kind]), [["1", "plant"]]);
  assert.equal(getStageAssetReferences({ stages: { "1": { monsters: [{ id: "cave-brute", wave: 2 }] } } }, "cave-brute")[0].wave, 2);
});

test("production deletion uses a reviewed release branch", () => {
  assert.match(assetsRoute, /githubCreateReleaseBranch/);
  assert.match(assetsRoute, /githubCreateReleasePullRequest/);
  assert.match(assetsRoute, /beginProductionRelease\(token,assetId,"delete",baseBranch,releaseAsset\)/);
  assert.match(assetsRoute, /if\(operation==="delete"&&deletionTombstone\)return NextResponse\.json/);
  assert.doesNotMatch(assetsRoute, /beginProductionRelease\(token,id,"publish"/);
  assert.doesNotMatch(assetsRoute, /operation:"publish-requested"/);
});

test("GitHub failures cannot mark a release successful and retries reuse the matching open PR", () => {
  const begin = assetsRoute.slice(assetsRoute.indexOf("async function beginProductionRelease"), assetsRoute.indexOf("async function writeProductionRegistryRelease"));
  const finish = assetsRoute.slice(assetsRoute.indexOf("async function finishProductionRelease"), assetsRoute.indexOf("async function writeProductionRegistryRelease"));
  assert.match(begin, /githubListReleasePullRequests/);
  assert.match(begin, /matches\.find\(\(item\)=>item\.state==="open"\)/);
  assert.match(assetsRoute, /for\(let page=1;page<=100;page\+\+\)/);
  assert.match(assetsRoute, /&per_page=100&page="\+page/);
  assert.match(assetsRoute, /GitHub release request lookup exceeded its safe pagination limit/);
  const createOffset = finish.indexOf("await githubCreateReleasePullRequest");
  const writeOffset = finish.indexOf("await writeProductionRegistryRelease");
  assert.ok(createOffset >= 0, "release PR creation must exist");
  assert.ok(writeOffset >= 0, "registry release write must exist");
  assert.ok(createOffset < writeOffset, "PR is created before registry state is staged on its head");
  assert.match(assetsRoute, /catch\(error\)\{return NextResponse\.json\(\{error:error\.message\|\|"Studio action failed\."\}/);
});

test("Studio local sync state is derived from read-only Git inspection, not fixed labels", () => {
  assert.match(assetsRoute, /getLocalGitStatus\(\)/);
  assert.match(assetsRoute, /syncStates:gitStatus\.syncStates/);
  assert.doesNotMatch(assetsRoute, /syncStates:\["Local changes","Not committed","Not synced"\]/);
  const page = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
  const gitStatus = readFileSync(new URL("../game/studio/localGitStatus.mjs", import.meta.url), "utf8");
  for (const state of ["Local changes", "Not committed", "Not synced", "Production differs"]) {
    assert.ok(gitStatus.includes(state), `missing Git-derived state ${state}`);
  }
  for (const state of ["Published", "Conflict"]) {
    assert.ok(page.includes(state), `missing UI state ${state}`);
  }
});

test("local Git status reports real uncommitted changes without mutating the repository", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "fvm-studio-git-"));
  const run = (args) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  try {
    run(["init", "-b", "main"]);
    run(["config", "user.email", "studio-test@example.invalid"]);
    run(["config", "user.name", "Studio Test"]);
    writeFileSync(path.join(root, "fixture.txt"), "initial" + String.fromCharCode(10));
    run(["add", "fixture.txt"]);
    run(["commit", "-m", "initial"]);
    const clean = await getLocalGitStatus({ cwd: root, env: { NODE_ENV: "development" } });
    assert.equal(clean.available, true);
    assert.equal(clean.branch, "main");
    assert.equal(clean.dirty, false);
    assert.ok(clean.syncStates.includes("Not synced"));
    writeFileSync(path.join(root, "fixture.txt"), "changed" + String.fromCharCode(10));
    const dirty = await getLocalGitStatus({ cwd: root, env: { NODE_ENV: "development" } });
    assert.equal(dirty.available, true);
    assert.equal(dirty.dirty, true);
    assert.ok(dirty.syncStates.includes("Local changes"));
    assert.ok(dirty.syncStates.includes("Not committed"));
    assert.deepEqual(dirty.changedFiles.map((item) => item.path), ["fixture.txt"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Git status reports the actual studio/assets versus main diff", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "fvm-studio-branches-"));
  const run = (args) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  const output = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  try {
    run(["init", "-b", "main"]);
    run(["config", "user.email", "studio-test@example.invalid"]);
    run(["config", "user.name", "Studio Test"]);
    writeFileSync(path.join(root, "fixture.txt"), "base");
    run(["add", "fixture.txt"]);
    run(["commit", "-m", "base"]);
    const mainSha = output(["rev-parse", "HEAD"]);
    run(["update-ref", "refs/remotes/origin/main", mainSha]);
    writeFileSync(path.join(root, "fixture.txt"), "studio branch content");
    run(["add", "fixture.txt"]);
    run(["commit", "-m", "studio change"]);
    const studioSha = output(["rev-parse", "HEAD"]);
    run(["update-ref", "refs/remotes/origin/studio/assets", studioSha]);
    const status = await getLocalGitStatus({ cwd: root, env: { NODE_ENV: "development" } });
    assert.equal(status.productionDiffers, true);
    assert.equal(status.productionAhead, 0);
    assert.equal(status.productionBehind, 1);
    assert.deepEqual(status.productionChangedFiles.map((item) => item.path), ["fixture.txt"]);
    assert.ok(status.syncStates.includes("Production differs"));
  } finally {
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        rmSync(root, { recursive: true, force: true });
        break;
      } catch (error) {
        if (error.code !== "EBUSY" && error.code !== "EPERM") throw error;
        await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
      }
    }
  }
});

test("production never invokes local Git inspection", async () => {
  const result = await getLocalGitStatus({ cwd: "/path/that/must/not/be/read", env: { NODE_ENV: "production" } });
  assert.equal(result.enabled, false);
  assert.equal(result.available, false);
  assert.deepEqual(result.syncStates, ["Production differs"]);
});

test("production deletion planning includes production-only shared assets", () => {
  assert.match(assetsRoute, /createProductionAssetDeletionPlan\(\{registry:deletionRegistry,assetId:id/);
});

test("Studio asset API no longer exposes the legacy publish-to-main operation", () => {
  assert.doesNotMatch(assetsRoute, /"prepare-test","publish","archive"/);
  assert.doesNotMatch(assetsRoute, /beginProductionRelease\(token,id,"publish"/);
  assert.doesNotMatch(assetsRoute, /sync-studio-source-assets\.mjs/);
  const sourceSync = readFileSync(new URL("../app/api/studio/source-sync/route.js", import.meta.url), "utf8");
  assert.match(sourceSync, /sync-studio-source-assets\.mjs/);
  assert.match(sourceSync, /if\s*\(!canWriteStudioStorage\(\)\)/);
});

test("Studio source sync is local-only, authenticated, and uses Git pull/push", () => {
  const syncRoute = readFileSync(new URL("../app/api/studio/source-sync/route.js", import.meta.url), "utf8");
  const syncScript = readFileSync(new URL("../scripts/sync-studio-source-assets.mjs", import.meta.url), "utf8");
  const page = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
  const gitStatus = readFileSync(new URL("../game/studio/localGitStatus.mjs", import.meta.url), "utf8");
  assert.match(syncRoute, /if\s*\(!canWriteStudioStorage\(\)\)/);
  assert.match(syncRoute, /verifyStudioSession/);
  assert.ok(syncScript.includes('git(["pull", "--ff-only"]'));
  assert.ok(syncScript.includes('git(["push", "origin", "HEAD:refs/heads/" + sourceBranch]'));
  assert.doesNotMatch(page, /syncSourceAssets|api\/studio\/source-sync/);
  assert.match(gitStatus, /Local changes/);
  assert.match(gitStatus, /Not committed/);
  assert.match(gitStatus, /Production differs/);
  assert.doesNotMatch(page, /مزامنة الأصول المختبرة وإعدادات المراحل إلى studio\/assets/);
  const releaseClient = readFileSync(new URL("../app/studio/release/ReleaseCenterClient.jsx", import.meta.url), "utf8");
  assert.match(releaseClient, /fetch\("\/api\/studio\/source-sync"/);
  assert.match(syncScript, /localStageConfigPath/);
  assert.match(syncScript, /localRegistry\.deletedAssetIds/);
  assert.match(syncScript, /branchRegistry\.deletedAssetIds/);
  assert.match(syncScript, /removeManifestAssetReferences/);
  assert.match(syncScript, /synchronizeAssetAudit/);
  assert.match(syncScript, /deletedFilePaths/);
  assert.match(syncScript, /retainedPaths/);
  assert.match(syncScript, /Unsafe deleted asset path/);
  assert.match(syncScript, /web\/game\/data\/stageEncounterConfig\.json/);
  assert.match(syncScript, /stageConfigChanged/);
  assert.match(syncScript, /effectAnchors: asset\?\.effectAnchors/);
  assert.match(syncScript, /projectileImpactAnchor: asset\?\.projectileImpactAnchor/);
  assert.match(syncScript, /createStudioCatalogRecord/);
  assert.doesNotMatch(syncScript, /if\s*\(!roots\.length\)/);
});

test("local test preparation rejects missing required references instead of filtering them out", () => {
  const start = assetsRoute.indexOf('if(operation==="prepare-test")');
  const end = assetsRoute.indexOf('if(operation==="delete")', start);
  const prepare = assetsRoute.slice(start, end);
  assert.match(prepare, /required\.some\(assetPath=>!safeAssetPath\(assetPath\)\)/);
  assert.doesNotMatch(prepare, /\.filter\(safeAssetPath\)/);
});

test("clean battlefield SVG hash, size, and manifest/audit totals are synchronized", () => {
  const manifest = JSON.parse(readFileSync(new URL("../public/assets/asset-manifest.json", import.meta.url), "utf8"));
  const audit = JSON.parse(readFileSync(new URL("../public/assets/asset-audit.json", import.meta.url), "utf8"));
  const source = readFileSync(new URL("../public/assets/backgrounds/farm-battlefield-clean.svg", import.meta.url), "utf8")
    .replaceAll(String.fromCharCode(13) + String.fromCharCode(10), String.fromCharCode(10));
  const svg = Buffer.from(source, "utf8");
  const expectedHash = createHash("sha256").update(svg).digest("hex");
  const entries = [
    ...(manifest.assets || []),
    ...Object.values(manifest.groups || {}).flat()
  ].filter((entry) => entry.url === "/assets/backgrounds/farm-battlefield-clean.svg");
  assert.equal(entries.length, 2);
  for (const entry of entries) {
    assert.equal(entry.bytes, svg.byteLength);
    assert.equal(entry.sha256, expectedHash);
  }
  assert.equal(manifest.totalBytes, audit.totalBytes);
  const backgroundBytes = (manifest.assets || []).filter((entry) => entry.group === "backgrounds").reduce((sum, entry) => sum + entry.bytes, 0);
  assert.equal(audit.groups.backgrounds.totalBytes, backgroundBytes);
});

test("list-based release lookup treats merged_at as a merged pull request", () => {
  assert.match(assetsRoute, /merged:Boolean\(matched\.merged\|\|matched\.merged_at\),mergedAt:matched\.merged_at/);
});

test("publish and delete release branches are operation-scoped and revision-stable", () => {
  assert.match(assetsRoute, /update\(operation\+":"\+fingerprint\)/);
  assert.match(assetsRoute, /createStudioReleaseBranchName\(id,suffix\)/);
  assert.doesNotMatch(assetsRoute, /update\(id\+":"\+operation\+":"\+Date\.now\(\)\)/);
});


test("studio test-asset sync imports stat for validating referenced files", () => {
  const syncScript = readFileSync(new URL("../scripts/sync-studio-test-assets.mjs", import.meta.url), "utf8");
  assert.ok(syncScript.includes("writeFile,stat}"));
  assert.ok(syncScript.includes("await stat(target)"));
});


test("atomic local writes replace stage data only after the complete temp file is written", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "fvm-atomic-write-"));
  const target = path.join(root, "stageEncounterConfig.json");
  const realFs = { mkdir, writeFile, rename, unlink };
  try {
    writeFileSync(target, "previous-valid-config");
    let renameCalled = false;
    await assert.rejects(atomicWriteFile(target, "new-config", {
      ...realFs,
      rename: async () => { renameCalled = true; throw new Error("simulated replace failure"); }
    }), /simulated replace failure/);
    assert.equal(renameCalled, true);
    assert.equal(await readFile(target, "utf8"), "previous-valid-config");
    assert.deepEqual((await readdir(root)).sort(), ["stageEncounterConfig.json"]);

    await atomicWriteFile(target, "complete-new-config", realFs);
    assert.equal(await readFile(target, "utf8"), "complete-new-config");
    assert.deepEqual((await readdir(root)).sort(), ["stageEncounterConfig.json"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("atomic local write cleans its temporary file when writing fails", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "fvm-atomic-write-fail-"));
  const target = path.join(root, "registry.json");
  try {
    writeFileSync(target, "valid-registry");
    await assert.rejects(atomicWriteFile(target, "partial-registry", {
      mkdir,
      writeFile: async () => { throw new Error("simulated write failure"); },
      rename,
      unlink
    }), /simulated write failure/);
    assert.equal(await readFile(target, "utf8"), "valid-registry");
    assert.deepEqual((await readdir(root)).sort(), ["registry.json"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("stage saves use atomic JSON compare-and-swap and local deletion metadata uses atomic file writes", () => {
  assert.match(stageRoute, /writeLocalJsonAtomically\(localConfigPath\(\),value,expectedSha/);
  assert.match(stageRoute, /withLocalStudioStateLock/);
  assert.match(assetsRoute, /withLocalStudioStateLock\(operation\)/);
  assert.match(assetsRoute, /atomicWriteFile\(target,JSON\.stringify\(manifest,null,2\)/);
  assert.match(assetsRoute, /atomicWriteFile\(auditPath,JSON\.stringify\(audit,null,2\)/);
  assert.match(assetsRoute, /atomicWriteFile\(target,JSON\.stringify\(catalog,null,2\)/);
});


test("atomic writer preserves uploaded binary asset bytes", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "fvm-atomic-binary-"));
  const target = path.join(root, "plant.png");
  const bytes = Buffer.from([0, 255, 17, 128, 42, 0]);
  try {
    await atomicWriteFile(target, bytes, { mkdir, writeFile, rename, unlink });
    assert.deepEqual(await readFile(target), bytes);
    assert.deepEqual((await readdir(root)), ["plant.png"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


test("Studio source sync stores private drafts while only Release Center dispatches player publication", () => {
  const syncScript = readFileSync(new URL("../scripts/sync-studio-source-assets.mjs", import.meta.url), "utf8");
  assert.match(syncScript, /localStageConfigPath/);
  assert.match(syncScript, /stageConfigChanged/);
  assert.ok(syncScript.includes("web/game/data/stageEncounterConfig.json"));
  assert.ok(!syncScript.includes("if (!roots.length)"));
  assert.ok(stageReleaseRoute.includes('const SOURCE_BRANCH=process.env.STUDIO_GITHUB_BRANCH||"studio/assets"'));
  assert.match(stageReleaseRoute,/evaluateStagePublishPrerequisites/);
  assert.match(stageReleaseRoute,/writeLocalJsonAtomically/);
  assert.match(stageReleaseRoute,/published:true/);
  assert.doesNotMatch(stageReleaseRoute,/scripts\/sync-studio-source-assets\.mjs|studio-release\.yml\/dispatches/);
  const stageCampaign = readFileSync(new URL("../app/studio/StageCampaignManager.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(stageCampaign,/api\/studio\/source-sync|api\/studio\/release-center|loadBattleHudDraft/);
  assert.match(stageCampaign,/router\.push\("\/studio\/release\?stagePublish=1&stage="/);
  assert.match(releaseCenterRoute,/actions\/workflows\/studio-release\.yml\/dispatches/);
  assert.match(releaseCenterRoute,/operation/);
});


test("Release Center source sync propagates local deletion tombstones and removes only unshared files", () => {
  const syncScript = readFileSync(new URL("../scripts/sync-studio-source-assets.mjs", import.meta.url), "utf8");
  assert.match(syncScript, /localRegistry\.deletedAssetIds/);
  assert.match(syncScript, /branchRegistry\.deletedAssetIds/);
  assert.match(syncScript, /assetOwnedPaths\(asset\)/);
  assert.match(syncScript, /retainedPaths/);
  assert.match(syncScript, /removeManifestAssetReferences/);
  assert.match(syncScript, /synchronizeAssetAudit/);
  assert.match(syncScript, /deletedFilePaths/);
  assert.match(syncScript, /rmSync\(destination, \{ recursive: true, force: true \}\)/);
  assert.match(syncScript, /git\(\["add", "-A", "--"/);
});

test("local multi-file deletion restores every touched file when a later step fails", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "fvm-file-transaction-"));
  const registry = path.join(root, "registry.json");
  const manifest = path.join(root, "manifest.json");
  const catalog = path.join(root, "catalog.json");
  const removedAsset = path.join(root, "plant.png");
  try {
    writeFileSync(registry, "registry-before");
    writeFileSync(manifest, "manifest-before");
    writeFileSync(catalog, "catalog-before");
    writeFileSync(removedAsset, Buffer.from([0, 1, 2, 255]));
    await assert.rejects(withFileRollback([registry, manifest, catalog, removedAsset], async () => {
      await atomicWriteFile(registry, "registry-after");
      await atomicWriteFile(manifest, "manifest-after");
      await unlink(catalog);
      await unlink(removedAsset);
      throw new Error("simulated catalog/registry transaction failure");
    }), /simulated catalog\/registry transaction failure/);
    assert.equal(await readFile(registry, "utf8"), "registry-before");
    assert.equal(await readFile(manifest, "utf8"), "manifest-before");
    assert.equal(await readFile(catalog, "utf8"), "catalog-before");
    assert.deepEqual(await readFile(removedAsset), Buffer.from([0, 1, 2, 255]));
    assert.deepEqual((await readdir(root)).sort(), ["catalog.json", "manifest.json", "plant.png", "registry.json"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("local asset deletion requires a dependency preview and commits metadata and files transactionally", () => {
  assert.ok(assetsRoute.includes('operation==="plan-delete"||operation==="confirm-delete"'));
  assert.ok(assetsRoute.includes("withFileTransaction({"));
  assert.ok(assetsRoute.includes("createDeletionPlanToken"));
  assert.ok(assetsRoute.includes("verifyDeletionPlanToken"));
  assert.ok(assetsRoute.includes('path.join(root,"game/data/studioAssetRegistry.json")'));
  assert.ok(assetsRoute.includes('"public/assets/asset-manifest.json"'));
  assert.ok(assetsRoute.includes('"public/assets/asset-audit.json"'));
  assert.ok(assetsRoute.includes('"public/assets/studio-background-catalog.json"'));
  assert.ok(assetsRoute.includes("STUDIO_DELETE_PLAN_REQUIRED"));
});


test("Studio asset creation and replacement roll back uploaded files while the registry uses compare-and-swap", () => {
  const postStart = assetsRoute.search(/export async function POST\(req(?:,|\))/);
  const patchStart = assetsRoute.indexOf("export async function PATCH(req)");
  const postRoute = assetsRoute.slice(postStart, patchStart);
  assert.ok(postStart >= 0 && patchStart > postStart);
  assert.ok(postRoute.includes("await withFileRollback(transactionPaths,async()=>{"));
  assert.ok(postRoute.includes('path.join(process.cwd(),"public/assets",relative)'));
  assert.ok(postRoute.includes('path.join(process.cwd(),"public/assets",stateRelative)'));
  assert.ok(postRoute.includes("record.combat.projectile.path.replace("));
  const txStart=postRoute.indexOf("const transactionPaths=[");
  const txEnd=postRoute.indexOf("await withFileRollback(transactionPaths",txStart);
  assert.doesNotMatch(postRoute.slice(txStart,txEnd),/studioAssetRegistry[.]json/);
  assert.ok(postRoute.indexOf("await saveLocalRegistry(next,registrySha)") > postRoute.indexOf("await withFileRollback"));
});


test("background asset catalog remains separate from stage configuration and legacy paths do not block lifecycle operations", () => {
  assert.match(assetsRoute, /PUBLISHED_BACKGROUND_CATALOG_PATH/);
  assert.doesNotMatch(assetsRoute, /backgroundStages|stage\?\.background===assetPath/);
  assert.match(assetsRoute, /stageReferenceConflict\(id,await localStageEncounterConfig\(\)\)/);
  assert.match(assetsRoute, /createProductionAssetDeletionPlan\(\{registry:deletionRegistry,assetId:id/);
});


test("every local registry mutation uses a content snapshot and reports stale writes as conflicts", () => {
  assert.match(assetsRoute, /readLocalRegistrySnapshot/);
  assert.match(assetsRoute, /writeLocalRegistryAtomically/);
  assert.doesNotMatch(assetsRoute, /saveLocalRegistry\([^,)]*\)/);
  assert.match(assetsRoute, /STUDIO_WRITE_CONFLICT.*409/);
});

test("battle grid local drafts are included in Studio source sync with per-stage conflict protection", () => {
  const syncScript = readFileSync(new URL("../scripts/sync-studio-source-assets.mjs", import.meta.url), "utf8");
  const gridRoute = readFileSync(new URL("../app/api/studio/battle-grid/route.js", import.meta.url), "utf8");
  const gridEditor = readFileSync(new URL("../app/studio/battle-grid/BattleGridEditor.jsx", import.meta.url), "utf8");
  const merge = readFileSync(new URL("../game/studio/battleGridSync.mjs", import.meta.url), "utf8");
  assert.match(syncScript, /localBattleGridPath/);
  assert.match(syncScript, /mergeBattleGridLayouts/);
  assert.match(syncScript, /web\/game\/data\/battleGridLayouts\.json/);
  assert.match(gridRoute, /writeLocalJsonAtomically/);
  const gridPut = gridRoute.slice(gridRoute.indexOf("export async function PUT(req)"));
  assert.match(gridPut, /getStudioStorageDriver\(\) !== "local"/);
  assert.match(gridPut, /LOCAL_WORKSPACE_REQUIRED/);
  assert.doesNotMatch(gridPut, /method: "PUT"/);
  assert.doesNotMatch(gridEditor, /fetch\("\/api\/studio\/source-sync"/);
  assert.match(gridEditor, /تم حفظ هندسة الشبكة محلياً فقط/);
  assert.match(gridEditor, /لم تُنشر للاعبين/);
  assert.match(merge, /both local Studio and studio\/assets changed this stage/);
});
