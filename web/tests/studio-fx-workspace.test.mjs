import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/studio/fx-kit/page.js", import.meta.url), "utf8");
const standalonePage = readFileSync(new URL("../app/fx-studio/page.js", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../app/fx-studio/FxStudioWorkspace.jsx", import.meta.url), "utf8");
const frame = readFileSync(new URL("../app/studio/fx-kit/FxStudioFrame.jsx", import.meta.url), "utf8");
const studio = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
const navigation = readFileSync(new URL("../app/studio/StudioNavigation.jsx", import.meta.url), "utf8");
const assetPage = readFileSync(new URL("../app/studio/assets/[id]/page.js", import.meta.url), "utf8");
const editor = readFileSync(new URL("../public/fx-kit/fx_studio.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const phaserRoute = readFileSync(new URL("../app/api/fx-kit/phaser/route.js", import.meta.url), "utf8");
const atlasRoute = readFileSync(new URL("../app/api/fx-kit/sample-atlas/route.js", import.meta.url), "utf8");
const unitsData = readFileSync(new URL("../public/fx-kit/data/units.json", import.meta.url), "utf8");
const atlasData = readFileSync(new URL("../public/fx-kit/data/atlas.json", import.meta.url), "utf8");
const profilesData = readFileSync(new URL("../public/fx-kit/data/fx_profiles.json", import.meta.url), "utf8");
const sourceProfilesData = readFileSync(new URL("../game/fxkit/data/fx_profiles.json", import.meta.url), "utf8");

test("Studio exposes the original FX editor and links it from character assets", () => {
  assert.ok(navigation.includes('href: "/fx-studio"'));
  assert.ok(page.includes("redirect(\"/fx-studio\""));
  assert.ok(standalonePage.includes("FxStudioWorkspace"));
  assert.ok(workspace.includes("اختيار أو رفع الشخصية"));
  assert.ok(frame.includes('src="/fx-kit/fx_studio.html"'));
  assert.ok(frame.includes('data.type === "FVM_FX_STUDIO_RESIZE"'), "the host must resize the iframe to the editor full document height");
  assert.ok(editor.includes('type: "FVM_FX_STUDIO_RESIZE"'), "the embedded editor must report its full content height");
  assert.ok(editor.includes("new ResizeObserver(scheduleReport)"), "the host height must track dynamic editor content");
  assert.ok(editor.includes("#panel{background:var(--card);border:1px solid var(--line);border-radius:12px;min-width:0;overflow:visible}"), "the editor controls must not create a nested vertical scrollbar");
  assert.ok(frame.includes("const totalFrames = usesAtlasFrames"));
  assert.ok(frame.includes("import { getStudioAtlasPreviewFrame } from \"../../../game/studio/atlasPreview.mjs\""));
  assert.ok(frame.includes("const preferredAtlasFrame = usesAtlasFrames ? getStudioAtlasPreviewFrame(asset) : null"));
  assert.ok(frame.includes("frameOptions[initialAtlasFrameIndex]?.id || frameOptions[0].id"));
  assert.ok(frame.includes("const atlasFrames = Array.isArray(asset.atlasFrames)"));
  assert.ok(frame.includes("frame: { x, y, w: packedWidth, h: packedHeight }"));
  assert.ok(frame.includes("sourceSize: { w: logicalWidth, h: logicalHeight }"));
  assert.ok(workspace.includes("import AtlasAnimationPreview from \"./AtlasAnimationPreview.jsx\""));
  assert.ok(workspace.includes("selected.atlasFormat && Array.isArray(selected.atlasFrames)"));
  assert.ok(frame.includes('operation: "set-facing-direction"'));
  assert.ok(frame.includes('facing: asset.flipX ? "left" : "right"'));
  assert.ok(editor.includes("FVM_FX_FACING_CHANGE"));
  assert.ok(editor.includes("const sourceSize = atlasFrame?.sourceSize || {}"));
  assert.ok(editor.includes("cfg.width = logicalWidth; cfg.height = logicalHeight"));
  assert.ok(editor.includes("const atlasFrame = ATLAS_JSON?.frames?.[activeFrame.id]"));
  assert.ok(editor.includes("unit.cfg.width = Number(sourceSize.w ?? sourceSize.width) || rect?.w || unit.cfg.width"));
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
  for (const step of ["fx-step-1","fx-step-2","fx-step-3"]) assert.ok(workspace.includes(step), "missing numbered workflow step: " + step);
  assert.ok(workspace.includes("الحركة والمعاينة"));
  assert.ok(frame.includes("حفظ الآن"), "manual save button must be visible beside the autosave status");
  assert.ok(frame.includes("queue.flush()"), "manual save must flush pending profile changes immediately");
  assert.ok(workspace.includes("set-fx-profile") || frame.includes("set-fx-profile"));
});

test("the original authoring surface keeps all primary controls and profile features", () => {
  for (const id of ["unitSel", "frameSel", "framePrev", "frameNext", "timelineControls", "frameDuration", "applyFrameDuration", "timelinePlay", "timelineLoop", "bAtk", "bHit", "bDie", "bFlip", "bWalk", "vel", "scl", "bReset", "bKind", "bImp", "bExp", "files"]) {
    assert.ok(editor.includes('id="' + id + '"'), "missing editor control: " + id);
  }
  assert.ok(!editor.includes('id="walkSequence"'), "walk-frame selection UI must be removed");
  assert.ok(!editor.includes("حدد الإطارات التي تحتوي على خطوات المشي فقط"), "walk-frame instructions must be removed");
  assert.ok(!workspace.includes("FxProjectileLibrary"), "reusable projectile library must be removed from FX Studio");
  assert.ok(!workspace.includes("EffectPicker"), "character image/audio effect picker must be removed from FX Studio");
  assert.ok(!workspace.includes("TypeSpecificAuthoring"), "type-specific authoring panels must be removed from FX Studio");
  assert.ok(!workspace.includes("/fx-studio/rig"), "FX Studio must not link to the Rig editor");
  assert.ok(!workspace.includes("حالات حركة الشخصية"), "character movement states panel must be removed");
  assert.ok(!workspace.includes("أحداث وسلوك الهجوم"), "monster attack behavior panel must be removed");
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
});
