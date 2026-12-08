import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/studio/fx-kit/page.js", import.meta.url), "utf8");
const standalonePage = readFileSync(new URL("../app/fx-studio/page.js", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../app/fx-studio/FxStudioWorkspace.jsx", import.meta.url), "utf8");
const frame = readFileSync(new URL("../app/studio/fx-kit/FxStudioFrame.jsx", import.meta.url), "utf8");
const studio = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
const assetPage = readFileSync(new URL("../app/studio/assets/[id]/page.js", import.meta.url), "utf8");
const editor = readFileSync(new URL("../public/fx-kit/fx_studio.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const phaserRoute = readFileSync(new URL("../app/api/fx-kit/phaser/route.js", import.meta.url), "utf8");
const atlasRoute = readFileSync(new URL("../app/api/fx-kit/sample-atlas/route.js", import.meta.url), "utf8");
const unitsData = readFileSync(new URL("../public/fx-kit/data/units.json", import.meta.url), "utf8");
const atlasData = readFileSync(new URL("../public/fx-kit/data/atlas.json", import.meta.url), "utf8");
const profilesData = readFileSync(new URL("../public/fx-kit/data/fx_profiles.json", import.meta.url), "utf8");
const sourceProfilesData = readFileSync(new URL("../game/fxkit/data/fx_profiles.json", import.meta.url), "utf8");
const atlasPreview = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
const atlasCss = readFileSync(new URL("../app/fx-studio/fx-studio-additions.css", import.meta.url), "utf8");
const fxCss = readFileSync(new URL("../app/fx-studio/fx-studio.css", import.meta.url), "utf8");

test("Studio exposes the original FX editor and links it from character assets", () => {
  assert.ok(studio.includes('href="/fx-studio"'));
  assert.ok(page.includes("redirect(\"/fx-studio\""));
  assert.ok(standalonePage.includes("FxStudioWorkspace"));
  assert.ok(workspace.includes("اختيار أو رفع الشخصية"));
  assert.ok(frame.includes('src="/fx-kit/fx_studio.html"'));
  assert.ok(frame.includes("const totalFrames = atlasFrames ? atlasFrames.length : asset.spriteSheet"));
  assert.ok(frame.includes('operation: "set-facing-direction"'));
  assert.ok(frame.includes('facing: asset.flipX ? "left" : "right"'));
  assert.ok(editor.includes("FVM_FX_FACING_CHANGE"));
  assert.ok(editor.includes("flipX: S.dir < 0"));
  assert.ok(frame.includes("frameOptions.push({ id: frameId, index, label:"));
  assert.ok(frame.includes("atlasCanvas.getContext"));
  assert.ok(assetPage.includes("/fx-studio?asset="));
  assert.ok(workspace.includes("اختيار أو رفع الشخصية"));
  assert.ok(workspace.includes("طلب اعتماد الشخصية محلياً"));
  assert.ok(!workspace.includes("releaseSubmittedKey"), "release confirmation must derive from the persisted local release request, not an undefined transient variable");
  assert.ok(workspace.includes('selected.releaseRequest?.scope === "local-release-center"'), "local release confirmation must survive a page reload");
  assert.match(workspace, /selected\.fxProfile\?\.updatedAt \|\| selected\.updatedAt/, "saved FX profile revisions must reload the live preview frame");
  assert.ok(workspace.includes("prepare-test"));
  for (const step of ["fx-step-1","fx-step-2","fx-step-3","fx-step-4","fx-step-5"]) assert.ok(workspace.includes(step), "missing numbered workflow step: " + step);
  assert.ok(workspace.includes("الحركة والمعاينة"));
  assert.ok(frame.includes("حفظ الآن"), "manual save button must be visible beside the autosave status");
  assert.ok(frame.includes("queue.flush()"), "manual save must flush pending profile changes immediately");
  assert.ok(workspace.includes("set-fx-profile") || frame.includes("set-fx-profile"));
});

test("Atlas previews contain their layout and keep the frame rail independent", () => {
  assert.ok(atlasPreview.includes('canvas.width = 420'));
  assert.ok(atlasPreview.includes('canvas.height = 300'));
  assert.ok(atlasPreview.includes('className="fx-atlas-source-image"'));
  assert.ok(atlasCss.includes('.fx-atlas-preview{'));
  assert.match(atlasCss, /\.fx-atlas-source\{[^}]*grid-template-columns:minmax\(0,1fr\)[^}]*minmax\(240px,1fr\)/);
  assert.ok(atlasCss.includes(".fx-atlas-frame-list{") && atlasCss.includes("overflow-x:auto") && atlasCss.includes("max-width:100%"));
  assert.match(atlasCss, /\.fx-atlas-source-image\{[^}]*object-fit:contain/);
  assert.match(atlasCss, /\.fx-atlas-stage\{[^}]*width:100%[^}]*height:300px[^}]*overflow:hidden/);
  assert.match(fxCss, /\.fx-standalone\{[^}]*max-width:100%[^}]*overflow-x:hidden/);
  assert.ok(atlasCss.includes("@media(max-width:1100px)") && atlasCss.includes("@media(max-width:850px)"));
});

test("the original authoring surface keeps all primary controls and profile features", () => {
  for (const id of ["unitSel", "frameSel", "framePrev", "frameNext", "timelineControls", "walkSequence", "frameDuration", "applyFrameDuration", "timelinePlay", "timelineLoop", "bAtk", "bHit", "bDie", "bFlip", "bWalk", "vel", "scl", "bReset", "bKind", "bImp", "bExp", "files"]) {
    assert.ok(editor.includes('id="' + id + '"'), "missing editor control: " + id);
  }
  for (const feature of ["dust", "smoke", "projectile", "muzzle", "localStorage", "fx_profiles.json", "FVM_FX_STUDIO_LOAD", "FVM_FX_PROFILE_CHANGE", "FVM_FX_STUDIO_READY", "chooseFrame", "FRAME_OPTIONS", "frameDurations", "frameOrder", "walkFrames", "getWalkFrames", "renderWalkSequence", "defaultDurationMs", "renderTimelineControls", "timelinePlayback"]) {
    assert.ok(editor.toLowerCase().includes(feature.toLowerCase()), "missing FX Studio feature: " + feature);
  for (const feature of ["WEAPON_PRESETS", "رجل يحمل قاذفاً", "رجل يحمل سوطاً", "رجل يحمل عصاً", "رجل معه نقيفة", "رامٍ بالقوس", "محارب بالسيف", "ساحر اللهب", "حامل درع"]) assert.ok(editor.includes(feature), "missing ready weapon/character template: " + feature);
  for (const feature of ["drawLegRig", "rigGraphics", "rig.enabled", "الهيكل العظمي للأرجل", "تفعيل رسم الأرجل المفصلية"]) assert.ok(editor.includes(feature), "missing articulated leg rig feature: " + feature);
  assert.match(editor, /g\.setPosition\(this\.body\.x, this\.body\.y\)\.setRotation\(this\.body\.rotation\)\.setScale\(this\.off\.sx, this\.off\.sy\)/, "leg rig must follow the body pose");
  assert.match(editor, /this\.mode !== "move" \|\| !this\.wasMoving \|\| this\.dead/, "leg rig must stay still while idle or not walking");
  assert.match(editor, /profile\.timeline\.walkFrames[\s\S]{0,220}: \[\]/, "walk cycle must start empty so attack/hit/death frames are not played as walking");
  }
});

test("the editor uses the app-bundled Phaser runtime, not a second Phaser 4 bundle or CDN", () => {
  assert.ok(editor.includes('/api/fx-kit/phaser'));
  assert.ok(phaserRoute.includes('node_modules", "phaser", "dist", "phaser.min.js'));
  assert.ok(!editor.includes("phaser@4.2.1"));
  assert.ok(!editor.includes("cdn.jsdelivr.net"));
  assert.ok(atlasRoute.includes("SAMPLE_ATLAS_SRC"));
  assert.ok(unitsData.includes("Froglet Bubble Popper"));
  assert.ok(atlasData.includes("u001_01_froglet_bubble_popper"));
  assert.equal(JSON.parse(profilesData).version, 1);
  assert.equal(Object.keys(JSON.parse(profilesData).profiles).length, 10);
  assert.deepEqual(JSON.parse(sourceProfilesData), JSON.parse(profilesData));
});

test("FX profiles are persisted to the authenticated Studio asset draft", () => {
  assert.ok(frame.includes('operation: "set-fx-profile"'));
  assert.ok(api.includes('operation==="set-fx-profile"'));
  assert.ok(api.includes("fxProfile:{version:1,profile:requested"));
  assert.ok(api.includes("fxProfile:asset?.fxProfile"));
  assert.ok(api.includes('"rig","timeline","projectileAttachment"'), "the FX editor's rig and timeline blocks must be accepted during automatic Atlas preview saves");
  assert.ok(editor.includes("profile.timeline.frameDurations"), "the editor timeline must remain represented in authored FX profiles");
});
