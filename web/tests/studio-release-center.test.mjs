import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
const read=path=>readFileSync(resolve(process.cwd(),path),"utf8");

test("Release Center compares Studio source with production and dispatches a direct publish workflow",()=>{
 const route=read("app/api/studio/release-center/route.js");
 const page=read("app/studio/release/ReleaseCenterClient.jsx");
 assert.match(route,/compare\/main\.\.\.studio\/assets/);
 assert.match(route,/actions\/workflows\/studio-release\.yml\/dispatches/);
 assert.match(route,/verifyStudioSession/);
 assert.match(route,/resolveReleaseCommit/);
 assert.match(route,/STUDIO_LOCAL_WORKSPACE_REQUIRED/);
 assert.match(route,/commits\/studio\/assets/);
 assert.match(route,/NO_RELEASE_CHANGES/);
 assert.match(route,/inputs\.source_sha=sourceSha/);
 assert.match(route,/async function resolveBranchHead\(token,branch\)/);
 assert.match(route,/git\/ref\/heads\//);
 assert.match(route,/resolveBranchHead\(token,"studio\/assets"\)/);
 assert.match(route,/resolveBranchHead\(token,"main"\)/);
 assert.doesNotMatch(route,/comparison\.head_commit\?\.sha|comparison\.base_commit\?\.sha/);
 assert.match(page,/ماذا سيتغير للاعبين/);
 assert.match(page,/نشر آخر التعديلات للاعبين/);
 assert.match(page,/استعادة هذا الإصدار/);
 assert.match(page,/loadBattleHudDraft/);
 assert.match(page,/clearBattleHudDraft/);
 assert.match(page,/api\/studio\/source-sync/);
 const hudDraftRead=page.indexOf("const draft=await loadBattleHudDraft()");
 const hudDraftSync=page.indexOf('fetch("/api/studio/battle-hud"');
 const sourceSync=page.indexOf('fetch("/api/studio/source-sync"');
 assert.ok(hudDraftRead>=0&&hudDraftSync>hudDraftRead&&sourceSync>hudDraftSync,"HUD draft and its images must sync before source-sync advances studio/assets");
 assert.doesNotMatch(page,/data\.ahead===0\|\|data\.changes\.length===0/);
});

test("production release workflow merges the exact Studio source onto current production and validates before promotion",()=>{
 const workflow=read("../.github/workflows/studio-release.yml");
 const route=read("app/api/studio/release-center/route.js");
 assert.match(workflow,/workflow_dispatch:/);
 assert.match(workflow,/operation:\s*[\s\S]*?required:\s*true[\s\S]*?type:\s*choice[\s\S]*?-\s*publish[\s\S]*?-\s*rollback/);
 assert.match(workflow,/source_sha:\s*[\s\S]*?required:\s*false/);
 assert.match(workflow,/target_sha:\s*[\s\S]*?required:\s*false/);
 assert.doesNotMatch(workflow,/^\s*push:/m);
 assert.match(route,/!\["publish","rollback"\]\.includes\(body\.operation\)/);
 assert.match(route,/inputs\.source_sha=sourceSha/);
 assert.match(route,/STUDIO_LOCAL_WORKSPACE_REQUIRED/);
 assert.match(route,/operation==="rollback"&&!\/\^\[a-f0-9\]\{40\}\$\/i\.test\(inputs\.target_sha\)/);
 assert.match(workflow,/CURRENT_SOURCE/);
 assert.match(workflow,/merge --no-ff --no-edit "\$SOURCE_SHA"/);
 assert.match(workflow,/git merge-base --is-ancestor "\$SOURCE_SHA" "\$CURRENT_MAIN"/);
 assert.match(workflow,/npm test/);
 assert.match(workflow,/npm run lint/);
 assert.match(workflow,/npm run build/);
 assert.ok(workflow.includes('git push origin "$RELEASE_SHA:refs/heads/main"'));
 assert.match(workflow,/git read-tree --reset -u/);
 assert.match(workflow,/gh release create/);
 assert.match(workflow,/::error title=Studio Release Gate::/);
 assert.match(workflow,/main moved during validation; refusing to overwrite newer production/);
 assert.match(workflow,/Promotion of validated commit \$RELEASE_SHA returned an error/);
 assert.match(workflow,/Production was promoted to \$RELEASE_SHA, but GitHub could not create the release record/);
});


test("production release gate validates published campaign stages sequentially with a required farmer",()=>{
 const workflow=read("../.github/workflows/studio-release.yml");
 const validator=read("scripts/validate-stage-publications.mjs");
 assert.match(workflow,/name: Validate published campaign stages/);
 assert.match(workflow,/node scripts\/validate-stage-publications\.mjs/);
 assert.match(workflow,/inputs\.operation == 'publish' && steps\.target\.outputs\.current_main \|\| inputs\.target_sha/);
 assert.match(validator,/evaluateStagePublishPrerequisites/);
 assert.match(validator,/STUDIO_RELEASE_BASE_MAIN_SHA/);
 assert.match(validator,/publishedBeforeRelease/);
 assert.match(validator,/Stage /);
 assert.match(validator,/registry\.assets/);
 assert.match(validator,/stageId < 1 \|\| stageId > 24/);
});
