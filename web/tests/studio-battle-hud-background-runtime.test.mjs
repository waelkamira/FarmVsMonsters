import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const scene=readFileSync(new URL("../game/scenes/BattleScene.js",import.meta.url),"utf8");
const route=readFileSync(new URL("../app/api/studio/battle-hud/route.js",import.meta.url),"utf8");
test("uploaded stage background is decoded before being applied to the active battle scene",()=>{
 assert.match(scene,/data:image\\\/(png\|jpeg\|jpg\|webp\|gif);base64,/);
 assert.match(scene,/image\.onload\s*=\s*\(\)\s*=>/);
 assert.match(scene,/scene\.textures\.addImage\(backgroundKey, image\)/);
 assert.match(scene,/scene\.farmBackground\.setTexture\(backgroundKey\)/);
 assert.match(scene,/studio-battle-hud-background-" \+ scene\.stageNumber/);
});
test("battle HUD layout API persists the custom background with its stage layout",()=>{
 assert.match(route,/layouts\[String\(stage\)\]=\{\.\.\.layout,stage,version:1\}/);
 assert.match(route,/layout\.background\.startsWith\("data:image\/"\)/);
});
