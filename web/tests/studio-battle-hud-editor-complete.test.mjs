import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const editor=read("../app/studio/battle-hud/BattleHudEditor.jsx");
const css=read("../app/studio/battle-hud/battle-hud-editor.css");
const api=read("../app/api/studio/battle-hud/route.js");
const battle=read("../game/scenes/BattleScene.js");
const sync=read("../scripts/sync-studio-source-assets.mjs");
test("HUD editor supports direct drag, resize, custom buttons and actions",()=>{
 assert.match(editor,/pointerDown\(ev,e,"resize"\)/);
 assert.match(editor,/mode==="resize"/);
 assert.match(editor,/custom-button/);
 assert.match(editor,/وظيفة الزر/);
 assert.match(editor,/accept="image\/\*"/);
 assert.match(editor,/if\(!previewMode\)\{setNotice\(/);
 assert.match(editor,/disabled=\{busy\|\|!previewMode\|\|!ready\}/);
 assert.match(css,/\.bh-resize-handle/);
});
test("HUD API validates supported actions and preserves stage-scoped storage",()=>{
 assert.match(api,/custom-button-/);
 assert.match(api,/وظيفة الزر غير مدعومة/);
 assert.match(api,/battleHudLayouts\.json/);
 assert.match(api,/body\.headSha/);
 assert.match(api,/verifyStudioSession/);
 assert.match(api,/writeLocalJsonAtomically\(localLayoutPath\(\),layouts,current\.sha/);
 assert.match(api,/published:false/);
 assert.match(api,/writeGitTree\(body\.headSha,layouts,files\)/);
 assert.match(sync,/localBattleHudPath/);
});
test("battle runtime keeps HUD hit targets and layout transforms without rendering per-element artwork",()=>{
 assert.ok(battle.indexOf("this.createCaveman();\\n    applyStudioBattleHudLayout(this);")>=0);
 assert.match(battle,/const centerX = targets\\.reduce/);
 assert.match(battle,/plantCardsByType/);
 assert.match(battle,/invoke\\[element\\.action\\]/);
 assert.match(battle,/const hit = scene\\.add\\.zone/);
 assert.doesNotMatch(battle,/studioArtwork/);
 assert.doesNotMatch(battle,/image\\.src = element\\.asset/);
});

test("HUD editor no longer offers per-element image uploads",()=>{
 assert.doesNotMatch(editor,/custom-image/);
 assert.doesNotMatch(editor,/bh-upload/);
 assert.doesNotMatch(editor,/upload\\(current\\.id/);
 assert.match(editor,/تغيير خلفية المرحلة/);
});
