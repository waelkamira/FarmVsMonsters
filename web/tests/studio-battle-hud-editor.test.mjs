import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const page=read("../app/studio/battle-hud/page.js");
const gate=read("../app/studio/battle-hud/BattleHudStudioGate.jsx");
const editor=read("../app/studio/battle-hud/BattleHudEditor.jsx");
const editorCss=read("../app/studio/battle-hud/battle-hud-editor.css");
const route=read("../app/api/studio/battle-hud/route.js");
const nav=read("../app/studio/StudioNavigation.jsx");
const battle=read("../game/scenes/BattleScene.js");
test("Battle HUD editor requires a valid Studio session before mounting the private draft editor",()=>{
 assert.match(page,/BattleHudStudioGate/);
 assert.doesNotMatch(page,/"use client"/);
 assert.match(gate,/"use client"/);
 assert.match(gate,/fetch\("\/api\/studio\/session"/);
 assert.match(gate,/credentials:"same-origin"/);
 assert.match(gate,/if\(!authenticated\)return[\s\S]*?className="fx-login"/);
 assert.match(gate,/fetch\("\/api\/studio\/session",\{[\s\S]*?method:"POST"/);
 assert.match(gate,/setAuthenticated\(data\.authenticated===true\)/);
 assert.match(gate,/<BattleHudEditor\/>/);
});
test("Studio exposes a per-stage visual battle HUD editor",()=>{
 assert.match(page,/BattleHudEditor/);
 assert.match(nav,/href: "\/studio\/battle-hud"/);
 assert.match(editor,/window\.addEventListener\("pointermove",pointerMove/);
 assert.match(editor,/doc\.elements\.filter\(e=>e\.visible\)\.map\(e=><button/);
 assert.match(editor,/left:e\.x\*zoom,top:e\.y\*zoom,width:e\.width\*zoom,height:e\.height\*zoom/);
 assert.match(editor,/selected===e\.id&&!e\.locked&&e\.id!==PLANT_CONTAINER_ID&&<i className="bh-resize-handle"/);
 assert.ok(editorCss.includes(".bh-editor-hit-layer>.bh-plant-group-resize-handle{position:absolute;right:auto!important;bottom:auto!important;"));
 assert.match(editor,/height/);
 assert.match(editorCss,/\.bh-canvas>\.bh-live-battle:not\(\.bh-live-battle-interactive\):not\(\.bh-live-battle-test-mode\)\{pointer-events:none!important;\}/);
 assert.match(editorCss,/\.bh-live-battle\.bh-live-battle-interactive\{pointer-events:auto\}/);
 assert.match(editorCss,/\.bh-live-battle\.bh-live-battle-test-mode\{pointer-events:auto\}/);
 assert.match(editor,/rotation/);
 assert.match(editor,/opacity/);
 assert.match(editor,/accept="image\/\*"/);
 assert.match(editor,/تصدير التصميم/);
 assert.match(editor,/استيراد تصميم/);
});
test("battle HUD layouts are authenticated and versioned on the Studio source branch",()=>{
 assert.match(route,/verifyStudioSession/);
 assert.match(route,/STUDIO_GITHUB_TOKEN/);
 assert.match(route,/STUDIO_GITHUB_BRANCH/);
 assert.match(route,/body\.headSha/);
 assert.match(route,/STUDIO_WRITE_CONFLICT/);
 assert.match(route,/status:error\.code===/);
 assert.match(route,/battleHudLayouts\.json/);
});
test("editor preview is the real battle scene with transparent element hit targets",()=>{
 assert.match(editor,/className=\{"bh-live-battle"/);
 assert.match(editor,/farm-studio-battle-hud-layout/);
 assert.match(editor,/H=680/);
 assert.doesNotMatch(editor,/bh-plant-card-art|bh-farmer-preview/);
});
test("battle runtime applies stage-specific positions and card artwork",()=>{
 assert.match(battle,/applyStudioBattleHudLayout\(this\)/);
 assert.match(battle,/\/api\/studio\/battle-hud\?stage=/);
 assert.doesNotMatch(battle,/seedPacketTray|battle-hud-loadout/);
 assert.match(battle,/scene\.plantCardsByType/);
 assert.match(battle,/scene\.battleMenuControl/);
});

test("audio is only exposed inside the settings control and legacy standalone audio entries are hidden",()=>{
 assert.doesNotMatch(editor,/\["audio","زر الصوت"/);
 assert.match(editor,/\["menu","زر الإعدادات والصوت","⚙"/);
 assert.match(editor,/const isLegacyStandaloneAudio=id=>id==="audio"\|\|id\.startsWith\("audio-"\)/);
 assert.match(editor,/item\.id!=="battlefield"&&item\.id!=="plant-tray"&&!isLegacyStandaloneAudio\(item\.id\)/);
 assert.ok(editor.includes("const mergedLayouts=Object.fromEntries(Object.entries(mergedLayoutsRaw)"));
 assert.ok(editor.includes('filter(item=>item.id!=="plant-tray"&&!isLegacyStandaloneAudio(item.id))'));
});
