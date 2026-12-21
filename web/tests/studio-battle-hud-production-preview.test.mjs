import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const editor=readFileSync(new URL("../app/studio/battle-hud/BattleHudEditor.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../app/studio/battle-hud/battle-hud-editor.css",import.meta.url),"utf8");
const manifest=readFileSync(new URL("../public/assets/asset-manifest.json",import.meta.url),"utf8");
test("farmer preview uses the shipped production idle spritesheet",()=>{
 assert.match(editor,/bh-farmer-preview/);
 assert.match(css,/\/assets\/characters\/farmer\/farmer-idle\.png/);
 assert.match(manifest,/farmer-idle/);
 assert.match(editor,/\["farmer","شخصية المزارع","🧑‍🌾",220,500,90,130\]/);
});
test("plant card previews show a card face and cost area",()=>{
 assert.match(editor,/bh-plant-card-art/);
 assert.match(editor,/bh-plant-card-cost/);
 assert.match(css,/\.bh-object \.bh-plant-card-art/);
 assert.match(css,/\.bh-object \.bh-plant-card-cost/);
});
