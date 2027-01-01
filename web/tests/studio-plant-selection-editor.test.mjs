import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const editor=read("app/studio/plant-selection/PlantSelectionEditor.jsx");
const gate=read("app/studio/plant-selection/PlantSelectionStudioGate.jsx");
const page=read("app/stage/1/select/page.js");
const css=read("app/stage/1/select/selection-screen.css");
const release=read("app/studio/release/ReleaseCenterClient.jsx");
const route=read("app/api/studio/plant-selection/route.js");
const store=read("game/studio/plantSelectionDraftStore.mjs");
const hud=read("app/studio/battle-hud/BattleHudEditor.jsx");
test("plant selection editor is a separate authenticated Studio page with its own local draft store",()=>{
 assert.match(gate,/fetch\("\/api\/studio\/session"/);
 assert.match(editor,/loadPlantSelectionDraft/);
 assert.match(editor,/savePlantSelectionDraft/);
 assert.match(store,/indexedDB\.open/);
 assert.match(store,/const KEY="plant-selection"/);
 assert.match(editor,/src="\/stage\/1\/select\?studioLayoutPreview=1&studioPlaytest=1"/);
});
test("plant selection editor controls only named layout regions and leaves game selection data in the live page",()=>{
 for(const id of ["title","selected","plants","monsters","actions"])assert.ok(page.includes('data-studio-layout-region="'+id+'"'),"missing region "+id);
 assert.match(page,/deriveStagePlantSelection/);
 assert.match(page,/MAX_SEED_PACKETS/);
 assert.match(page,/function addPlant/);
 assert.match(page,/function beginBattle/);
 assert.match(page,/fvm-plant-selection-layout/);
});
test("screen editors are switched from inside the page editor, not the global Studio navigation",()=>{
 const navigation=read("app/studio/StudioNavigation.jsx");
 assert.doesNotMatch(navigation,/href: "\/studio\/plant-selection"/);
 assert.match(hud,/className="studio-page-editor-tabs"/);
 assert.match(hud,/href="\/studio\/battle-hud" className="studio-page-editor-tab is-active" aria-current="page"/);
 assert.match(hud,/href="\/studio\/plant-selection" className="studio-page-editor-tab"/);
 assert.match(editor,/className="studio-page-editor-tabs"/);
 assert.match(editor,/href="\/studio\/plant-selection" className="studio-page-editor-tab is-active" aria-current="page"/);
 assert.match(editor,/href="\/studio\/battle-hud" className="studio-page-editor-tab"/);
});
test("Release Center alone synchronizes and clears the plant selection draft after source sync",()=>{
 assert.match(release,/loadPlantSelectionDraft/);
 assert.match(release,/fetch\("\/api\/studio\/plant-selection"/);
 assert.match(release,/if\(!sourceSync\.ok\)/);
 assert.match(release,/clearPlantSelectionDraft\(\)/);
 assert.match(route,/isReleaseCenterRequest\(request\)/);
 assert.match(route,/canWriteStudioStorage\(\)/);
 assert.match(route,/STUDIO_GITHUB_BRANCH/);
 assert.match(route,/layout\.json/);
 assert.match(route,/baseLayout/);
 assert.match(route,/PLANT_SELECTION_LAYOUT_CONFLICT/);
 assert.match(route,/createHash/);
});
test("Studio preview draft always wins over a late published-layout fetch",()=>{
 assert.match(page,/let hasStudioPreviewLayout = false/);
 assert.match(page,/hasStudioPreviewLayout = true/);
 assert.match(page,/isStudioLayoutPreview && hasStudioPreviewLayout/);
});
test("plant selection template uploads validate, decode, and retain a useful local preview",()=>{
 assert.match(editor,/uploadBusy/);
 assert.match(editor,/image\.naturalWidth/);
 assert.match(editor,/تم تحميل الصورة وحفظها في المسودة المحلية/);
 assert.match(editor,/3\*1024\*1024/);
 assert.match(route,/bytes\.length>3\*1024\*1024/);
});
test("published selection layout changes only decorative transforms and optional background",()=>{
 assert.match(page,/node\.style\.transform = "translate\("/);
 assert.match(page,/stage-loadout-backdrop-image/);
 assert.match(route,/body\.regions/);
 assert.match(route,/scaleX/);
 assert.match(route,/background/);
 assert.match(route,/previewBackground/);
});

test("plant selection editor exposes per-region visibility, locking, reset, and template deletion controls",()=>{
 assert.match(editor,/toggleRegionVisibility/);
 assert.match(editor,/toggleRegionLock/);
 assert.match(editor,/resetRegion/);
 assert.match(editor,/حذف \/ إخفاء العنصر/);
 assert.match(editor,/حذف صورة القالب من المسودة/);
 assert.match(page,/values\.visible === false/);
 assert.match(page,/node\.style\.display = values\.visible === false \? "none" : ""/);
});
test("releasing a replacement or removed plant-selection template deletes the previously managed image asset",()=>{
 assert.match(route,/removeImagePath/);
 assert.match(route,/sha:null/);
 assert.match(route,/previousBackground!==nextBackground/);
 assert.match(route,/regions\[id\]=\{x,y,scaleX,scaleY,visible,locked\}/);
});

test("plant selection template image can be moved, resized, deleted, previewed, and persisted",()=>{
 assert.match(editor,/rects\.template/);
 assert.match(editor,/pointerDown\(e,"template","move"\)/);
 assert.match(editor,/pointerDown\(e,"template","resize"\)/);
 assert.match(editor,/updateTemplate/);
 assert.match(editor,/حذف صورة القالب من المسودة/);
 assert.match(page,/layout\.template/);
 assert.match(page,/templateImage\.style\.left = x \+ "%"/);
 assert.match(page,/templateImage\.style\.width = width \+ "%"/);
 assert.match(route,/body\.template/);
 assert.match(route,/template=\{x,y,width\}/);
});


test("transparent plant-selection templates render as an overlay above the original stage background",()=>{
 assert.match(page,/const templateImage = document\.querySelector\("\.stage-loadout-template-image"\)/);
 assert.match(page,/backdrop\.src = backdrop\.dataset\.defaultSrc/);
 assert.match(page,/templateImage\.src = hasTemplate \? layout\.background : ""/);
 assert.match(page,/className="stage-loadout-template-image"/);
 assert.match(editor,/doc\.querySelector\("\.stage-loadout-template-image"\)/);
 assert.match(css,/\.stage-loadout-template-image\{[^}]*z-index:3[^}]*filter:none/s);
});


test("plant-selection GitHub sync uses bounded retries and extended request timeouts",()=>{
 assert.ok(route.includes("function githubErrorMessage(data,status)"));
 assert.ok(route.includes('const retryable=method==="GET"||(method==="POST"&&path==="/git/blobs")'));
 assert.ok(route.includes("const maxAttempts=retryable?3:1"));
 assert.ok(route.includes('method==="POST"&&path==="/git/blobs"?180_000'));
 assert.ok(route.includes('method==="GET"?20_000:45_000'));
 assert.ok(route.includes("const fetchOptions={...options};delete fetchOptions.timeoutMs"));
 assert.ok(route.includes("githubErrorMessage(data,response.status)"));
 assert.ok(route.includes('بعد "+maxAttempts+" محاولات'));
});
