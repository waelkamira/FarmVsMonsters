import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { isReleaseCenterRequest } from "../game/studio/releaseCenterRequest.mjs";

const root = path.resolve(process.cwd());
const studioRoot = path.join(root, "app/studio");
const apiRoot = path.join(root, "app/api/studio");
const read = relative => readFileSync(path.join(root, relative), "utf8");
function filesBelow(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? filesBelow(target) : /\.(?:js|jsx|mjs)$/.test(entry.name) ? [target] : [];
  });
}

test("only Release Center UI can synchronize Studio drafts", () => {
  const releaseClient = path.join(studioRoot, "release/ReleaseCenterClient.jsx");
  const offenders = filesBelow(studioRoot).filter(file => file !== releaseClient).filter(file => {
    const source = readFileSync(file, "utf8");
    return source.includes("/api/studio/source-sync") || source.includes("sync-local-draft");
  });
  assert.deepEqual(offenders, []);
  const release = readFileSync(releaseClient, "utf8");
  assert.match(release, /api\/studio\/source-sync/);
  assert.match(release, /operation:"sync-local-draft"/);
  const start = release.indexOf("const start=useCallback");
  assert.ok(release.indexOf('fetch("/api/studio/battle-hud"', start) < release.indexOf('fetch("/api/studio/source-sync"', start));
  assert.ok(release.indexOf('fetch("/api/studio/battle-hud"', start) < release.indexOf('fetch("/api/studio/release-center"', start));
});

test("stage roster save copy describes local-only persistence until Release Center", () => {
  const page = read("app/studio/StageRosterManager.jsx");
  assert.match(page, /حفظ المسودة محلياً/);
  assert.match(page, /لا يرسلها إلى GitHub/);
  assert.match(page, /تبقى المسودة محلية حتى تضغط/);
  assert.doesNotMatch(page, /«حفظ ومزامنة المسودة» يحفظ التعديلات أولاً/);
  assert.doesNotMatch(page, /storage\s*===\s*["\x27]github["\x27]/);
  assert.doesNotMatch(page, /مزامنتها بنجاح إلى فرع studio\/assets/);
});

test("only Release Center API dispatches the player release workflow", () => {
  const dispatchPath = "/actions/workflows/studio-release.yml/dispatches";
  const routes = filesBelow(apiRoot);
  const dispatchers = routes.filter(file => readFileSync(file, "utf8").includes(dispatchPath));
  assert.deepEqual(dispatchers.map(file => path.relative(apiRoot, file)), ["release-center/route.js"]);
  const stageRelease = read("app/api/studio/stage-release/route.js");
  assert.match(stageRelease, /evaluateStagePublishPrerequisites/);
  assert.match(stageRelease, /writeLocalJsonAtomically/);
  assert.match(stageRelease, /published:true/);
  assert.doesNotMatch(stageRelease, /studio-release\.yml\/dispatches/);
});

test("Release Center synchronizes local workspace and uses the latest source branch head", () => {
  const route = read("app/api/studio/release-center/route.js");
  const page = read("app/studio/release/ReleaseCenterClient.jsx");
  assert.match(page, /localDraftSyncAvailable/);
  assert.match(page, /loadBattleHudDraft/);
  assert.match(page, /clearBattleHudDraft/);
  assert.match(route, /STUDIO_LOCAL_WORKSPACE_REQUIRED/);
  assert.match(route, /inputs\.source_sha=sourceSha/);
  assert.match(route, /NO_RELEASE_CHANGES/);
  assert.doesNotMatch(route, /body\.sourceSha/);
});

test("production Studio APIs cannot write stage or battle-grid drafts directly to GitHub", () => {
  const stage = read("app/api/studio/stage-encounters/route.js");
  const stagePatch = stage.slice(stage.indexOf("export async function PATCH(req)"));
  assert.match(stagePatch, /driver!=="local"/);
  assert.match(stagePatch, /LOCAL_WORKSPACE_REQUIRED/);
  assert.doesNotMatch(stagePatch, /writeGithub|writeStageEncounterGitHub/);

  const grid = read("app/api/studio/battle-grid/route.js");
  const gridPut = grid.slice(grid.indexOf("export async function PUT(req)"));
  assert.match(gridPut, /getStudioStorageDriver\(\) !== "local"/);
  assert.match(gridPut, /LOCAL_WORKSPACE_REQUIRED/);
  assert.doesNotMatch(gridPut, /method: "PUT"/);
});

test("source synchronization APIs reject calls outside the same-origin Release Center page", () => {
  const helper = read("game/studio/releaseCenterRequest.mjs");
  const sourceSync = read("app/api/studio/source-sync/route.js");
  const hud = read("app/api/studio/battle-hud/route.js");
  assert.match(helper, /requestUrl\.origin/);
  assert.match(helper, /refererUrl\.pathname === RELEASE_CENTER_PATH/);
  assert.match(sourceSync, /isReleaseCenterRequest\(req\)/);
  assert.match(sourceSync, /RELEASE_CENTER_ONLY/);
  assert.match(hud, /canWriteStudioStorage\(\)/);
  assert.match(hud, /isReleaseCenterRequest\(req\)/);
  assert.match(hud, /RELEASE_CENTER_ONLY/);
  const hudPost = hud.slice(hud.indexOf("export async function POST(req)"));
  assert.match(hudPost, /LOCAL_WORKSPACE_REQUIRED/);
  assert.match(hudPost, /RELEASE_CENTER_ONLY/);
});

test("all player-release workflow dispatches remain exclusive to Release Center", () => {
  const routes = filesBelow(apiRoot);
  const dispatchPath = "/actions/workflows/studio-release.yml/dispatches";
  const dispatchers = routes.filter(file => readFileSync(file, "utf8").includes(dispatchPath));
  assert.deepEqual(dispatchers.map(file => path.relative(apiRoot, file)), ["release-center/route.js"]);
  const nonReleaseRoutes = routes.filter(file => !file.endsWith(path.join("release-center", "route.js")));
  for (const file of nonReleaseRoutes) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /actions\/workflows\/studio-release\.yml\/dispatches/);
  }
});

test("Release Center request guard accepts only same-origin requests originating on its page", () => {
  const request = (url, origin, referer) => ({
    url,
    headers: new Headers({ ...(origin ? { origin } : {}), ...(referer ? { referer } : {}) })
  });
  assert.equal(isReleaseCenterRequest(request(
    "http://localhost:3000/api/studio/source-sync",
    "http://localhost:3000",
    "http://localhost:3000/studio/release"
  )), true);
  assert.equal(isReleaseCenterRequest(request(
    "http://localhost:3000/api/studio/source-sync",
    "http://localhost:3000",
    "http://localhost:3000/studio"
  )), false);
  assert.equal(isReleaseCenterRequest(request(
    "http://localhost:3000/api/studio/source-sync",
    "https://attacker.example",
    "http://localhost:3000/studio/release"
  )), false);
  assert.equal(isReleaseCenterRequest(request(
    "http://localhost:3000/api/studio/source-sync",
    null,
    "http://localhost:3000/studio/release"
  )), false);
});

test("Studio authoring pages contain no direct source sync or player release action", () => {
  const authoringRoots = [studioRoot, path.join(root, "app/fx-studio")];
  const releaseClient = path.join(studioRoot, "release/ReleaseCenterClient.jsx");
  const offenders = authoringRoots.flatMap(filesBelow).filter(file => file !== releaseClient).filter(file => {
    const source = readFileSync(file, "utf8");
    return /\/api\/studio\/source-sync|sync-local-draft|actions\/workflows\/studio-release\.yml\/dispatches|fetch\(["']https:\/\/api\.github\.com/i.test(source);
  });
  assert.deepEqual(offenders, []);
});

test("every persistent Studio import endpoint is local-workspace-only", () => {
  const localOnlyImports = [
    "app/api/studio/cutout-import/route.js",
    "app/api/studio/plant-package-import/route.js",
    "app/api/studio/universal-package-import/route.js"
  ];
  for (const relative of localOnlyImports) {
    const route = read(relative);
    assert.match(route, /process\.env\.NODE_ENV\s*===\s*["']production["']/);
    assert.match(route, /withLocalStudioStateLock/);
    assert.match(route, /writeLocalRegistryAtomically/);
  }
  const states = read("app/api/studio/character-states/route.js");
  assert.match(states, /canWriteStudioStorage\(\)/);
  assert.match(states, /writeLocalRegistryAtomically/);
  const assets = read("app/api/studio/assets/route.js");
  assert.match(assets, /if\(!canWriteStudioStorage\(\)\)/);
  assert.match(assets, /if\(getStudioStorageDriver\(\)==="github"\)return NextResponse\.json/);
});
