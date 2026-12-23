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
test("battle runtime applies layouts after creating the farmer and preserves grouped control offsets",()=>{
 assert.ok(battle.indexOf("this.createCaveman();\n    applyStudioBattleHudLayout(this);")>=0);
 assert.match(battle,/const centerX = targets\.reduce/);
 assert.match(battle,/plantCardsByType/);
 assert.match(battle,/studio-battle-hud-/);
 assert.match(battle,/assetHash\s*=\s*2166136261/);
 assert.match(battle,/assetHash >>> 0\)\.toString\("?\s*36\)?/);
 assert.match(battle,/image\.onload/);
 assert.match(battle,/image\.src = element\.asset/);
 assert.match(battle,/invoke\[element\.action\]/);
});

test("HUD editor and runtime support independently movable uploaded custom images",()=>{
 assert.match(editor,/\["custom-image","صورة مخصصة"/);
 assert.match(editor,/upload\(current\.id,e\.target\.files\?\.\[0\]\)/);
 assert.match(battle,/element\.id\.startsWith\("custom-image-"\)/);
 assert.match(battle,/imageElement\s*=\s*scene\.add\.container\(element\.x,\s*element\.y\)/);
 assert.match(battle,/target\.getData\("studioArtworkSource"\)/);
 assert.match(battle,/target\.addAt\(image,\s*0\)/);
 assert.match(battle,/!element\.id\.startsWith\(\"custom-image-\"\)/);
});

test("uploaded HUD artwork stays aligned and reports successful live application",()=>{
 assert.match(battle,/studioArtworkIsOverlay/);
 assert.match(battle,/externalArtwork\s*\.setPosition\(target\.x,\s*target\.y\)/);
 assert.match(battle,/\.setDisplaySize\(element\.width,\s*element\.height\)/);
 assert.match(battle,/\.setVisible\(element\.visible !== false\)/);
 assert.match(battle,/image\.onerror/);
 assert.match(battle,/Uploaded HUD image failed to decode/);
 assert.match(editor,/farm-studio-battle-hud-artwork-applied/);
 assert.match(editor,/تم تطبيق الصورة على عنصر المعركة/);
 assert.match(editor,/تعذر تحميل الصورة داخل المعركة/);
});
