import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const editor=read("../app/studio/battle-hud/BattleHudEditor.jsx");
const css=read("../app/studio/battle-hud/battle-hud-editor.css");
const scene=read("../game/scenes/BattleScene.js");
const api=read("../app/api/studio/battle-hud/route.js");
test("uploaded artwork remains draggable and resizable in the editor",()=>{
 assert.match(editor,/draggable="false"/);
 assert.match(editor,/onPointerDown=\{ev=>pointerDown\(ev,e,"resize"\)\}/);
 assert.match(editor,/onPointerMove=\{pointerMove\}/);
 assert.match(css,/\.bh-object img\{[^}]*pointer-events:none/);
});
test("uploaded artwork replaces the previous card or button visuals at runtime",()=>{
 assert.match(scene,/previousArtwork\?\.destroy/);
 assert.match(scene,/studioFace\)\?\.setVisible\(false\)/);
 assert.match(scene,/studioLabel\)\?\.setVisible\(false\)/);
 assert.match(scene,/target\.addAt\(image, 0\)/);
});
test("editor previews the selected stage background and supports replacing it",()=>{
 assert.match(editor,/\/api\/studio\/stage-encounters/);
 assert.match(editor,/stages\?\.\[String\(n\)\]\?\.background/);
 assert.match(editor,/uploadBackground/);
 assert.match(editor,/backgroundImage:/);
 assert.match(scene,/payload\.layout\?\.background/);
 assert.match(scene,/setTexture\(backgroundKey\)/);
 assert.match(api,/layout\.background/);
});
