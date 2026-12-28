import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve,dirname} from "node:path";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const read=path=>readFileSync(resolve(root,path),"utf8");

test("stage review retains the Studio visual system and complete asset details",()=>{
 const css=read("app/studio/stages/review/review.css");
 const page=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
 assert.match(css,/--sr-ink:#f5e8c9/);
 assert.match(css,/--sr-muted:#c4b58f/);
 assert.match(css,/--sr-gold:#e8bd65/);
 assert.match(css,/\.sr-detail-grid/);
 assert.match(css,/\.sr-asset-card/);
 assert.match(page,/<main className="stage-review"/);
 assert.match(page,/meta\.combat/);
 assert.match(page,/meta\.animationProfile/);
 assert.match(page,/meta\.effects/);
});

test("stage review compares the local draft against studio/assets, not production main",()=>{
 const api=read("app/api/studio/stage-release/route.js");
 assert.match(api,/STUDIO_GITHUB_BRANCH\|\|"studio\/assets"/);
 assert.match(api,/publishedConfig\(token,"main"\)/);
 assert.doesNotMatch(api,/STUDIO_PUBLISH_BRANCH/);
 assert.doesNotMatch(api,/branch:RELEASE_BRANCH/);
});

test("stage review remains read-only while campaign publishing uses the centralized Release Center",()=>{
 const api=read("app/api/studio/stage-release/route.js");
 const page=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
 assert.match(api,/evaluateStagePublishPrerequisites/);
 assert.match(api,/writeLocalJsonAtomically/);
 assert.match(api,/published:true/);
 assert.doesNotMatch(api,/studio-release\.yml\/dispatches/);
 assert.match(page,/مركز إصدار جميع تعديلات Studio/);
 assert.match(page,/href="\/studio\/release"/);
 assert.match(page,/المسودة لم تُنشر/);
 assert.doesNotMatch(page,/نشر المرحلة للاعبين|publishStage|confirmedTested/);
});

test("stage review resolves newly created local assets from the Studio registry",()=>{
 const api=read("app/api/studio/stage-release/route.js");
 assert.match(api,/game\/data\/studioAssetRegistry\.json/);
 assert.match(api,/registry\.assets/);
 assert.doesNotMatch(api,/studio-background-catalog\.json|backgroundPath|backgroundRecord/);
});

test("stage review no longer exposes stage-specific publish blockers because it cannot publish",()=>{
 const page=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
 assert.doesNotMatch(page,/releaseIssues|setReleaseIssues|publishStage/);
});
