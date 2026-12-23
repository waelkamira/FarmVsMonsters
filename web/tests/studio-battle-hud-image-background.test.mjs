import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const editor=read("../app/studio/battle-hud/BattleHudEditor.jsx");
const css=read("../app/studio/battle-hud/battle-hud-editor.css");
const scene=read("../game/scenes/BattleScene.js");
const api=read("../app/api/studio/battle-hud/route.js");
test("uploaded artwork remains draggable and resizable in the editor",()=>{
 assert.match(editor,/className=\{"bh-live-battle"/);
 assert.match(editor,/onPointerDown=\{ev=>pointerDown\(ev,e,"resize"\)\}/);
 assert.match(editor,/onPointerMove=\{pointerMove\}/);
 assert.match(css,/\.bh-live-battle\{[^}]*pointer-events:none/);
});
test("uploaded artwork replaces the previous card or button visuals at runtime",()=>{
 assert.match(scene,/target\.getData\("studioArtwork"\)\?\.destroy\?\.\(\)/);
 assert.match(scene,/studioOriginalArtworkState/);
 assert.match(scene,/studioArtworkSource/);
 assert.match(scene,/target\.addAt\(image, 0\)/);
});
test("editor previews the selected stage background and supports replacing it",()=>{
 assert.match(editor,/\/api\/studio\/stage-encounters/);
 assert.match(editor,/studioHudPreview=1/);
 assert.match(editor,/uploadBackground/);
 assert.match(editor,/farm-studio-battle-hud-layout/);
 assert.match(scene,/activeLayout\.background/);
 assert.match(scene,/setTexture\(backgroundKey\)/);
 assert.match(scene,/studioHudBackgroundVersion/);
 assert.match(scene,/baseFarmBackgroundTexture/);
 assert.match(api,/layout\.background/);
});
