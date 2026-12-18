import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  drawStudioAtlasPreviewFrame,
  drawStudioAtlasThumbnailFrame,
  getStudioAtlasAnimationWarnings,
  getStudioAtlasPositionTimeMs,
  getStudioAtlasPreviewAnimation,
  getStudioAtlasPreviewFrame,
  normalizeStudioAtlasPreviewScale
} from "../game/studio/atlasPreview.mjs";

import { getAtlasAudioCueAtMs } from "../game/studio/atlasAudioCues.mjs";

test("Atlas audio cues support frame-based and millisecond-based timing independently", () => {
  const animation = { fps: 10, frames: [{ durationMs: 100 }, { durationMs: 250 }, { durationMs: 100 }] };
  assert.equal(getAtlasAudioCueAtMs({ state: "walk", frameIndex: 2, atMs: 0 }, { walk: animation }), 350);
  assert.equal(getAtlasAudioCueAtMs({ state: "walk", frameIndex: null, atMs: 275 }, { walk: animation }), 275);
});
const atlasEditor = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
const atlasImportEditor = readFileSync(new URL("../app/fx-studio/AtlasImportAnimationPreview.jsx", import.meta.url), "utf8");
const atlasAudioManagement = readFileSync(new URL("../app/fx-studio/AtlasAudioFileManagement.jsx", import.meta.url), "utf8");
const atlasFolderImport = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
const atlasImportCss = readFileSync(new URL("../app/studio/atlas-import/atlas-import-legacy.css", import.meta.url), "utf8");
const atlasMultitrackTimeline = readFileSync(new URL("../app/fx-studio/AtlasMultitrackTimeline.jsx", import.meta.url), "utf8");
const atlasImportPanel = readFileSync(new URL("../app/fx-studio/AtlasImportPanel.jsx", import.meta.url), "utf8");
const atlasFolderImport = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
const atlasAnimationEditor = readFileSync(new URL("../game/studio/atlasAnimationEditor.mjs", import.meta.url), "utf8");
const atlasPreview = readFileSync(new URL("../game/studio/atlasPreview.mjs", import.meta.url), "utf8");
const atlasCss = readFileSync(new URL("../app/fx-studio/fx-studio-additions.css", import.meta.url), "utf8");
const atlasTimelineCss = readFileSync(new URL("../app/fx-studio/fx-studio.css", import.meta.url), "utf8");
const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const atlasPreviewScene = readFileSync(new URL("../game/studio/atlasPreviewScene.mjs", import.meta.url), "utf8");
const atlasPreviewStage = readFileSync(new URL("../app/fx-studio/AtlasPreviewStage.jsx", import.meta.url), "utf8");
const projectileLibrary = readFileSync(new URL("../app/fx-studio/FxProjectileLibrary.jsx", import.meta.url), "utf8");
const fxWorkspace = readFileSync(new URL("../app/fx-studio/FxStudioWorkspace.jsx", import.meta.url), "utf8");
const fxFrame = readFileSync(new URL("../app/studio/fx-kit/FxStudioFrame.jsx", import.meta.url), "utf8");
const fxKit = readFileSync(new URL("../public/fx-kit/fx_studio.html", import.meta.url), "utf8");
const atlasImportPage = readFileSync(new URL("../app/studio/atlas-import/page.jsx", import.meta.url), "utf8");

test("folder import groups candidate files and renders each character preview", () => {
  assert.match(atlasFolderImport, /groupAtlasFolderFiles/);
  assert.match(atlasFolderImport, /import FxProjectileLibrary from "\.\/FxProjectileLibrary\.jsx"/);
  assert.match(atlasFolderImport, /assets=\{assets\}/);
  assert.match(atlasFolderImport, /belowFrameLibrary=\{projectileLinkSection\}/);
  assert.match(atlasFolderImport, /atlas-projectile-link-/);
  assert.match(atlasImportPanel, /<AtlasFolderImport assets=\{assets\}/);
  assert.match(atlasFolderImport, /AtlasImportAnimationPreview/);
  assert.match(atlasFolderImport, /onChange=\{scanFolder\}/);
  assert.match(atlasFolderImport, /candidates\.map\(\(candidate, index\)/);
});

test("Atlas preview selects the first idle frame and falls back to the first Atlas frame", () => {
  const frames = [{ name: "0", index: 0 }, { name: "8", index: 1 }, { name: "12", index: 2 }];
  assert.equal(getStudioAtlasPreviewFrame({
    atlasFrames: frames,
    atlasAnimations: { walk: { frames: [{ frame: "8" }] }, idle: { frames: [{ frame: "12" }] } }
  }), frames[2]);
  assert.equal(getStudioAtlasPreviewFrame({ atlasFrames: frames, atlasAnimations: {} }), frames[0]);
  assert.equal(getStudioAtlasPreviewFrame({ atlasFrames: [] }), null);
});

test("preview animation resolves numeric references and preserves duplicate order and individual timing", () => {
  const asset = {
    atlasFrames: [{ name: "stand", index: 0 }, { name: "strike", index: 1 }, { name: "recovery", index: 2 }],
    atlasFrameConfig: { fps: 12 },
    atlasAnimations: {
      victory: {
        frames: [{ frame: "recovery", durationMs: 80 }, 0, { index: 2 }],
        frameDurationsMs: [null, 40, 120],
        loop: false
      }
    }
  };
  const animation = getStudioAtlasPreviewAnimation(asset, "victory");
  assert.equal(animation.name, "victory");
  assert.deepEqual(animation.frames.map(({ frame }) => frame.name), ["recovery", "stand", "recovery"]);
  assert.deepEqual(animation.frames.map(({ durationMs }) => durationMs), [80, 40, 120]);
  assert.equal(animation.fps, 12);
  assert.equal(animation.loop, false);
});

test("animation cue time sums per-frame durations before falling back to FPS", () => {
  const clip = {
    frames: [{ frame: "a", durationMs: 80 }, { frame: "b" }, { frame: "c", durationMs: 120 }],
    frameDurationsMs: [80, 60, 120]
  };
  assert.equal(getStudioAtlasPositionTimeMs(clip, 0, 12), 0);
  assert.equal(getStudioAtlasPositionTimeMs(clip, 1, 12), 80);
  assert.equal(getStudioAtlasPositionTimeMs(clip, 2, 12), 140);
  assert.equal(getStudioAtlasPositionTimeMs(clip, 3, 12), null);
  assert.equal(getStudioAtlasPositionTimeMs({ frames: [{ frame: "a" }, { frame: "b" }] }, 1, 12), 1000 / 12);
});

test("Atlas preview scale is bounded to 50–400 percent", () => {
  assert.equal(normalizeStudioAtlasPreviewScale(0.1), 0.5);
  assert.equal(normalizeStudioAtlasPreviewScale(2.4), 2.4);
  assert.equal(normalizeStudioAtlasPreviewScale(4.5), 4);
  assert.equal(normalizeStudioAtlasPreviewScale(1.237), 1.24);
  assert.throws(() => normalizeStudioAtlasPreviewScale(Number.NaN), /finite/);
});

test("animation warnings inspect independent clips directly without global timeline or ranges", () => {
  const atlasFrames = [
    { name: "0", index: 0, width: 10, height: 12, offsetX: 0, offsetY: 0 },
    { name: "1", index: 1, width: 30, height: 12, offsetX: 12, offsetY: 0 },
    { name: "2", index: 2, width: 12, height: 12, offsetX: 0, offsetY: 0 }
  ];
  const atlasAnimations = {
    walk: { frames: [{ frame: "0" }] },
    attack: { frames: [{ frame: "2" }, { frame: "1" }] },
    hurt: { frames: [{ frame: "0" }, { frame: "1" }] },
    empty: { frames: [] }
  };
  const warnings = getStudioAtlasAnimationWarnings({
    atlasFrames,
    atlasAnimations,
    atlasCombat: { hitFrame: 2 }
  });
  assert.ok(warnings.some((warning) => warning.code === "empty-animation" && warning.animationName === "empty"));
  assert.equal(warnings.some((warning) => warning.code.includes("hit-frame")), false);
  assert.ok(warnings.some((warning) => warning.code === "transition-to-walk-difference" && warning.animationName === "attack"));
});

test("idle preview falls back to the available walk clip", () => {
  const animation = getStudioAtlasPreviewAnimation({
    atlasFrames: [{ name: "walk_01", index: 0 }],
    atlasAnimations: { walk: { frames: [0], fps: 12 } }
  }, "idle");
  assert.equal(animation.name, "walk");
  assert.equal(animation.frames.length, 1);
});

test("Canvas thumbnails align cropped frames in a shared logical box", () => {
  const calls = [];
  const context = {
    canvas: {},
    clearRect(...args) { calls.push(["clearRect", ...args]); },
    drawImage(...args) { calls.push(["drawImage", ...args]); }
  };
  const image = { naturalWidth: 100, naturalHeight: 80 };
  const frame = {
    x: 8, y: 12, width: 10, height: 14,
    logicalWidth: 24, logicalHeight: 24, offsetX: 4, offsetY: 7
  };
  assert.equal(drawStudioAtlasPreviewFrame(context, image, frame, { width: 40, height: 40 }), true);
  assert.deepEqual(calls[1], ["drawImage", image, 8, 12, 10, 14, 12, 23, 10, 14]);
});


test("Atlas library thumbnail renderer draws the first packed frame and restores rotated frames", () => {
  const calls = [];
  const context = {
    canvas: {},
    clearRect(...args) { calls.push(["clearRect", ...args]); },
    save() { calls.push(["save"]); },
    restore() { calls.push(["restore"]); },
    translate(...args) { calls.push(["translate", ...args]); },
    rotate(...args) { calls.push(["rotate", ...args]); },
    drawImage(...args) { calls.push(["drawImage", ...args]); }
  };
  const image = { naturalWidth: 128, naturalHeight: 128 };
  const firstFrame = {
    name: "idle_000", x: 10, y: 12, width: 20, height: 30, rotated: true,
    logicalWidth: 40, logicalHeight: 30, offsetX: 4, offsetY: 2
  };
  assert.equal(drawStudioAtlasThumbnailFrame(context, image, firstFrame, { width: 96, height: 96 }), true);
  assert.ok(calls.some(([name, angle]) => name === "rotate" && angle === -Math.PI / 2));
  assert.ok(calls.some(([name]) => name === "drawImage"));
  assert.equal(drawStudioAtlasThumbnailFrame(context, image, { ...firstFrame, x: 120 }, { width: 96, height: 96 }), false);
});

test("Atlas editor selects and seeks within the selected clip-local frame sequence", () => {
  assert.match(atlasEditor, /const selectedClip = animations\[animationName\] \|\| null/);
  assert.match(atlasEditor, /const currentReference = selectedClip\?\.frames\?\.\[sequencePosition\]/);
  assert.match(atlasEditor, /stepClipPosition\(event\.key === "ArrowLeft" \? -1 : 1\)/);
  assert.match(atlasEditor, /stepStudioAtlasAnimationPosition\(sequencePosition, direction, selectedLength\)/);
  assert.match(atlasEditor, /frameIndex=\{currentSequencePosition \?\? 0\}/);
  assert.doesNotMatch(atlasEditor, /buildStudioAtlasAnimationTimeline|buildStudioAtlasAnimationRanges|rebuildStudioAtlasAnimations|moveStudioAtlasTimelinePosition|timeline|ranges/);
  assert.doesNotMatch(atlasPreview, /buildStudioAtlasAnimationTimeline|buildStudioAtlasAnimationRanges|rebuildStudioAtlasAnimations|moveStudioAtlasTimelinePosition|removeStudioAtlasAnimationRange|getStudioAtlasTimelineCoverage|setStudioAtlasAnimationBoundary|splitStudioAtlasAnimationRange|snapStudioAtlasTimelinePosition/);
  assert.doesNotMatch(atlasCss, /fx-atlas-timeline|fx-atlas-range|fx-atlas-clip-lane|fx-atlas-split-name|fx-atlas-playhead|fx-atlas-coverage-status/);
  assert.match(atlasCss, /\.fx-atlas-animation-cards\{/);
  assert.match(atlasCss, /\.fx-atlas-animation-card\{/);
});

test("Atlas editor exposes independent animation cards, direct clip editing, and visual-only zoom", () => {
  assert.match(atlasEditor, /className="fx-atlas-animation-cards"/);
  assert.match(atlasEditor, /fx-atlas-animation-card/);
  assert.match(atlasEditor, /تحريك الإطار/);
  assert.doesNotMatch(atlasEditor, /تعيين hitFrame للإطار الحالي/);
  assert.match(atlasEditor, /توقيت الإصابة يُؤخذ تلقائياً من أول إطار/);
  assert.doesNotMatch(atlasMultitrackTimeline, /موضع الإصابة \(إطار attack\)|اسحب لتغيير لحظة الإصابة/);
  assert.match(atlasEditor, /event\.key === "ArrowLeft"/);
  assert.match(atlasEditor, /زووم شاشة المعاينة/);
  assert.match(atlasEditor, /previewZoom/);
  assert.match(atlasEditor, /set-facing-direction/);
  assert.match(atlasEditor, /atlasAnimations:\s*animations/);
  assert.match(atlasEditor, /operation:\s*"set-atlas-data"/);
  assert.doesNotMatch(atlasEditor, /buildStudioAtlasAnimationTimeline|buildStudioAtlasAnimationRanges/);
});

test("Atlas multitrack timeline exposes a fit-to-view control without changing animation data", () => {
  assert.match(atlasMultitrackTimeline, /ملاءمة العرض/);
  assert.match(atlasMultitrackTimeline, /timelineScrollRef\.current\?\.clientWidth/);
  assert.match(atlasMultitrackTimeline, /setZoom\(Math\.max\(0\.5, Math\.min\(3, fitScale\)\)\)/);
});

test("Atlas event marker pointer drag commits the latest pointer position", () => {
  assert.match(atlasMultitrackTimeline, /const eventDragRef = useRef\(null\)/);
  assert.match(atlasMultitrackTimeline, /eventDragRef\.current = nextDrag/);
  assert.match(atlasMultitrackTimeline, /const current = eventDragRef\.current;[\s\S]*?onEventStepTimeChange\?\.\(lane\.name, stepIndex, current\.atMs\)/);
  assert.match(atlasMultitrackTimeline, /eventDragRef\.current = null;[\s\S]*?setEventDrag\(null\)/);
});

test("Import Atlas preview restores rotated TexturePacker frames and mirrors the rendered character", () => {
  assert.match(atlasEditor, /const rotated = frame\.rotated === true/);
  assert.match(atlasEditor, /context\.rotate\(-Math\.PI \/ 2\)/);
  assert.match(atlasEditor, /sourceWidth = rotated \? frameHeight : frameWidth/);
  assert.match(atlasEditor, /offsetX \+ sourceWidth > logicalWidth/);
  assert.match(atlasEditor, /context\.translate\(canvasWidth, 0\)/);
  assert.match(atlasEditor, /context\.scale\(-1, 1\)/);
  assert.match(atlasPreviewScene, /prepareStudioAtlasPreviewSource/);
  assert.match(atlasPreviewScene, /context\.rotate\(-Math\.PI \/ 2\)/);
  assert.match(atlasPreviewScene, /this\.textures\.addCanvas\(this\.textureKey, prepared\.source\)/);
  assert.match(atlasPreviewScene, /Rotated Atlas frame .* must be normalized before Phaser registration/);
});

test("selected Atlas characters use the real animation preview and preserve original packed frame coordinates in FX Studio", () => {
  assert.match(fxWorkspace, /import AtlasAnimationPreview from "\.\/AtlasAnimationPreview\.jsx"/);
  assert.match(fxWorkspace, /selected\.atlasFormat && Array\.isArray\(selected\.atlasFrames\) && selected\.atlasFrames\.length > 0 && <AtlasAnimationPreview/);
  assert.match(atlasEditor, /getStudioAtlasPreviewFrame\(asset\)/);
  assert.match(atlasEditor, /\[asset\.previewUrl, asset\.path\]/);
  assert.match(fxFrame, /const atlasFrames = Array\.isArray\(asset\.atlasFrames\) \? asset\.atlasFrames : \[\]/);
  assert.match(fxFrame, /frame: \{ x, y, w: packedWidth, h: packedHeight \}/);
  assert.match(fxFrame, /sourceSize: \{ w: logicalWidth, h: logicalHeight \}/);
  assert.match(fxKit, /const sourceSize = atlasFrame\?\.sourceSize \|\| \{\}/);
  assert.match(fxKit, /cfg\.width = logicalWidth; cfg\.height = logicalHeight/);
});

test("Import Atlas uses the pre-timeline Phaser preview and independent animation cards", () => {
  assert.match(atlasImportEditor, /Promise\.all\(\[import\("phaser"\), import\("\.\.\/\.\.\/game\/studio\/atlasPreviewScene\.mjs"\)\]\)/);
  assert.match(atlasImportEditor, /className="fx-atlas-phaser-host(?:\s+[^"]*)?"/);
  assert.match(atlasImportEditor, /<AnimationCardsEditor/);
  assert.match(atlasImportEditor, /className="fx-atlas-frame-library"/);
  assert.doesNotMatch(atlasImportEditor, /AtlasPreviewStage|AtlasMultitrackTimeline|AtlasFrameStripEditor|fx-atlas-unified/);
  assert.match(atlasImportPanel, /<AtlasFolderImport/);
  assert.match(atlasFolderImport, /import AtlasAnimationPreview from "\.\/AtlasImportAnimationPreview\.jsx"/);
  assert.match(atlasFolderImport, /<AtlasAnimationPreview/);
});

test("Import Atlas page scopes the restored pre-timeline layout without changing FX Studio styles", () => {
  assert.match(atlasImportPage, /className="fx-standalone fx-atlas-import-page"/);
  assert.match(atlasImportPage, /atlas-import-legacy\.css/);
  assert.match(atlasImportCss, /\.fx-atlas-import-page \.fx-atlas-preview/);
  assert.match(atlasImportCss, /\.fx-atlas-import-page \.fx-atlas-frame-library/);
});

test("Atlas preview and frame library expose independent zoom sliders up to 500% without overlapping frames", () => {
  assert.match(atlasEditor, /زووم شاشة المعاينة/);
  assert.ok(atlasEditor.includes("setPreviewScale(Number(event.target.value) / 100)"));
  assert.ok(atlasImportEditor.includes("زووم المكتبة"));
  assert.ok(atlasImportEditor.includes('min="50" max="500" step="10"'));
  assert.ok(atlasImportEditor.includes("Math.min(5, Number(event.target.value) / 100)"));
  assert.ok(atlasImportEditor.includes("zoom={libraryZoom}"));
  assert.ok(atlasCss.includes("flex:0 0 calc(clamp(142px,15vw,184px) * var(--atlas-library-zoom,1))"));
  assert.ok(atlasCss.includes("overflow-x:auto;overflow-y:hidden"));
  assert.ok(atlasCss.includes("max-height:calc(132px * var(--atlas-library-zoom,1))!important"));
});

test("Atlas all-frames strip thumbnails crop transparent trim margins without changing logical preview sizing", () => {
  assert.match(atlasEditor, /cropToSprite = false/);
  assert.match(atlasEditor, /displayWidth = cropToSprite \? sourceWidth : logicalWidth/);
  assert.match(atlasEditor, /displayHeight = cropToSprite \? sourceHeight : logicalHeight/);
  assert.match(atlasEditor, /drawAtlasFrame\(canvas\.getContext\("2d"\), image, frame, canvas\.width, canvas\.height, 1, false, true\)/);
  assert.match(atlasEditor, /canvas\.width = Math\.max\(1, Math\.round\(110 \* zoom\)\)/);
});

test("Atlas main preview delegates playback, seeking, trim, and animation timing to the Phaser Runtime", () => {
  assert.match(atlasEditor, /import AtlasPreviewStage from "\.\/AtlasPreviewStage\.jsx"/);
  assert.match(atlasEditor, /<AtlasPreviewStage/);
  assert.match(atlasPreviewStage, /new Phaser\.Game/);
  assert.match(atlasPreviewStage, /scene\.setPreview/);
  assert.match(atlasPreviewStage, /game\.destroy\(true\)/);
  assert.match(atlasPreviewScene, /createStudioAtlasAnimationDefinition/);
  assert.match(atlasPreviewScene, /registerStudioTrimmedAtlasFrames/);
  assert.match(atlasPreviewScene, /this\.sprite\.anims\.timeScale/);
  assert.match(atlasPreviewScene, /this\.sprite\.anims\.setProgress/);
});

test("Import Atlas restores independent animation cards and the Atlas frame library", () => {
  assert.match(atlasImportEditor, /<AnimationCardsEditor/);
  assert.match(atlasImportEditor, /className="fx-atlas-frame-library"/);
  assert.doesNotMatch(atlasImportEditor, /<AtlasFrameStripEditor|<AtlasMultitrackTimeline|fx-atlas-unified-frame-strip/);
});

test("Import Atlas shows preview first, then animation cards containing the full frame library", () => {
  const stage = atlasImportEditor.indexOf('className={"fx-atlas-stage"');
  const cards = atlasImportEditor.indexOf("<AnimationCardsEditor", stage);
  const library = atlasImportEditor.indexOf('className="fx-atlas-frame-library"');
  assert.ok(stage >= 0 && cards > stage && library > 0);
  assert.match(atlasImportEditor, /startPlayback/);
  assert.match(atlasImportEditor, /stopPlayback/);
  assert.match(atlasImportEditor, /className="fx-atlas-player-controls"/);
});

test("Import preview publishes animation edits to the pending candidate", () => {
  assert.match(atlasImportEditor, /onAnimationsChange/);
  assert.match(atlasImportEditor, /onAnimationsChange\?\.\(next\)/);
  assert.match(atlasImportPanel, /<AtlasFolderImport/);
  assert.match(atlasFolderImport, /onAnimationsChange=\{\(animations\) => \{ if \(!selectedCharacter\) onAnimationsChange\(candidate\.key, animations\); \}\}/);
});

test("Import Atlas preview no longer inherits the later compact-stage override chain", () => {
  assert.match(atlasImportEditor, /className=\{"fx-atlas-stage" \+ \(isAtlasWorkspace \? " fx-atlas-stage--import" : ""\)\}/);
  assert.match(atlasImportCss, /\.fx-atlas-import-page \.fx-atlas-preview/);
  assert.match(atlasImportCss, /\.fx-atlas-import-page \.fx-atlas-phaser-host canvas\{display:block;width:auto!important;height:auto!important;max-width:100%;max-height:100%;aspect-ratio:16\/9;object-fit:contain\}/);
  assert.doesNotMatch(atlasImportCss, /\.fx-atlas-import-page \.fx-atlas-preview\{[^}]*max-width:\s*680px|Final Import Atlas bounds/);
});


test("Import Atlas places the complete frame library under the preview and applies inclusive per-animation frame ranges", () => {
  assert.match(atlasImportEditor, /setStudioAtlasAnimationFrameRange/);
  assert.match(atlasImportEditor, /<label>البداية \(0-based\)/);
  assert.match(atlasImportEditor, /<label>النهاية \(0-based\)/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-animation-range\{\s*display:flex!important/);
  assert.doesNotMatch(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-animation-range,[\s\S]*?display:none!important/);
  assert.match(atlasImportEditor, /تطبيق النطاق الشامل/);
  assert.match(atlasImportEditor, /importMode=\{isAtlasWorkspace\}/);
  assert.match(atlasImportEditor, /<AnimationRangesPanel animations=\{animations\} frames=\{frames\} onRange=\{/);
  assert.match(atlasImportCss, /\.fx-atlas-frame-library\{order:2/);
  assert.match(atlasImportCss, /\.fx-atlas-animation-cards\{order:3/);
  assert.match(atlasImportCss, /\.fx-atlas-library-grid\{max-height:none;overflow:visible\}/);
  assert.match(atlasImportCss, /\.fx-atlas-animation-card-settings,[\s\S]*?\.fx-atlas-animation-card-frames,[\s\S]*?\.fx-atlas-animation-card-footer\{display:none!important\}/);
  assert.match(atlasImportCss, /\.fx-atlas-preview>\.fx-atlas-readiness\{order:4\}/);
});


test("Import Atlas places compact animation ranges beside the preview and the frame library directly below game scale", () => {
  const workspace = atlasImportEditor.indexOf("fx-atlas-import-preview-workspace");
  const ranges = atlasImportEditor.indexOf("<AnimationRangesPanel", workspace);
  const stage = atlasImportEditor.indexOf("fx-atlas-import-stage-column", workspace);
  const scale = atlasImportEditor.indexOf("<AtlasGameScaleControl", ranges);
  const library = atlasImportEditor.indexOf("<AtlasFrameLibrary", scale);
  const cards = atlasImportEditor.indexOf("<AnimationCardsEditor", library);
  assert.ok(workspace >= 0 && ranges > workspace && stage > ranges);
  assert.ok(scale > ranges && stage > scale && library > scale && cards > library);
  assert.ok(atlasCss.includes(".fx-atlas-preview--import .fx-atlas-import-preview-workspace{"));
  assert.ok(atlasCss.includes("grid-template-columns:minmax(230px, min(30%, 340px)) minmax(0,1fr)"));
  assert.ok(atlasCss.includes("max-height:clamp(420px,72vh,900px)"));
  assert.ok(atlasCss.includes("grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:9px"));
});

test("Import Atlas frame library is a single horizontally scrollable row", () => {
  assert.match(atlasImportCss, /\.fx-atlas-library-grid\{[\s\S]*?display:flex;[\s\S]*?flex-flow:row nowrap;[\s\S]*?overflow-x:auto;[\s\S]*?overflow-y:hidden/);
  assert.match(atlasImportCss, /\.fx-atlas-library-item\{[\s\S]*?flex:0 0 auto/);
  assert.match(atlasImportCss, /\.fx-atlas-library-item \.fx-atlas-frame\{[\s\S]*?width:calc\(112px \* var\(--atlas-frame-zoom,1\)\)/);
});

test("Import Atlas keeps audio import controls but removes per-animation audio tracks", () => {
  assert.match(atlasAudioManagement, /إضافة واستبدال ملفات الصوت/);
  assert.match(atlasFolderImport, /<AtlasAudioFileManagement/);
  assert.match(atlasImportEditor, /onAudioFilesChange/);
  assert.doesNotMatch(atlasImportEditor, /fx-atlas-animation-audio-row/);
  assert.doesNotMatch(atlasImportEditor, /fx-atlas-animation-audio-track/);
  assert.doesNotMatch(atlasImportEditor, /audioTrackViewportRef/);
  assert.doesNotMatch(atlasImportEditor, /إطار بداية الصوت/);
  assert.doesNotMatch(atlasImportEditor, /إطار نهاية الصوت/);
});

test("Import Atlas retains the focused animation and frame preview layout without audio tracks", () => {
  assert.match(atlasImportEditor, /fx-atlas-import-animation-tabs/);
  assert.ok(atlasImportEditor.includes("filter(([name]) => !importMode || name === selectedAnimation)"));
  assert.ok(atlasCss.includes(".fx-atlas-preview--import .fx-atlas-source{"));
  assert.ok(atlasCss.includes(".fx-atlas-preview--import .fx-atlas-animation-card-frames{"));
});

test("Import Atlas exposes its preview transport and retains audio import entry point", () => {
  assert.match(atlasImportEditor, /fx-atlas-import-preview-toolbar/);
  assert.match(atlasImportEditor, /fx-atlas-import-frame-ruler/);
  assert.match(atlasAudioManagement, /إضافة واستبدال ملفات الصوت/);
  assert.match(atlasImportEditor, /إعادة تعيين/);
  assert.ok(atlasCss.includes(".fx-atlas-preview--import .fx-atlas-import-motion-heading{"));
  assert.ok(atlasCss.includes("linear-gradient(180deg,#299b58 0%,#08713c 100%)"));
});

test("Import Atlas light control surfaces always pair white fields with readable dark text", () => {
  assert.match(atlasImportCss, /fx-atlas-preview--import \.fx-atlas-controls-column\{[\s\S]*?color:#17233b!important[\s\S]*?background:#f4f7fd!important/);
  assert.match(atlasImportCss, /fx-atlas-controls-column :is\(input:not\(\[type="checkbox"\]\):not\(\[type="range"\]\),select,textarea\)[\s\S]*?color:#17233b!important[\s\S]*?background:#fff!important/);
  assert.match(atlasImportCss, /fx-atlas-animation-range input\{[\s\S]*?color:#17233b!important[\s\S]*?background:#fff!important/);
});


test("Existing Atlas character editor exposes projectile linking immediately below the full frame library", () => {
  assert.match(atlasEditor, /import FxProjectileLibrary from "\.\/FxProjectileLibrary\.jsx"/);
  const libraryStart = atlasEditor.indexOf("<AtlasFrameStripEditor");
  const libraryEnd = atlasEditor.indexOf("/>", libraryStart);
  const projectileStart = atlasEditor.indexOf('<details id="atlas-projectile-link"');
  assert.ok(libraryStart >= 0 && libraryEnd > libraryStart);
  assert.ok(projectileStart > libraryEnd);
  assert.equal(atlasEditor.slice(libraryEnd + 2, projectileStart).trim(), '{["plant", "monster"].includes(asset.type) &&');
  assert.match(atlasEditor.slice(projectileStart), /<FxProjectileLibrary asset=\{asset\} onSaved=\{\(\) => onSaved\?\.\(asset\.id\)\}/);
  assert.match(projectileLibrary, /projectileAttachment/);
  assert.match(projectileLibrary, /ProjectileTrajectoryEditor/);
  assert.match(fxWorkspace, /<AtlasAnimationPreview[\s\S]*?asset=\{selected\}[\s\S]*?onSaved=\{\(\) => refresh\(selected\.id\)\}/);
});
