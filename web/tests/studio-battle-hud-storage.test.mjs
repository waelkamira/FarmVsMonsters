import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const route=read("app/api/studio/battle-hud/route.js");
const editor=read("app/studio/battle-hud/BattleHudEditor.jsx");
const battle=read("game/scenes/BattleScene.js");

test("battle HUD reads large layout blobs when the Contents API omits inline content",()=>{
 assert.match(route,/if\(!encoded\)[\s\S]*?github\("\/git\/blobs\/"\+meta\.sha\)/);
 assert.match(route,/Buffer\.from\(encoded,"base64"\)\.toString\("utf8"\)/);
 assert.match(route,/replace\(\/\\\\n/);
});

test("battle HUD saves uploaded images as separate Git blobs and keeps JSON layout references small",()=>{
 assert.match(route,/imageData\(normalized\.background\)/);
 assert.match(route,/web\/public\/assets\/studio\/battle-hud\/stage-/);
 assert.match(route,/encoding:"base64"/);
 assert.match(route,/writeGitTree\(current\.headSha,layouts,files\)/);
 assert.match(route,/searchParams\.get\("asset"\)/);
 assert.match(route,/assets\/studio\/battle-hud\//);
 assert.match(route,/storedAssetPath\(normalized\.background\)/);
});

test("battle HUD editor reports empty and non-JSON API responses without blindly parsing them",()=>{
 assert.match(editor,/async function readJsonResponse/);
 assert.doesNotMatch(editor,/layoutResponse\.json\(\)|stageResponse\.json\(\)|const v=await r\.json\(\)/);
});

test("battle HUD plant cards use the active stage roster and real Studio asset metadata",()=>{
 assert.match(editor,/stagePayload\.stages\?\.\[String\(n\)\]\?\.plants/);
 assert.match(editor,/assetsPayload\.assets/);
 assert.match(editor,/asset\.combat\?\.energyCost/);
 assert.match(editor,/plant\?\.image/);
 assert.doesNotMatch(editor,/e\.id==="plant-card-3"\?"☀ 30":"☀ 60"/);
});

test("Phaser applies stored background paths and binds HUD plant cards by plant identity",()=>{
 assert.match(battle,/backgroundAsset\.startsWith\("\/assets\/"\)/);
 assert.match(battle,/canonicalPlantId\(element\.plantId\)/);
 assert.match(battle,/element\.asset\.startsWith\("\/api\/studio\/battle-hud\?asset="/);
});

test("battle HUD retries transient GitHub read failures and rejects empty successful responses clearly",()=>{
 assert.match(route,/for\(let attempt=0;attempt<3;attempt\+=1\)/);
 assert.match(route,/\[429,502,503,504\]\.includes\(response\.status\)/);
 assert.match(route,/const retryable=!options\.method\|\|options\.method\.toUpperCase\(\)==="GET"/);
 assert.match(route,/AbortSignal\.timeout\(12_000\)/);
 assert.match(route,/empty or invalid JSON response/);
});

test("BattleScene safely ignores empty or non-JSON HUD responses instead of throwing a JSON parse error",()=>{
 assert.match(battle,/const raw = await response\.text\(\)/);
 assert.match(battle,/JSON\.parse\(raw\)/);
 assert.match(battle,/Layout API returned a non-JSON response/);
 assert.doesNotMatch(battle,/const payload = await response\.json\(\)/);
});
