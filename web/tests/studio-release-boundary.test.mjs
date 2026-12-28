import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const stageRelease=read("app/api/studio/stage-release/route.js");
const stageCampaign=read("app/studio/StageCampaignManager.jsx");
const releaseClient=read("app/studio/release/ReleaseCenterClient.jsx");
const review=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
const releaseCenter=read("app/api/studio/release-center/route.js");
const hud=read("app/api/studio/battle-hud/route.js");
const grid=read("app/api/studio/battle-grid/route.js");
const encounters=read("app/api/studio/stage-encounters/route.js");
const assets=read("app/api/studio/assets/route.js");

test("stage review is read-only for release and directs the user to the single Release Center",()=>{
 assert.match(review,/مركز إصدار جميع تعديلات Studio/);
 assert.match(review,/href="\/studio\/release"/);
 assert.doesNotMatch(review,/publishStage|method:"POST"|نشر المرحلة للاعبين/);
});

test("per-stage publish endpoint only prepares a local draft and never syncs or dispatches",()=>{
 assert.match(stageRelease,/evaluateStagePublishPrerequisites/);
 assert.match(stageRelease,/writeLocalJsonAtomically/);
 assert.match(stageRelease,/published:true/);
 assert.doesNotMatch(stageRelease,/studio-release\.yml\/dispatches/);
 assert.doesNotMatch(stageRelease,/\/api\/studio\/source-sync/);
 assert.doesNotMatch(stageRelease,/\/api\/studio\/release-center/);
});

test("only Release Center starts the player publish workflow",()=>{
 assert.match(releaseCenter,/actions\/workflows\/studio-release\.yml\/dispatches/);
 assert.match(releaseCenter,/isReleaseCenterRequest\(req\)/);
 assert.match(releaseCenter,/RELEASE_CENTER_ONLY/);
 assert.match(releaseCenter,/operation/);
 assert.doesNotMatch(stageRelease,/studio-release\.yml\/dispatches/);
 assert.match(stageCampaign,/router\.push\("\/studio\/release\?stagePublish=1&stage="/);
 assert.match(stageCampaign,/sessionStorage\.setItem\("fvm:stage-publish-request"/);
 assert.doesNotMatch(stageCampaign,/\/api\/studio\/source-sync|\/api\/studio\/release-center|syncHudAndRelease/);
 assert.match(releaseClient,/stagePublish/);
 assert.match(releaseClient,/sessionStorage\.getItem\("fvm:stage-publish-request"/);
 assert.match(releaseClient,/skipConfirm:true/);
 assert.match(releaseClient,/fetch\("\/api\/studio\/source-sync"/);
});

test("stage settings and battle grid remain local until Release Center synchronization",()=>{
 assert.match(encounters,/LOCAL_WORKSPACE_REQUIRED/);
 assert.doesNotMatch(encounters,/writeGithub\(config,body\.sha\)/);
 assert.match(encounters,/writeLocal\(config,body\.sha\)/);
 assert.match(grid,/LOCAL_WORKSPACE_REQUIRED/);
 assert.match(grid,/getStudioStorageDriver\(\) !== "local"/);
 assert.match(grid,/writeLocalJsonAtomically/);
 assert.doesNotMatch(grid,/method:\s*["']PUT["']/);
});

test("Battle HUD local draft sync updates Studio source only and remains unpublished",()=>{
 assert.match(hud,/isReleaseCenterRequest\(req\)/);
 assert.match(hud,/canWriteStudioStorage\(\)/);
 assert.match(hud,/writeGitTree\(current\.headSha,layouts,files\)/);
 assert.match(hud,/published:false/);
 assert.doesNotMatch(hud,/studio-release\.yml\/dispatches/);
});

test("asset publishing requests are queued as draft metadata and production mutations cannot publish directly",()=>{
 const start=assets.indexOf('if(operation==="request-publish")');
 const end=assets.indexOf('if(operation==="delete")',start);
 const request=assets.slice(start,end);
 assert.match(request,/scope:"local-release-center"/);
 assert.match(request,/queued-local/);
 assert.match(request,/saveLocalRegistry/);
 assert.doesNotMatch(request,/githubPut|githubCreateReleasePullRequest|studio-release\.yml/);
 const production=assets.slice(assets.indexOf('const token=process.env.STUDIO_GITHUB_TOKEN,targetBranch='));
 assert.match(production,/Production Studio is read-only/);
 assert.match(assets,/if\(getStudioStorageDriver\(\)==="github"\)return NextResponse\.json\(\{error:.*code:"RELEASE_CENTER_ONLY"/);
});
