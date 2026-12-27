import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const editor=read("../app/studio/battle-hud/BattleHudEditor.jsx");
const css=read("../app/studio/battle-hud/battle-hud-editor.css");
const api=read("../app/api/studio/battle-hud/route.js");
const battle=read("../game/scenes/BattleScene.js");
const sync=read("../scripts/sync-studio-source-assets.mjs");
const livePreview=read("../scripts/test-battle-hud-live-preview.mjs");
test("HUD editor supports direct drag, resize, custom buttons and actions",()=>{
 assert.match(editor,/pointerDown\(ev,e,"resize"\)/);
 assert.match(editor,/mode==="resize"/);
 assert.match(editor,/custom-button/);
 assert.match(editor,/وظيفة الزر/);
 assert.match(editor,/accept="image\/\*"/);
 assert.doesNotMatch(editor,/if\(!previewMode\|\|!battleFrameReady\)\{setNotice\(/);
 assert.match(editor,/disabled=\{busy\|\|!ready\}/);
 assert.match(editor,/حفظ المسودة محلياً على هذا الجهاز/);
 assert.match(css,/\.bh-resize-handle/);
});
test("HUD API validates supported actions and preserves stage-scoped storage",()=>{
 assert.match(api,/custom-button-/);
 assert.match(api,/وظيفة زر غير مدعومة في المرحلة/);
 assert.match(api,/battleHudLayouts\.json/);
 assert.match(api,/body\.headSha/);
 assert.match(api,/verifyStudioSession/);
 assert.doesNotMatch(api,/readLocalLayouts|writeLocalJsonAtomically|persistLocalAssets/);
 assert.match(api,/published:false/);
 assert.match(api,/writeGitTree\(current\.headSha,layouts,files\)/);
 assert.doesNotMatch(sync,/localBattleHudPath|localBattleHudAssetsPath|battleHudLayouts\.json/);
});
test("battle runtime renders uploaded per-element artwork inside independent Phaser containers",()=>{
 assert.ok(battle.indexOf("this.createCaveman();\n    applyStudioBattleHudLayout(this);")>=0);
 assert.match(battle,/const centerX = targets\.reduce/);
 assert.match(battle,/plantCardsByType/);
 assert.match(battle,/invoke\[element\.action\]/);
 assert.match(battle,/const hit = scene\.add\.zone/);
 assert.match(battle,/getData\("studioArtwork"\)/);
 assert.match(battle,/image\.src = imageSource/);
});

test("plant-card group exposes a dedicated drag grip for reliable group movement",()=>{
 assert.match(editor,/const plantContainer=doc\.elements\.find/);
 assert.match(editor,/aria-label="تحريك مجموعة بطاقات النباتات"/);
 assert.match(editor,/bh-plant-group-drag-handle/);
 assert.match(editor,/handlePlantGroupPointerDown/);
 assert.match(editor,/plantGroupLocked/);
 assert.match(css,/\.bh-plant-group-drag-handle/);
 assert.match(livePreview,/تحريك مجموعة بطاقات النباتات/);
});
test("plant card group supports container transforms and adding/removing real plant cards",()=>{
 assert.match(editor,/updatePlantContainer/);
 assert.match(editor,/availablePlantCards/);
 assert.match(editor,/plantCardIds/);
 assert.match(editor,/إضافة بطاقة نبات/);
 assert.match(editor,/إزالة آخر بطاقة/);
 assert.match(battle,/plantCardElements/);
 assert.match(battle,/scene\.createPlantCard\(/);
 assert.match(battle,/plant-cards-container/);
 assert.match(css,/\.bh-plant-card-actions/);
});
test("HUD editor uploads and replaces per-element images independently of the stage background",()=>{
 assert.match(editor,/رفع صورة عنصر/);
 assert.match(editor,/uploadElementImage/);
 assert.match(editor,/custom-image-/);
 assert.match(editor,/استبدال صورة العنصر/);
 assert.match(editor,/تغيير خلفية المرحلة/);
 assert.match(editor,/saveBattleHudDraft/);
});

test("custom HUD images can be assigned as the independent wave progress frame", () => {
  assert.match(editor, /waveProgressFrame===true/);
  assert.match(editor, /waveProgressFrame:e\.target\.checked/);
  assert.match(battle, /element\.waveProgressFrame === true/);
});

test("the generated wave progress bar is a first-class draggable and resizable HUD element", () => {
 assert.match(editor,/id:"wave-progress-bar",label:"شريط تقدم الموجات"/);
 assert.match(editor,/current\.id==="wave-progress-bar"/);
 assert.match(editor,/waveProgressBar:true/);
 assert.match(battle,/element\.id === "wave-progress-bar"/);
 assert.match(battle,/scene\.waveProgressGraphics\?\.setVisible\(waveProgressElement\?\.visible !== false\)/);
});

test("HUD elements can be individually locked and unlocked without losing their saved layout",()=>{
 assert.match(editor,/locked\)return d/);
 assert.match(editor,/const toggleLock=id=>/);
 assert.match(editor,/if\(item\.locked\)\{setSelected\(item\.id\)/);
 assert.match(editor,/fieldset disabled=\{Boolean\(current\.locked\)\}/);
 assert.match(editor,/aria-label=\{\(item\.locked\?/);
 assert.match(editor,/disabled=\{item\.locked\}/);
 assert.match(editor,/selected===e\.id&&!e\.locked/);
 assert.match(editor,/item\.locked\)return item/);
 assert.match(css,/\.bh-hit-target\.locked/);
 assert.match(css,/\.bh-lock-toggle/);
});

test("uploaded HUD artwork stays below the functional plant-card layer in live Phaser",()=>{
 assert.match(battle,/const hasDecorativeImages = elements\.some/);
 assert.match(battle,/scene\.add\.layer\(\)\.setDepth\(-4\.9\)/);
 assert.match(battle,/decorativeLayer\.add\(imageElement\)/);
 assert.match(battle,/imageElement\.displayList !== decorativeLayer/);
 assert.match(battle,/scene\.add\.layer\(\)\.setDepth\(20\)/);
 assert.match(battle,/plantCardsLayer\.add\(card\)/);
 assert.match(battle,/Keep the functional seed-card tray in its own higher stacking context/);
});


test("plant cards have explicit group ownership and survive unavailable stage-roster reads",()=>{
 assert.match(editor,/parentId:PLANT_CONTAINER_ID,groupId:PLANT_CONTAINER_ID/);
 assert.match(editor,/childIds:cards\.map\(item=>item\.id\)/);
 assert.match(editor,/groups:\{\.\.\.\(rawLayout\.groups\|\|\{\}\)/);
 assert.match(editor,/shouldRestorePlantGroup=stageDataAvailable\|\|savedPlantIds\.length>0/);
 assert.match(editor,/zIndex:e\.id===PLANT_CONTAINER_ID\?10000:e\.plantCardsFrame===true\?0:e\.id\.startsWith\("plant-card-"\)\?20000:10\+/);
 assert.match(css,/\.bh-editor-hit-layer>\.bh-plant-cards-container\{pointer-events:auto!important;touch-action:none;/);
});

test("Battle HUD editor can arrange top indicators, wave progress and plant cards without overwriting unmarked artwork",()=>{
 assert.match(editor,/const autoArrange=\(\)=>/);
 assert.match(editor,/bh-auto-arrange/);
 assert.match(editor,/wave-progress-bar/);
 assert.match(editor,/plantCardsFrame/);
 assert.match(editor,/استخدام كإطار لحاوية بطاقات النباتات/);
 assert.match(editor,/تم تنظيم العدادات وشريط الموجة وبطاقات النباتات/);
 assert.match(css,/\.bh-editor-hit-layer \.bh-hit-target\.selected:not\(\.locked\)::after/);
 assert.match(css,/\.bh-auto-arrange/);
});
test("Battle HUD empty inspector explains how to restore a missing plant-card roster",()=>{
 assert.match(editor,/لا توجد بطاقات نباتات مرتبطة بهذه المرحلة حالياً/);
 assert.match(editor,/إعدادات المرحلة حتى تظهر بطاقاتها هنا/);
});

test("an empty plant-card group remains selectable and can receive the first real plant card",()=>{
 assert.match(editor,/if\(!cards\.length\)return \{id:PLANT_CONTAINER_ID,type:"group",childIds:\[\]/);
 assert.match(editor,/setSelected\(\(groupCards\[0\]\?\.id\)\|\|PLANT_CONTAINER_ID\)/);
 assert.match(editor,/الحاوية جاهزة، لكن لا توجد بطاقات بعد/);
 assert.match(editor,/const addPlantCard=\(\)=>/);
});

test("the assigned plant-card frame follows its container when the group moves or resizes",()=>{
 assert.match(editor,/if\(item\.plantCardsFrame===true\)return \{\.\.\.item,x:Number\(next\.x\),y:Number\(next\.y\),width:Math\.max\(80,Number\(next\.width\)\|\|80\),height:Math\.max\(80,Number\(next\.height\)\|\|80\),rotation:Number\(next\.rotation\)\|\|0\}/);
 assert.match(editor,/item\.plantCardsFrame\)return \{\.\.\.item,x:560,y:cardCenterY,width:trayWidth,height:trayHeight\}/);
});

test("plant container can be dragged and resized without intercepting its child plant cards",()=>{
 assert.match(css,/\.bh-editor-hit-layer>\.bh-plant-cards-container\{pointer-events:auto!important;touch-action:none;/);
 assert.match(css,/\.bh-editor-hit-layer>\.bh-plant-card-hit-target\{pointer-events:auto!important;\}/);
 assert.match(editor,/onPointerDown=\{ev=>pointerDown\(ev,e\)\}/);
 assert.match(editor,/onPointerDown=\{ev=>pointerDown\(ev,e,"resize"\)\}/);
 assert.match(editor,/if\(d\.id===PLANT_CONTAINER_ID\)updatePlantContainer\(patch\);else update\(d\.id,patch\)/);
 assert.match(editor,/if\(!isGroupChild\(item,container\)\|\|item\.locked\)return item/);
 assert.match(editor,/Math\.max\(24,Math\.round\(item\.width\*scaleX\)\)/);
 assert.match(editor,/Math\.max\(24,Math\.round\(item\.height\*scaleY\)\)/);
});


test("decorative plant-card frame does not block group dragging and follows group expansion after individual card edits",()=>{
 assert.match(editor,/e\.plantCardsFrame===true\?" bh-plant-cards-frame"/);
 assert.match(css, /\.bh-editor-hit-layer>\.bh-hit-target\.bh-plant-cards-frame\{pointer-events:none!important;z-index:0!important;\}/);
 assert.match(editor,/if\(expanded\)elements=elements\.map\(item=>item\.id===PLANT_CONTAINER_ID\?expanded:item\.plantCardsFrame===true\?\{...item,x:Number\(expanded\.x\),y:Number\(expanded\.y\),width:Math\.max\(80,Number\(expanded\.width\)\|\|80\),height:Math\.max\(80,Number\(expanded\.height\)\|\|80\),rotation:Number\(expanded\.rotation\)\|\|0\}:item\)/);
});

test("plant group and individual card handles stay above overlapping HUD hit areas",()=>{
 assert.match(editor,/e\.id\.startsWith\("plant-card-"\)\?" bh-plant-card-hit-target"/);
 assert.match(css,/\.bh-editor-hit-layer>\.bh-plant-cards-container\{pointer-events:auto!important;touch-action:none;/);
 assert.match(css,/\.bh-editor-hit-layer>\.bh-plant-card-hit-target\{pointer-events:auto!important;\}/);
 assert.match(editor,/تحديد حاوية بطاقات النباتات/);
 assert.match(editor,/فتح قفل بطاقات النباتات/);
 assert.match(editor,/const returnToHudEditor=\(\)=>/);
 assert.match(editor,/if\(battleTestMode\)\{setBattleTestMode\(false\)/);
});


test("plant group transforms are verified against measured Phaser geometry, not only editor hit targets",()=>{
 assert.match(editor,/data-live-x=\{boundElementById\.get\(e\.id\)\?\.x\?\?undefined\}/);
 assert.match(editor,/data-live-y=\{boundElementById\.get\(e\.id\)\?\.y\?\?undefined\}/);
 assert.match(editor,/data-live-width=\{boundElementById\.get\(e\.id\)\?\.width\?\?undefined\}/);
 assert.match(editor,/data-live-height=\{boundElementById\.get\(e\.id\)\?\.height\?\?undefined\}/);
 assert.match(livePreview,/actual Phaser position before group movement/);
 assert.match(livePreview,/same world-space X offset/);
 assert.match(livePreview,/actual Phaser dimensions before group resize/);
 assert.match(livePreview,/same ratios as the Studio group/);
 assert.match(livePreview,/plant-card group movement must not depend on a decorative frame being present/);
});


test("Battle HUD pointer capture cannot terminate a drag while React updates the hit targets",()=>{
 assert.doesNotMatch(editor,/setPointerCapture|onLostPointerCapture/);
 assert.match(editor,/window\.addEventListener\("pointermove",pointerMove/);
 assert.match(editor,/window\.addEventListener\("pointerup",pointerUp/);
 assert.match(editor,/window\.addEventListener\("blur",pointerUp/);
});

test("every plant card keeps a visible editing frame in the HUD editor",()=>{
 assert.match(editor,/e\.id\.startsWith\("plant-card-"\)\?" bh-plant-card-hit-target"/);
 assert.match(css,/\.bh-editor-hit-layer>\.bh-plant-card-hit-target\{/);
 assert.match(css,/border:1\.5px dashed rgba\(255,239,135,\.82\)!important/);
 assert.match(css,/\.bh-editor-hit-layer>\.bh-plant-card-hit-target\.selected\{/);
 assert.match(editor,/selected===e\.id&&!e\.locked&&e\.id!==PLANT_CONTAINER_ID/);
});
