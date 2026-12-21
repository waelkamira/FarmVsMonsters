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
test("battlefield is a transparent guide and does not paint a green panel",()=>{
 assert.match(editor,/bh-battlefield-guide/);
 assert.match(editor,/مساحة المعركة · حدود إرشادية فقط/);
 assert.match(css,/\.bh-object\.bh-battlefield-guide\{background:transparent!important/);
 assert.match(css,/\.bh-object\.bh-preview-mode\{border-color:transparent!important;background:transparent!important/);
});
