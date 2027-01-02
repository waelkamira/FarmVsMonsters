import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const route=read("app/api/studio/battle-hud/route.js");
const editor=read("app/studio/battle-hud/BattleHudEditor.jsx");
const gridEditor=read("app/studio/battle-grid/BattleGridEditor.jsx");
const battle=read("game/scenes/BattleScene.js");
const sync=read("scripts/sync-studio-source-assets.mjs");
const game=read("app/game/page.js");

test("battle HUD reads large layout blobs when the Contents API omits inline content",()=>{
 assert.match(route,/if\(!encoded\)[\s\S]*?github\("\/git\/blobs\/"\+meta\.sha\)/);
 assert.match(route,/Buffer\.from\(encoded,"base64"\)\.toString\("utf8"\)/);
 assert.match(route,/replace\(\/\\\\n/);
});


test("public gameplay reads the published HUD snapshot while authenticated Studio previews read studio/assets",()=>{
 assert.match(route,/const releaseBranch=\(\)=>process\.env\.STUDIO_PUBLISH_BRANCH\|\|"main"/);
 assert.match(route,/const previewRequested=url\.searchParams\.get\("preview"\)==="1"/);
 assert.match(route,/if\(previewRequested&&!previewAuthorized\)[\s\S]*?status:401/);
 assert.match(route,/const preview=previewRequested/);
 assert.match(route,/const sourceBranch=preview\?branch\(\):releaseBranch\(\)/);
 assert.match(route,/readAll\(sourceBranch\)/);
 assert.match(route,/exposeLayoutAssets\(layout,preview,state\.headSha\)/);
 assert.match(battle,/studioPreview \? "&preview=1" : ""/);
 assert.match(editor,/battle-hud\?stage="\+n\+"&preview=1/);
 assert.match(gridEditor,/battle-hud\?stage=" \+ stage \+ "&preview=1/);
 assert.match(gridEditor,/const remoteBackground = hudPayload\?\.layout\?\.background/);
 assert.doesNotMatch(gridEditor,/uploadBackground|saveBackgroundDraft|testBackgroundInGame|saveBattleHudDraft/);
 assert.doesNotMatch(gridEditor,/api\/studio\/stage-encounters/);
});

test("battle HUD keeps editor saves local and syncs production drafts only through Release Center",()=>{
 assert.doesNotMatch(route,/readLocalLayouts|writeLocalJsonAtomically|persistLocalAssets/);
 assert.doesNotMatch(route,/export async function PUT\(req\)/);
 assert.match(route,/canWriteStudioStorage\(\)/);
 assert.match(route,/export async function POST\(req\)/);
 assert.match(route,/const current=await readAll\(\)/);
 assert.match(route,/writeGitTree\(current\.headSha,layouts,files\)/);
 assert.match(route,/published:false/);
 assert.match(route,/searchParams\.get\("asset"\)/);
 assert.ok(route.includes("/assets/studio/battle-hud/"));
 assert.match(route,/storedAssetPath\(layout\.background\)/);
});

test("Battle HUD has one canonical GitHub source and Release Center alone writes its saved browser draft",()=>{
 assert.match(route,/const branch=\(\)=>process\.env\.STUDIO_GITHUB_BRANCH\|\|"studio\/assets"/);
 assert.match(route,/const FILE="web\/game\/data\/battleHudLayouts\.json"/);
 assert.match(route,/readRawLayoutsAtRef\(commitSha\)/);
 assert.match(route,/writeGitTree\(current\.headSha,layouts,files\)/);
 assert.doesNotMatch(route,/readLocalLayouts|writeLocalJsonAtomically|persistLocalAssets/);
 assert.doesNotMatch(sync,/localBattleHudPath|localBattleHudAssetsPath|battleHudLayouts\.json/);
 assert.doesNotMatch(sync,/studio\/battle-hud/);
 assert.match(route,/export async function POST\(req\)/);
 assert.match(route,/isReleaseCenterRequest\(req\)/);
});

test("battle HUD editor reports empty and non-JSON API responses without blindly parsing them",()=>{
 assert.match(editor,/async function readJsonResponse/);
 assert.doesNotMatch(editor,/layoutResponse\.json\(\)|stageResponse\.json\(\)|const v=await r\.json\(\)/);
});

test("battle HUD plant cards use the active stage roster and real Studio asset metadata",()=>{
 assert.match(editor,/stagePayload\.stages\?\.\[String\(n\)\]\?\.plants/);
 assert.match(editor,/assetsPayload\.assets/);
 assert.match(editor,/asset\.combat\?\.energyCost/);
 assert.match(editor,/className=\{"bh-live-battle"/);
 assert.match(game,/asset\.path \|\| ""/);
 assert.doesNotMatch(editor,/e\.id==="plant-card-3"\?"☀ 30":"☀ 60"/);
});

test("Phaser applies the stage background and binds text-only HUD elements by plant identity",()=>{
 assert.match(battle,/backgroundAsset\.startsWith\("\/assets\/"\)/);
 assert.match(battle,/canonicalPlantId\(element\.plantId\)/);
 assert.doesNotMatch(battle,/element\.asset\.startsWith\("\/api\/studio\/battle-hud\?asset="/);
 assert.match(battle,/plant-card-/);
});

test("Battle HUD is the sole per-stage background source and local gameplay previews saved drafts before Release Center publication",()=>{
 assert.match(battle,/const studioPreview = new URLSearchParams\(window\.location\.search\)\.get\("studioHudPreview"\) === "1" \|\| process\.env\.NODE_ENV !== "production"/);
 assert.match(battle,/let hasLocalStageDraft = false/);
 assert.match(battle,/changedStages\.includes\(stageKey\) && Boolean\(draft\?\.layouts\?\.\[stageKey\]\)/);
 assert.match(battle,/if \(!overrideLayout && !hasLocalStageDraft\)/);
 assert.match(battle,/hasLocalStageDraft \? draft\.layouts\[String\(scene\.stageNumber\)\] : payload\?\.layout/);
 assert.doesNotMatch(battle,/stageConfig\?\.background/);
 assert.doesNotMatch(battle,/load\.image\("stage-background"/);
 assert.match(battle,/Battle HUD owns the per-stage battlefield background/);
});
test("battle HUD surfaces GitHub validation details for rejected blob uploads without exposing request credentials",()=>{
 assert.match(route,/function githubErrorMessage\(data,status\)/);
 assert.match(route,/data\?\.errors\)\?data\.errors\.slice\(0,5\)/);
 assert.match(route,/item\.resource,item\.field,item\.code,item\.message/);
 assert.match(route,/return "GitHub request failed \(HTTP "\+status/);
 assert.match(route,/const message=githubErrorMessage\(data,response\.status\)/);
 assert.doesNotMatch(route,/JSON\.stringify\(headers\(\)\)|Authorization.*throw new Error/);
});

test("battle HUD retries transient reads and idempotent blob writes with bounded concurrency",()=>{
 assert.match(route,/const retryable=method==="GET"\|\|\(method==="POST"&&path==="\/git\/blobs"\)/);
 assert.match(route,/const maxAttempts=retryable\?3:1/);
 assert.match(route,/maxAttempts-1/);
 assert.match(route,/method==="POST"&&path==="\/git\/blobs"\?180_000/);
 assert.match(route,/AbortSignal\.timeout\(timeoutMs\)/);
 assert.match(route,/empty or invalid JSON response/);
 assert.match(route,/تعذر إكمال طلب GitHub/);
 assert.match(route,/for\(const file of files\)/);
 assert.match(route,/Math\.min\(300_000,Math\.max\(90_000/);
 assert.match(route,/تعذر رفع أصل شاشة المعركة/);
 assert.match(route,/writeGitTree\(expectedHeadSha,layouts,files\)/);
});

test("production Battle HUD reads fall back to the pinned raw GitHub file when the API times out",()=>{
 assert.match(route,/async function readRawLayoutsAtRef\(ref,sourceBranch=branch\(\)\)/);
 assert.match(route,/catch\(apiError\)[\s\S]*?readRawLayoutsAtRef\(commitSha\)/);
 assert.match(route,/raw\.githubusercontent\.com/);
 assert.match(route,/return await readRawLayouts\(ref,sourceBranch\)/);
 assert.match(route,/تعذر قراءة تصميم شاشة المعركة من GitHub عبر API والمصدر البديل/);
});
test("Studio Battle HUD preview loads decorative images directly from the pinned GitHub snapshot",()=>{
 assert.match(route,/function previewAssetPath\(value,preview=false,ref=null\)/);
 assert.match(route,/https:\/\/raw\.githubusercontent\.com\/"\+repo\(\)\+"\/"\+branchPath\+"\/web\/public"\+value/);
 assert.match(route,/exposeLayoutAssets\(layout,preview,state\.headSha\)/);
 assert.match(route,/previewAssetPath\(value\?\.background,preview,state\.headSha\)/);
 assert.match(battle,/trustedGitHubPreview/);
 assert.match(battle,/image\.crossOrigin = "anonymous"/);
 assert.match(battle,/if \(trustedGitHubPreview\)/);
});
test("Battle HUD local save remains available after the document loads without requiring Phaser preview mode",()=>{
 assert.doesNotMatch(editor,/if\(!previewMode\|\|!battleFrameReady\)/);
 assert.match(editor,/disabled=\{busy\|\|!ready\}/);
 assert.match(editor,/حفظ المسودة محلياً على هذا الجهاز/);
 assert.match(editor,/saveBattleHudDraft\(\{version:1,layouts,changedStages,headSha,baseLayouts:savedBaseLayouts\}\)/);
});
test("BattleScene safely ignores empty or non-JSON HUD responses instead of throwing a JSON parse error",()=>{
 assert.match(battle,/const raw = await response\.text\(\)/);
 assert.match(battle,/JSON\.parse\(raw\)/);
 assert.match(battle,/Layout API returned a non-JSON response/);
 assert.doesNotMatch(battle,/const payload = await response\.json\(\)/);
});

test("Battle HUD editor saves preview drafts to IndexedDB without a GitHub request",()=>{
 const store=read("game/studio/battleHudDraftStore.mjs");
 assert.match(store,/indexedDB\.open/);
 assert.match(store,/objectStore\(STORE\)\.put/);
 assert.match(store,/export async function loadBattleHudDraft/);
 assert.match(store,/export async function clearBattleHudDraft/);
 assert.match(editor,/saveBattleHudDraft\(\{version:1,layouts,changedStages,headSha,baseLayouts:savedBaseLayouts\}\)/);
 assert.match(editor,/loadBattleHudDraft\(\)/);
 assert.match(editor,/700/);
 assert.match(editor,/تم حفظ التعديلات تلقائياً محلياً/);
 assert.match(editor,/setHeadSha\(draft\?\.headSha\|\|layoutPayload\?\.headSha\|\|null\)/);
 assert.doesNotMatch(editor,/fetch\("\/api\/studio\/battle-hud",\{method:"PUT"/);
});
test("Battle HUD editor saves locally and Release Center alone synchronizes its IndexedDB draft",()=>{
 const release=read("app/studio/release/ReleaseCenterClient.jsx");
 assert.doesNotMatch(editor,/const sync=async\(\)=>/);
 assert.doesNotMatch(editor,/operation:"sync-local-draft"/);
 assert.doesNotMatch(editor,/clearBattleHudDraft/);
 assert.match(editor,/تم حفظ المسودة محلياً فقط/);
 assert.match(editor,/battleFrameReady/);
 assert.match(release,/loadBattleHudDraft/);
 assert.match(release,/clearBattleHudDraft/);
 assert.match(release,/operation:"sync-local-draft"/);
 assert.match(release,/savedStageKeys\.length\?savedStageKeys:Object\.keys\(draft\?\.layouts\|\|\{\}\)/);
 assert.match(release,/Object\.keys\(draft\?\.layouts\|\|\{\}\)/);
 assert.match(release,/Object\.keys\(layouts\)\.length!==changedStages\.length/);
 assert.match(release,/fetch\("\/api\/studio\/source-sync"/);
 assert.match(release,/fetch\("\/api\/studio\/release-center"/);
 const start=release.indexOf("const start=useCallback");
 assert.ok(release.indexOf('fetch("/api/studio/battle-hud"',start)<release.indexOf('fetch("/api/studio/source-sync"',start));
 assert.ok(release.indexOf('fetch("/api/studio/battle-hud"',start)<release.indexOf('fetch("/api/studio/release-center"',start));
 assert.match(route,/published:false/);
});
test("local Battle HUD drafts can reopen without GitHub and preserve saved plant cards when stage services are offline",()=>{
 assert.match(editor,/if\(!draft\)throw error/);
 assert.match(editor,/const sourceLayout=layoutPayload\?/);
 assert.match(editor,/stageDataAvailable\?\(/);
 assert.match(editor,/shouldRestorePlantGroup=stageDataAvailable\|\|savedPlantIds\.length>0/);
});

test("Studio sync recovers missing legacy draft bases from their captured head commit",()=>{
 assert.match(route,/import \{mergeBattleHudDraftLayouts\} from/);
 assert.match(route,/const missingBaseKeys=Object\.keys\(body\.layouts\)\.filter/);
 assert.match(route,/historicalLayouts=await readLayoutsAtCommit\(body\.headSha\)/);
 assert.match(route,/mergeBattleHudDraftLayouts\(/);
 assert.match(route,/baseLayouts,/);
 assert.match(route,/historicalLayouts,/);
 assert.match(route,/remoteLayouts:current\.layouts/);
 assert.match(route,/نسخة أساس كاملة/);
 assert.match(route,/writeGitTree\(current\.headSha,layouts,files\)/);
 assert.match(route,/compare\/"\+encodeURIComponent\(body\.headSha\)\+"\.\.\."\+encodeURIComponent\(current\.headSha\)/);
 assert.match(route,/\["ahead","identical"\]\.includes\(comparison\.status\)/);
});

test("Studio sync merges migrated and explicitly captured bases and reports exact overlapping fields",()=>{
 assert.match(route,/mergeResult\.conflicts\.length/);
 assert.match(route,/conflicts:conflict\.fields,stage:conflict\.stage/);
 assert.match(route,/body\.layouts\[key\]=value/);
 assert.match(route,/mergedStages/);
 assert.match(editor,/const nextBaseLayouts=draft\?\.baseLayouts&&typeof draft\.baseLayouts==="object"\?\{\.\.\.draft\.baseLayouts\}:draft\?\{\}:\{\.\.\.remoteLayouts\}/);
});

