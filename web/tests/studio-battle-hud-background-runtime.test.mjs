import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const scene=readFileSync(new URL("../game/scenes/BattleScene.js",import.meta.url),"utf8");
const route=readFileSync(new URL("../app/api/studio/battle-hud/route.js",import.meta.url),"utf8");
test("uploaded stage background is decoded before being applied to the active battle scene",()=>{
 assert.match(scene,/backgroundAsset\.startsWith\("data:image\/"\)/);
 assert.match(scene,/const assetResponse = backgroundAsset\.startsWith\("data:image\/"\)/);
 assert.match(scene,/await fetch\(backgroundAsset, \{ cache: "no-store", credentials: "same-origin" \}\)/);
 assert.match(scene,/URL\.createObjectURL\(blob\)/);
 assert.match(scene,/URL\.revokeObjectURL\(objectUrl\)/);
 assert.match(scene,/Stage background request failed:/);
 assert.match(scene,/HTTP " \+ assetResponse\.status/);
 assert.match(scene,/\(responseText \|\| "<empty response body>"\)/);
 assert.match(scene,/Stage background response is not a usable image/);
 assert.match(scene,/Browser could not decode stage background image/);
 assert.match(scene,/image\.onload\s*=\s*\(\)\s*=>/);
 assert.match(scene,/scene\.textures\.addImage\(backgroundKey, image\)/);
 assert.match(scene,/scene\.farmBackground\.setTexture\(backgroundKey\)/);
 assert.match(scene,/studio-battle-hud-background-" \+ scene\.stageNumber/);
});
test("battle HUD layout API stores uploaded backgrounds as separate assets and serves them to gameplay",()=>{
 assert.match(route,/const background=imageData\(layout\.background\)/);
 assert.match(route,/layout\.background="\/assets\/studio\/battle-hud\/stage-"/);
 assert.doesNotMatch(route,/readLocalLayouts|writeLocalJsonAtomically|persistLocalAssets/);
 assert.doesNotMatch(route,/export async function PUT\(req\)/);
 assert.match(route,/published:false/);
 assert.match(route,/writeGitTree\(current\.headSha,layouts,files\)/);
 assert.match(route,/searchParams\.get\("asset"\)/);
 assert.match(route,/new NextResponse\(bytes/);
 assert.match(route,/const meta=await github\("\/contents\/web\/public"\+assetPath/);
 assert.match(route,/const blob=await github\("\/git\/blobs\/"\+meta\.sha\)/);
 assert.match(route,/Buffer\.from\(blob\.content/);
 assert.match(route,/raw\.githubusercontent\.com/);
 assert.match(route,/const rawHeaders=process\.env\.STUDIO_GITHUB_TOKEN\?\{Authorization:"Bearer "\+process\.env\.STUDIO_GITHUB_TOKEN\}:undefined/);
 assert.match(route,/const filePath=\("web\/public"\+assetPath\)\.split/);
 assert.match(route,/if\(!remoteBytes\.length\)/);
 assert.match(route,/if\(!rawBytes\.length\)/);
 assert.match(route,/AbortSignal\.timeout\(12_000\)/);
 assert.match(route,/rawType\.startsWith\("image\/"\)/);
 assert.doesNotMatch(route,/Accept:"application\/vnd\.github\.raw"/);
});

test("Battle HUD preview reads artwork only from the canonical Studio source branch",()=>{
 assert.match(route,/const readGitHubAsset=async\(\)=>/);
 assert.match(route,/bytes=await readGitHubAsset\(\)/);
 assert.doesNotMatch(route,/localPublicRoot|readFile\(|ENOENT/);
 assert.match(route,/raw\.githubusercontent\.com/);
});
