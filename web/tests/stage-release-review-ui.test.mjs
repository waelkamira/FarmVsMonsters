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

test("stage review release invokes strict asset and file-integrity gates before source synchronization",()=>{
 const api=read("app/api/studio/stage-release/route.js");
 const page=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
 assert.match(api,/studio\/assets/);
 assert.match(api,/studioAssetRegistry\.json/);
 assert.match(api,/evaluateStageReleaseGate/);
 assert.match(api,/auditStudioStoredFiles/);
 assert.match(api,/gate\.eligible/);
 assert.match(api,/STAGE_RELEASE_BLOCKED/);
 assert.match(api,/scripts\/sync-studio-source-assets\.mjs/);
 assert.match(api,/studio-release\.yml\/dispatches/);
 assert.match(api,/source_sha:source\.sha/);
 assert.match(api,/stages:\{\.\.\.draft\.stages,\[stageId\]:\{\.\.\.stage,published:true\}\}/);
 assert.match(api,/atomicWriteFile\(stageConfigPath,JSON\.stringify\(updated,null,2\)/);
 assert.match(api,/تمت مزامنة تعديلات Studio وبدأ التحقق التلقائي/);
 assert.match(api,/missingPlants/);
 assert.match(api,/missingMonsters/);
 assert.doesNotMatch(api,/usable=asset=>asset&&\["testing","published","approved"\]/);
 assert.doesNotMatch(api,/production catalog/);
 assert.doesNotMatch(api,/method:"PUT"/);
 assert.match(page,/نشر المرحلة للاعبين/);
 assert.match(page,/لن تتغير نسخة اللاعبين/);
 assert.match(page,/confirmedTested:tested,confirmedReport:reviewed/);
 assert.doesNotMatch(page,/expectedReleaseSha/);
});

test("stage review resolves newly created local assets from the Studio registry",()=>{
 const api=read("app/api/studio/stage-release/route.js");
 assert.match(api,/game\/data\/studioAssetRegistry\.json/);
 assert.match(api,/registry\.assets/);
 assert.match(api,/studio-background-catalog\.json/);
});

test("stage release review displays server blocker details instead of hiding the asset-level causes",()=>{
 const page=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
 const css=read("app/studio/stages/review/review.css");
 assert.match(page,/setReleaseIssues\(Array\.isArray\(d\.details\)\?d\.details:\[\]\)/);
 assert.match(page,/releaseIssues\.map/);
 assert.match(page,/issue\.code/);
 assert.match(page,/issue\.assetId/);
 assert.match(page,/issue\.targetId/);
 assert.match(page,/issue\.message/);
 assert.match(css,/\.sr-release-issues/);
});
