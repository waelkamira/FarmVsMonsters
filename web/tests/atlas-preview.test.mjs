import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { drawStudioAtlasPreviewFrame as drawStudioAtlasCanvasFrame } from "../game/studio/atlasPreviewRenderer.mjs";
import {
  drawStudioAtlasPreviewFrame,
  drawStudioAtlasThumbnailFrame,
  getStudioAtlasAnimationWarnings,
  getStudioAtlasPositionTimeMs,
  getStudioAtlasPreviewAnimation,
  getStudioAtlasPreviewFrame,
  normalizeStudioAtlasPreviewScale
} from "../game/studio/atlasPreview.mjs";

const atlasEditor = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
const atlasCanvasPreview = readFileSync(new URL("../app/fx-studio/AtlasPreviewCanvas.jsx", import.meta.url), "utf8");
const atlasCanvasRenderer = readFileSync(new URL("../game/studio/atlasPreviewRenderer.mjs", import.meta.url), "utf8");
const atlasMultitrackTimeline = readFileSync(new URL("../app/fx-studio/AtlasMultitrackTimeline.jsx", import.meta.url), "utf8");
const atlasImportPanel = readFileSync(new URL("../app/fx-studio/AtlasImportPanel.jsx", import.meta.url), "utf8");
const atlasFolderImport = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
const atlasAnimationEditor = readFileSync(new URL("../game/studio/atlasAnimationEditor.mjs", import.meta.url), "utf8");
const atlasPreview = readFileSync(new URL("../game/studio/atlasPreview.mjs", import.meta.url), "utf8");
const atlasCss = readFileSync(new URL("../app/fx-studio/fx-studio-additions.css", import.meta.url), "utf8");
const atlasTimelineCss = readFileSync(new URL("../app/fx-studio/fx-studio.css", import.meta.url), "utf8");
const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const atlasPreviewScene = readFileSync(new URL("../game/studio/atlasPreviewScene.mjs", import.meta.url), "utf8");
const fxWorkspace = readFileSync(new URL("../app/fx-studio/FxStudioWorkspace.jsx", import.meta.url), "utf8");
const fxFrame = readFileSync(new URL("../app/studio/fx-kit/FxStudioFrame.jsx", import.meta.url), "utf8");
const fxKit = readFileSync(new URL("../public/fx-kit/fx_studio.html", import.meta.url), "utf8");
const atlasImportPage = readFileSync(new URL("../app/studio/atlas-import/page.jsx", import.meta.url), "utf8");

test("folder import validates progressively and limits rendered candidate cards", () => {
  assert.match(atlasFolderImport, /setScanProgress\(\{ completed, total: inspected\.length \}\)/);
  assert.match(atlasFolderImport, /const visibleCandidates = candidates\.slice\(0, visibleCount\)/);
  assert.match(atlasFolderImport, /visibleCandidates\.map\(\(candidate\)/);
  assert.match(atlasFolderImport, /setVisibleCount\(\(count\) => Math\.min\(count \+ 12, candidates\.length\)\)/);
  assert.match(atlasFolderImport, /disabled=\{disabled\} onChange=\{scanFolder\}/);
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
  assert.ok(warnings.some((warning) => warning.code === "hit-frame-out-of-range" && warning.frameCount === 2));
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
  assert.match(atlasEditor, /تعيين hitFrame للإطار الحالي/);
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

test("Canvas Atlas preview fits each logical frame inside its measured viewport", () => {
  assert.match(atlasCanvasRenderer, /fitWidth = Number\(options\.fitBounds\?\.width\)/);
  assert.match(atlasCanvasRenderer, /fitHeight = Number\(options\.fitBounds\?\.height\)/);
  assert.match(atlasCanvasRenderer, /fit = Math\.min\(\(width \* 0\.72\) \/ fitWidth, \(height \* 0\.76\) \/ fitHeight\)/);
  assert.match(atlasCanvasRenderer, /logicalWidth = Number\(frame\?\.logicalWidth/);
  assert.match(atlasCanvasRenderer, /offsetX/);
  assert.match(atlasCanvasRenderer, /rotated/);
  assert.match(atlasCanvasRenderer, /options\.zoom/);
  assert.match(atlasEditor, /<AtlasPreviewCanvas/);
});

test("Import Atlas preview uses a responsive canvas viewport without a forced aspect ratio", () => {
  assert.match(atlasEditor, /<AtlasPreviewCanvas/);
  assert.doesNotMatch(atlasEditor, /import\("phaser"\)|createStudioAtlasPreviewScene/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-stage--import\{height:280px;min-height:240px;max-height:280px/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-source\{grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(atlasCss, /\.fx-atlas-stage \.fx-atlas-preview-canvas\{display:block!important;width:100%!important;height:100%!important/);
  assert.match(atlasCss, /aspect-ratio:auto!important/);
});

test("Import Atlas preview stays inside a bounded page and compact canvas stage", () => {
  assert.match(atlasImportPage, /className="fx-standalone fx-atlas-import-page"/);
  assert.match(atlasCss, /\.fx-atlas-import-page\{box-sizing:border-box;width:100%;max-width:1120px;margin-inline:auto;overflow-x:clip\}/);
  assert.match(atlasEditor, /fx-atlas-preview--import/);
  assert.match(atlasEditor, /previewMode === "import" \? " fx-atlas-stage--import"/);
  assert.match(atlasEditor, /<AtlasPreviewCanvas/);
  assert.match(atlasImportPanel, /previewMode="import"/);
  assert.match(atlasCss, /\.fx-atlas-preview--import\{box-sizing:border-box;width:100%;max-width:760px;min-width:0;margin:8px auto;padding:8px;overflow:hidden\}/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-stage--import\{height:280px;min-height:240px;max-height:280px/);
  assert.match(atlasCss, /\.fx-atlas-preview--import \.fx-atlas-stage--import \.fx-atlas-preview-canvas/);
  assert.doesNotMatch(atlasEditor, /phaserHostRef|phaserSceneRef|phaserReady|phaserError/);
});

test("Atlas preview and all extracted frames expose independent zoom sliders", () => {
  assert.match(atlasEditor, /زووم شاشة المعاينة/);
  assert.match(atlasEditor, /setPreviewScale\(Number\(event\.target\.value\) \/ 100\)/);
  assert.match(atlasEditor, /زووم المكتبة/);
  assert.match(atlasEditor, /setLibraryZoom\(Number\(event\.target\.value\) \/ 100\)/);
  assert.match(atlasEditor, /zoom=\{libraryZoom\}/);
});

test("Atlas all-frames strip thumbnails crop transparent trim margins without changing logical preview sizing", () => {
  assert.match(atlasEditor, /cropToSprite = false/);
  assert.match(atlasEditor, /displayWidth = cropToSprite \? sourceWidth : logicalWidth/);
  assert.match(atlasEditor, /displayHeight = cropToSprite \? sourceHeight : logicalHeight/);
  assert.match(atlasEditor, /drawAtlasFrame\(canvas\.getContext\("2d"\), image, frame, canvas\.width, canvas\.height, 1, false, true\)/);
  assert.match(atlasEditor, /canvas\.width = Math\.max\(1, Math\.round\(110 \* zoom\)\)/);
});

test("Atlas main preview uses an isolated Canvas renderer with a stable playback clock", () => {
  assert.match(atlasEditor, /import AtlasPreviewCanvas from "\.\/AtlasPreviewCanvas\.jsx"/);
  assert.match(atlasEditor, /<AtlasPreviewCanvas/);
  assert.match(atlasCanvasPreview, /ResizeObserver/);
  assert.match(atlasCanvasPreview, /requestAnimationFrame/);
  assert.match(atlasCanvasPreview, /cancelAnimationFrame/);
  assert.match(atlasCanvasPreview, /frameDuration\(clip, reference, position, current\.speed\)/);
  assert.match(atlasCanvasPreview, /current\.onComplete\?\.\(\)/);
  assert.doesNotMatch(atlasCanvasPreview, /import\("phaser"\)|Phaser\.Game/);
  assert.match(atlasCanvasRenderer, /context\.drawImage/);
  assert.match(atlasCanvasRenderer, /context\.rotate\(-Math\.PI \/ 2\)/);
  assert.match(atlasCanvasRenderer, /context\.setTransform\(1, 0, 0, 1, 0, 0\)/);
});

test("Import Atlas keeps the unified frame strip while hiding the removed legacy editors", () => {
  assert.doesNotMatch(atlasEditor, /<AtlasMultitrackTimeline/);
  assert.doesNotMatch(atlasEditor, /<AnimationCardsEditor/);
  assert.match(atlasEditor, /<AtlasFrameStripEditor/);
  assert.match(atlasEditor, /onSetFrameRange=\{applyAnimationFrameRange\}/);
});

test("Atlas frame strip sits immediately below the preview and playback supports repeat and reliable restart", () => {
  const stage = atlasEditor.indexOf('className={"fx-atlas-stage"');
  const strip = atlasEditor.indexOf("<AtlasFrameStripEditor");
  const controls = atlasEditor.indexOf('className="fx-atlas-controls-column"');
  assert.ok(stage >= 0 && strip > stage && controls > strip);
  assert.match(atlasEditor, /className="fx-atlas-repeat-control"/);
  assert.match(atlasEditor, /checked=\{repeatPlayback\}/);
  assert.match(atlasEditor, /playbackCompletedRef\.current/);
  assert.match(atlasPreviewScene, /repeat, speed = 1/);
  assert.match(atlasPreviewScene, /const shouldRepeat = repeat == null \? clip\.loop === true : Boolean\(repeat\)/);
  assert.match(atlasPreviewScene, /setRepeat\(shouldRepeat \? -1 : 0\)/);
  assert.match(atlasPreviewScene, /if \(this\.sprite\.anims\.isPaused\) this\.sprite\.anims\.resume\(\);[\s\S]*?if \(!this\.sprite\.anims\.isPlaying\) this\.sprite\.play\(key\)/);
});
test("import preview save commits to the reviewed draft without PATCHing a not-yet-created asset", () => {
  const importSave = atlasEditor.indexOf('if (previewMode === "import")');
  const networkSave = atlasEditor.indexOf('method: "PATCH"', importSave);
  assert.ok(importSave >= 0, "import mode must have a local draft-save path");
  assert.ok(atlasEditor.indexOf("onAnimationsChange?.(JSON.parse(JSON.stringify(animations)))", importSave) < networkSave,
    "import preview must update the candidate before any network PATCH path");
  assert.ok(atlasEditor.indexOf("return;", importSave) < networkSave,
    "import preview save must return before the registry PATCH path");
});

test("Canvas Atlas preview draws trimmed frames centered in a viewport without changing source geometry", () => {
  const calls = [];
  const context = {
    save() { calls.push(["save"]); }, restore() { calls.push(["restore"]); },
    setTransform(...args) { calls.push(["setTransform", ...args]); },
    fillRect(...args) { calls.push(["fillRect", ...args]); },
    beginPath() {}, ellipse(...args) { calls.push(["ellipse", ...args]); }, fill() {},
    drawImage(...args) { calls.push(["drawImage", ...args]); },
    translate(...args) { calls.push(["translate", ...args]); },
    scale(...args) { calls.push(["scale", ...args]); },
    rotate(...args) { calls.push(["rotate", ...args]); }
  };
  const image = { naturalWidth: 512, naturalHeight: 256 };
  const frame = { x: 10, y: 20, width: 40, height: 60, logicalWidth: 100, logicalHeight: 120, offsetX: 20, offsetY: 15 };
  assert.equal(drawStudioAtlasCanvasFrame(context, image, frame, { width: 760, height: 280 }), true);
  const draw = calls.find(([name]) => name === "drawImage");
  assert.deepEqual(draw.slice(1, 6), [image, 10, 20, 40, 60]);
  assert.ok(Math.abs(draw[6] - 326.8) < 0.2);
  assert.ok(Math.abs(draw[7] - 43.4) < 0.2);
  assert.ok(calls.some(([name]) => name === "setTransform"));
});

test("Canvas Atlas preview restores rotated packed frames and rejects out-of-bounds metadata", () => {
  const calls = [];
  const context = {
    save() {}, restore() {}, setTransform() {}, fillRect() {}, beginPath() {}, ellipse() {}, fill() {},
    drawImage(...args) { calls.push(["drawImage", ...args]); },
    translate(...args) { calls.push(["translate", ...args]); },
    scale() {}, rotate(...args) { calls.push(["rotate", ...args]); }
  };
  const image = { naturalWidth: 128, naturalHeight: 128 };
  const frame = { x: 8, y: 12, width: 20, height: 30, rotated: true, logicalWidth: 30, logicalHeight: 20 };
  assert.equal(drawStudioAtlasCanvasFrame(context, image, frame, { width: 400, height: 240 }), true);
  assert.ok(calls.some(([name, angle]) => name === "rotate" && angle === -Math.PI / 2));
  const fit = Math.min((400 * 0.72) / 30, (240 * 0.76) / 20);
  const scale = fit;
  const expectedLeft = (400 - 30 * scale) / 2;
  const expectedTop = 240 * 0.82 - 20 * scale;
  const transform = calls.find(([name]) => name === "translate");
  assert.ok(Math.abs(transform[1] - (expectedLeft + 30 * scale)) < 0.2);
  assert.ok(Math.abs(transform[2] - expectedTop) < 0.2);
  assert.throws(() => drawStudioAtlasCanvasFrame(context, image, { ...frame, x: 120 }, { width: 400, height: 240 }), /source image bounds/);
});

test("Canvas Atlas preview keeps a stable character scale across frames with different logical dimensions", () => {
  const makeContext = (calls) => ({
    save() {}, restore() {}, setTransform() {}, fillRect() {}, beginPath() {}, ellipse() {}, fill() {},
    drawImage(...args) { calls.push(args); }, translate() {}, scale() {}, rotate() {}
  });
  const image = { naturalWidth: 512, naturalHeight: 256 };
  const bounds = { width: 200, height: 160 };
  const firstCalls = [];
  const secondCalls = [];
  drawStudioAtlasCanvasFrame(makeContext(firstCalls), image,
    { x: 0, y: 0, width: 40, height: 60, logicalWidth: 100, logicalHeight: 120 },
    { width: 760, height: 280 }, { fitBounds: bounds });
  drawStudioAtlasCanvasFrame(makeContext(secondCalls), image,
    { x: 50, y: 0, width: 30, height: 30, logicalWidth: 80, logicalHeight: 90 },
    { width: 760, height: 280 }, { fitBounds: bounds });
  const firstScale = firstCalls[0][7] / 40;
  const secondScale = secondCalls[0][7] / 30;
  assert.ok(Math.abs(firstScale - secondScale) < 0.0001);
  assert.match(atlasCanvasPreview, /getLogicalBounds\(frames\)/);
  assert.match(atlasCanvasPreview, /fitBounds: current\.fitBounds/);
});


test("Import Atlas preview has hard component-level bounds after legacy Studio CSS", () => {
  assert.match(atlasEditor, /maxWidth: "680px"/);
  assert.match(atlasEditor, /height: "180px", minHeight: "180px", maxHeight: "180px"/);
  const hardBounds = atlasCss.lastIndexOf("/* Final Import Atlas bounds: override every legacy workspace sizing rule. */");
  assert.ok(hardBounds >= 0, "final Import Atlas bounds must follow legacy sizing rules");
  const finalRules = atlasCss.slice(hardBounds);
  assert.match(finalRules, /max-width:680px!important/);
  assert.match(finalRules, /height:180px!important/);
  assert.match(finalRules, /max-height:180px!important/);
  assert.match(finalRules, /grid-template-rows:auto 180px auto!important/);
  assert.match(finalRules, /@media\(max-width:700px\)[\s\S]*?height:160px!important/);
});
