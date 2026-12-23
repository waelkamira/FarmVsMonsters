import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const editor=readFileSync(new URL("../app/studio/battle-hud/BattleHudEditor.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../app/studio/battle-hud/battle-hud-editor.css",import.meta.url),"utf8");
test("battle HUD editor offers a clean preview without selection handles",()=>{
 assert.match(editor,/معاينة بدون علامات التحرير/);
 assert.match(editor,/previewMode\?" bh-preview-mode"/);
 assert.match(editor,/selected===e\.id&&!previewMode/);
});
test("the editor shows the live game instead of a symbolic battlefield guide",()=>{
 assert.match(editor,/className=\{"bh-live-battle"/);
 assert.doesNotMatch(editor,/bh-battlefield-guide|مساحة المعركة · حدود إرشادية فقط/);
 assert.match(css,/\.bh-object\.bh-hit-target/);
 assert.match(css,/\.bh-object\.bh-preview-mode\{border-color:transparent!important;background:transparent!important/);
});
