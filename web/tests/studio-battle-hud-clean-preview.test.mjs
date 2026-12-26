import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const editor=readFileSync(new URL("../app/studio/battle-hud/BattleHudEditor.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../app/studio/battle-hud/battle-hud-editor.css",import.meta.url),"utf8");
test("battle HUD editor offers a clean preview without selection handles",()=>{
 assert.match(editor,/معاينة بدون علامات التحرير/);
 assert.match(editor,/previewMode\?" bh-live-battle-interactive"/);
 assert.match(editor,/!previewMode&&!battleTestMode&&<div className="bh-editor-hit-layer"[\s\S]*?doc\.elements\.filter\(e=>e\.visible\)/);
 assert.match(editor,/selected===e\.id&&!e\.locked&&e\.id!==PLANT_CONTAINER_ID&&<i className="bh-resize-handle"/);
 assert.doesNotMatch(editor,/bh-preview-mode/);
});
test("the editor shows the live game instead of a symbolic battlefield guide",()=>{
 assert.match(editor,/className=\{"bh-live-battle"/);
 assert.doesNotMatch(editor,/bh-battlefield-guide|مساحة المعركة · حدود إرشادية فقط/);
 assert.match(css,/\.bh-object\.bh-hit-target/);
 assert.match(css,/\.bh-canvas>\.bh-live-battle:not\(\.bh-live-battle-interactive\):not\(\.bh-live-battle-test-mode\)\{pointer-events:none!important;\}/);
 assert.match(css,/\.bh-live-battle\.bh-live-battle-interactive\{pointer-events:auto\}/);
 assert.match(css,/\.bh-live-battle\.bh-live-battle-test-mode\{pointer-events:auto\}/);
 assert.doesNotMatch(css,/\.bh-canvas>\.bh-live-battle\{[^}]*pointer-events:none!important/);
});

test("clean preview opens and closes the real settings and audio controls inside the editor",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/actual settings menu must open inside the editor/);
 assert.match(script,/actual settings menu must close again inside the editor/);
 assert.match(script,/real pause\/settings scene must open inside the editor preview/);
 assert.match(script,/audio settings must expose working volume controls/);
 assert.match(script,/real audio settings must change the temporary music volume in Studio playtest/);
 assert.match(script,/audio settings BACK control must return to the pause menu/);
 assert.match(script,/real pause menu RESUME control must return to the live battle/);
});

test("stage switching validates both the unconfigured state and return to the real configured stage",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/unconfigured stage must not display a fake or permanently loading Phaser scene/);
 assert.match(script,/returning to Stage 1 must restore exactly one real Phaser iframe/);
 assert.match(script,/stage-1-live-phaser-editor-after-stage-switch\.png/);
});

test("browser integration fails on HTTP errors or failed network requests",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/assert\.deepEqual\(httpErrors, \[\]/);
 assert.match(script,/assert\.deepEqual\(requestFailures, \[\]/);
});

test("obsolete symbolic HUD placeholders and fallback artwork styles are removed",()=>{
 assert.doesNotMatch(css,/bh-backdrop:before|bh-plant-card-art|bh-farmer-preview|bh-battlefield-guide|bh-guide-label/);
 assert.match(css,/\.bh-properties input[^}]*width:100%/);
 assert.match(css,/\.bh-number-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
});

test("browser network regression ignores only aborted Phaser iframe navigations caused by stage switching",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/failure === "net::ERR_ABORTED" && request\.isNavigationRequest\(\)/);
 assert.match(script,/url\.pathname === "\/game" && url\.searchParams\.has\("stage"\)/);
 assert.match(script,/if \(expectedStageSwitch\) expectedStageNavigationAborts\.push\(record\);/);
 assert.match(script,/else requestFailures\.push\(record\);/);
});

test("returning to a configured stage waits for every real plant texture before accepting the preview",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/cards\.length === 4 && cards\.every\(card => card\.plantTextureKey && card\.plantArtworkVisible\)/);
 assert.match(script,/visible plant artwork and costs without card-name labels/);
});

test("stage round-trip validates real farmer, plant art, plant artwork, and live HUD values",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/real farmer sprite/);
 assert.match(script,/visible plant artwork and costs without card-name labels/);
 assert.match(script,/all live HUD counter labels and values/);
});

test("visual screenshots wait for the Phaser paint and reset the editor viewport to the top",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/Wait for the iframe renderer to paint the restored objects before capturing pixels/);
 assert.match(script,/await page\.locator\("\.bh-live-battle"\)\.contentFrame\(\)\.locator\("canvas"\)\.evaluate\(node =>/);
 assert.match(script,/await page\.waitForTimeout\(500\);\n  await page\.evaluate\(\(\) => window\.scrollTo\(0, 0\)\);/);
});

test("saved HUD geometry is compared at a stable top-of-page viewport after reload",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 const measurement=script.indexOf("const afterResize = await pumpkinHandle.boundingBox()");
 const scrollReset=script.lastIndexOf("window.scrollTo(0, 0)",measurement);
 assert.ok(scrollReset >= 0 && scrollReset < measurement, "reset scroll before measuring the geometry that is compared after reload");
});

test("stage restoration diagnostics include real texture dimensions and a completed Phaser paint",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/sourceWidth: source\?\.naturalWidth/);
 assert.match(script,/sourceWidth: scene\.cavemanVisual/);
 assert.match(script,/requestAnimationFrame\(\(\) => requestAnimationFrame\(resolve\)\)/);
});

test("stage round-trip captures the actual Phaser canvas separately from the editor page",()=>{
 const script=readFileSync(new URL("../scripts/test-battle-hud-live-preview.mjs",import.meta.url),"utf8");
 assert.match(script,/stage-1-live-phaser-editor-after-stage-switch-canvas\.png/);
 assert.match(script,/\.bh-live-battle"\)\.contentFrame\(\)\.locator\("canvas"\)\.screenshot/);
});

test("selected and hovered HUD elements use outline-only overlays without obscuring live artwork",()=>{
 assert.match(css,/\.bh-editor \.bh-object\.bh-hit-target,[\s\S]*?-webkit-backdrop-filter:none!important;[\s\S]*?backdrop-filter:none!important;[\s\S]*?-webkit-filter:none!important;[\s\S]*?filter:none!important;/);

 assert.match(css,/\.bh-object\.bh-hit-target:hover\{[^}]*background:transparent!important;box-shadow:none!important/);
 assert.match(css,/\.bh-object\.bh-hit-target\.selected\{[^}]*background:transparent!important;box-shadow:none!important;filter:none!important;backdrop-filter:none!important/);
 assert.match(css,/\.bh-object\.bh-hit-target\.selected\{[^}]*background:transparent!important;box-shadow:none!important/);
 assert.match(editor,/!previewMode&&!battleTestMode&&<div className="bh-editor-hit-layer"[\s\S]*?doc\.elements\.filter\(e=>e\.visible\)/);
});
