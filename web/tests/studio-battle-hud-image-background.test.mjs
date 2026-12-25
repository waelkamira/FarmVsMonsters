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
 assert.match(editor,/window\.addEventListener\("pointermove",pointerMove/);
 assert.match(editor,/window\.addEventListener\("pointerup",pointerUp/);
 assert.match(editor,/window\.removeEventListener\("pointermove",pointerMove/);
 assert.match(css,/\.bh-live-battle\{[^}]*pointer-events:none/);
 assert.match(editor,/className="bh-editor-hit-layer"/);
 assert.match(css,/\.bh-canvas>\.bh-editor-hit-layer>\.bh-hit-target\{[^}]*pointer-events:auto!important/s);
});
test("uploaded element artwork is rendered by Phaser and remains independently resizable",()=>{
 assert.match(scene,/getData\("studioArtwork"\)/);
 assert.match(scene,/image\.src = assetSource/);
 assert.match(scene,/studioAssetSource/);
 assert.match(editor,/رفع صورة عنصر/);
 assert.match(editor,/uploadElementImage/);
 assert.match(editor,/onPointerDown=\{ev=>pointerDown\(ev,e,"resize"\)\}/);
 assert.match(scene,/const hit = scene\.add\.zone/);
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
