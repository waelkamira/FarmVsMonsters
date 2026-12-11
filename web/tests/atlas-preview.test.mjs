import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  drawStudioAtlasPreviewFrame,
  getStudioAtlasAnimationWarnings,
  getStudioAtlasPositionTimeMs,
  getStudioAtlasPreviewAnimation,
  getStudioAtlasPreviewFrame,
  normalizeStudioAtlasPreviewScale
} from "../game/studio/atlasPreview.mjs";

const atlasEditor = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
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

test("Atlas editor selects and seeks within the selected clip-local frame sequence", () => {
  assert.match(atlasEditor, /const selectedClip = animations\[animationName\] \|\| null/);
  assert.match(atlasEditor, /const currentReference = selectedClip\?\.frames\?\.\[sequencePosition\]/);
  assert.match(atlasEditor, /stepClipPosition\(event\.key === "ArrowLeft" \? -1 : 1\)/);
  assert.match(atlasEditor, /stepStudioAtlasAnimationPosition\(sequencePosition, direction, selectedLength\)/);
  assert.match(atlasEditor, /frameIndex: currentSequencePosition \?\? 0/);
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

test("Atlas timeline supports explicit frame selection and trims clips to the selected range", () => {
  assert.match(atlasMultitrackTimeline, /تحديد إطار/);
  assert.match(atlasMultitrackTimeline, /قص الحركة إلى النطاق/);
  assert.match(atlasMultitrackTimeline, /onTrimRange\?\./);
  assert.match(atlasEditor, /function trimAnimationRange\(/);
  assert.match(atlasEditor, /onTrimRange=\{trimAnimationRange\}/);
});

test("Atlas timeline exposes editable monster event marker properties backed by monsterBehavior", () => {
  assert.match(atlasMultitrackTimeline, /خصائص علامة المؤثر/);
  assert.match(atlasMultitrackTimeline, /onEventStepChange\?\./);
  assert.match(atlasMultitrackTimeline, /listEffects\(\{ appliesTo: "monster" \}\)/);
  assert.match(atlasMultitrackTimeline, /selectedEventStep\.attackId/);
  assert.match(atlasMultitrackTimeline, /onEventStepRemove\?\./);
  assert.match(atlasTimelineCss, /\.fx-atlas-timeline-marker\.is-selected\{/);
  assert.match(atlasTimelineCss, /\.fx-atlas-event-properties input,\.fx-atlas-event-properties select\{/);
  assert.match(atlasEditor, /function updateMonsterEventStep\(/);
  assert.match(atlasEditor, /function removeMonsterEventStep\(/);
  assert.match(atlasEditor, /onEventStepChange=\{updateMonsterEventStep\}/);
  assert.match(atlasEditor, /onEventStepRemove=\{removeMonsterEventStep\}/);
});

test("Atlas event marker pointer drag commits the latest pointer position", () => {
  assert.match(atlasMultitrackTimeline, /const eventDragRef = useRef\(null\)/);
  assert.match(atlasMultitrackTimeline, /eventDragRef\.current = nextDrag/);
  assert.match(atlasMultitrackTimeline, /const current = eventDragRef\.current;[\s\S]*?onEventStepTimeChange\?\.\(lane\.name, stepIndex, current\.atMs\)/);
  assert.match(atlasMultitrackTimeline, /eventDragRef\.current = null;[\s\S]*?setEventDrag\(null\)/);
});

test("Atlas monster event marker edits have an independent bounded undo and redo history", () => {
  assert.match(atlasEditor, /const \[monsterBehaviorHistory, setMonsterBehaviorHistory\]/);
  assert.match(atlasEditor, /function commitMonsterBehavior\(/);
  assert.match(atlasEditor, /past: \[\.\.\.history\.past\.slice\(-49\), monsterBehavior\]/);
  assert.match(atlasEditor, /function undoMonsterBehaviorEdit\(/);
  assert.match(atlasEditor, /function redoMonsterBehaviorEdit\(/);
  assert.match(atlasEditor, /onUndoEvent=\{undoMonsterBehaviorEdit\}/);
  assert.match(atlasEditor, /onRedoEvent=\{redoMonsterBehaviorEdit\}/);
  assert.match(atlasMultitrackTimeline, /تراجع الحدث/);
  assert.match(atlasMultitrackTimeline, /إعادة الحدث/);
  assert.match(atlasMultitrackTimeline, /eventHistory\.past\?\.length/);
  assert.match(atlasMultitrackTimeline, /eventHistory\.future\?\.length/);
});

test("Atlas editor preserves independent animation data and removes the global timeline model", () => {
  assert.match(atlasEditor, /createStudioAtlasAnimation\(animations, key/);
  assert.match(atlasEditor, /renameStudioAtlasAnimation\(animations/);
  assert.match(atlasEditor, /deleteStudioAtlasAnimation\(animations/);
  assert.match(atlasEditor, /insertStudioAtlasAnimationFrame\(/);
  assert.match(atlasEditor, /removeStudioAtlasAnimationFrame\(/);
  assert.match(atlasEditor, /reorderStudioAtlasAnimationFrame\(/);
  assert.match(atlasEditor, /onCopy=\{copyAnimationFrame\}/);
  assert.match(atlasEditor, /onMove=\{moveAnimationFrame\}/);
  assert.match(atlasEditor, /onUndo=\{undoAnimationEdit\}/);
  assert.match(atlasEditor, /onRedo=\{redoAnimationEdit\}/);
  assert.doesNotMatch(atlasEditor, /fx-atlas-clip-lanes|beginClipLaneScrub|beginBoundaryDrag|timeline|ranges/);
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

test("Phaser Atlas preview fits the largest logical frame without changing source dimensions", () => {
  assert.match(atlasPreviewScene, /logicalWidth = Math\.max\(1, \.\.\.this\.atlasFrames\.map/);
  assert.match(atlasPreviewScene, /logicalHeight = Math\.max\(1, \.\.\.this\.atlasFrames\.map/);
  assert.match(atlasPreviewScene, /const scale = Math\.min\(300 \/ logicalWidth, 330 \/ logicalHeight\)/);
  assert.match(atlasPreviewScene, /this\.sprite\.setScale\(scale\)/);
  assert.match(atlasPreviewScene, /this\.cameras\.main\.setZoom/);
  assert.match(atlasEditor, /zoom: previewZoom/);
});

test("Import Atlas Phaser canvas scales responsively inside the actual stage without a fixed bitmap", () => {
  assert.match(atlasEditor, /parent: phaserHostRef\.current/);
  assert.match(atlasEditor, /width: previewModule\.STUDIO_ATLAS_PREVIEW_SIZE\.width/);
  assert.match(atlasEditor, /height: previewModule\.STUDIO_ATLAS_PREVIEW_SIZE\.height/);
  assert.match(atlasEditor, /scale: \{ mode: Phaser\.Scale\.FIT, autoCenter: Phaser\.Scale\.CENTER_BOTH \}/);
  assert.match(atlasCss, /\.fx-atlas-phaser-host canvas\{display:block;width:auto!important;height:auto!important;max-width:100%;max-height:100%/);
  assert.doesNotMatch(atlasEditor, /canvas\.width = 1200;\s*canvas\.height = 675;/);
});

test("Import Atlas Phaser stage sizing remains scoped to the import workflow", () => {
  assert.match(atlasEditor, /previewMode === "import" \? " fx-atlas-stage--import"/);
  assert.match(atlasEditor, /className="fx-atlas-phaser-host"/);
  assert.match(atlasImportPanel, /previewMode="import"/);
  assert.match(atlasCss, /\.fx-atlas-stage--import\{height:clamp\(420px,70vh,760px\);min-height:420px\}/);
  assert.match(atlasCss, /\.fx-atlas-stage--import \.fx-atlas-phaser-host\{min-height:390px\}/);
  assert.doesNotMatch(atlasCss, /\.fx-atlas-stage\{height:clamp\(420px,70vh,760px\)/);
});

test("Atlas preview and all extracted frames expose independent zoom sliders", () => {
  assert.match(atlasEditor, /زووم شاشة المعاينة/);
  assert.match(atlasEditor, /setPreviewScale\(Number\(event\.target\.value\) \/ 100\)/);
  assert.match(atlasEditor, /زووم المكتبة/);
  assert.match(atlasEditor, /setLibraryZoom\(Number\(event\.target\.value\) \/ 100\)/);
  assert.match(atlasEditor, /zoom=\{libraryZoom\}/);
});

test("Atlas main preview is driven by Phaser Runtime while Canvas remains limited to thumbnails", () => {
  assert.match(atlasEditor, /import\("phaser"\)/);
  assert.match(atlasEditor, /createStudioAtlasPreviewScene\(Phaser/);
  assert.match(atlasEditor, /className="fx-atlas-phaser-host"/);
  assert.match(atlasEditor, /scene\.setPreview\(/);
  assert.match(atlasEditor, /onFrame: \(name, index\)/);
  assert.match(atlasEditor, /onComplete: \(\)/);
  assert.doesNotMatch(atlasEditor, /requestAnimationFrame|cancelAnimationFrame/);
  assert.match(atlasEditor, /function FrameCanvas/);
  assert.match(atlasEditor, /drawAtlasFrame\(canvas\.getContext\("2d"\), image, frame/);
  assert.match(atlasPreviewScene, /createStudioAtlasAnimationDefinition/);
  assert.match(atlasPreviewScene, /registerStudioTrimmedAtlasFrames\(texture, this\.atlasFrames\)/);
  assert.match(atlasPreviewScene, /registerStudioAtlasPreviewFrames/);
  assert.match(atlasPreviewScene, /this\.anims\.create\(definition\)/);
  assert.match(atlasPreviewScene, /this\.sprite\.anims\.setProgress/);
  assert.match(atlasPreviewScene, /this\.sprite\.anims\.timeScale/);
  assert.match(atlasPreviewScene, /this\.cameras\.main\.setZoom/);
  assert.match(atlasPreviewScene, /this\.sprite\.setFlipX/);
  assert.match(atlasCss, /\.fx-atlas-phaser-host\{/);
  assert.match(atlasCss, /\.fx-atlas-phaser-host canvas/);
});

test("Atlas editor renders a searchable all-frame library with drag/drop, transfer controls, and undo/redo", () => {
  assert.match(atlasEditor, /className="fx-atlas-animation-cards"/);
  assert.match(atlasEditor, /className="fx-atlas-animation-card-frames"/);
  assert.match(atlasEditor, /onReorder=\{reorderAnimationFrame\}/);
  assert.match(atlasEditor, /onRemove=\{removeAnimationFrame\}/);
  assert.match(atlasEditor, /onSettings=\{updateAnimationSettings\}/);
  assert.match(atlasEditor, /onDuration=\{updateAnimationFrameDuration\}/);
  assert.match(atlasEditor, /className="fx-atlas-frame-duration"/);
  assert.match(atlasEditor, /className="fx-atlas-frame-library"/);
  assert.match(atlasEditor, /className="fx-atlas-library-grid"/);
  assert.match(atlasEditor, /type="search"/);
  assert.match(atlasEditor, /Math\.round\(libraryZoom \* 100\)/);
  assert.match(atlasEditor, /draggable/);
  assert.match(atlasEditor, /onCopy=\{copyAnimationFrame\}/);
  assert.match(atlasEditor, /onMove=\{moveAnimationFrame\}/);
  assert.match(atlasEditor, /onUndo=\{undoAnimationEdit\}/);
  assert.match(atlasEditor, /onRedo=\{redoAnimationEdit\}/);
  assert.match(atlasEditor, /recordStudioAtlasAnimationHistory/);
  assert.match(atlasEditor, /undoStudioAtlasAnimationHistory/);
  assert.match(atlasEditor, /redoStudioAtlasAnimationHistory/);
  assert.doesNotMatch(atlasEditor, /fx-atlas-unused-frames|fx-atlas-all-frames-heading|framesZoom/);
  assert.match(atlasCss, /\.fx-atlas-frame-library\{/);
  assert.match(atlasCss, /\.fx-atlas-library-grid\{/);
  assert.match(atlasCss, /\.fx-atlas-drop-hint\{/);
  assert.match(atlasCss, /\.fx-atlas-history-controls\{/);
  assert.match(atlasCss, /@media\(max-width:760px\)/);
});

test("Atlas import preview exposes explicit animation suggestions and separates readiness warnings from blocking errors", () => {
  assert.match(atlasEditor, /getStudioAtlasAnimationSuggestions\(frames, animations\)/);
  assert.match(atlasEditor, /inspectStudioAtlasAnimationReadiness\(frames, animations, \{ sourceWarnings \}\)/);
  assert.match(atlasEditor, /اقتراحات تلقائية قابلة للمراجعة/);
  assert.match(atlasEditor, /إنشاء بطاقة من الاقتراح/);
  assert.match(atlasEditor, /أخطاء تمنع الحفظ/);
  assert.match(atlasEditor, /تحذيرات مراجعة غير مانعة/);
  assert.match(atlasImportPanel, /sourceWarnings=\{validation\.parsed\.warnings \|\| \[\]\}/);
  assert.match(atlasFolderImport, /sourceWarnings=\{candidate\.validation\.parsed\.warnings \|\| \[\]\}/);
  assert.match(atlasImportPanel, /onAnimationsChange=\{setEditedAnimations\}/);
  assert.match(atlasImportPanel, /animationDraftEdited: editedAnimations !== null/);
  assert.match(atlasEditor, /onApplySuggestion=\{\(suggestion\) => addAnimation\(suggestion\.name, suggestion\.frames\)\}/);
  assert.match(atlasFolderImport, /onAnimationsChange=\{\(animations\) => onAnimationsChange\(candidate\.key, animations\)\}/);
  assert.match(atlasAnimationEditor, /لم يُستخدم ترتيب الإطارات داخل صورة Atlas كدليل/);
  assert.match(atlasCss, /\.fx-atlas-animation-suggestions/);
  assert.match(atlasCss, /\.fx-atlas-readiness/);
});


test("Atlas frame strip sits immediately below the preview and playback supports repeat and reliable restart", () => {
  const stage = atlasEditor.indexOf('className={"fx-atlas-stage"');
  const strip = atlasEditor.indexOf("<AtlasFrameStripEditor");
  const controls = atlasEditor.indexOf('className="fx-atlas-controls-column"');
  assert.ok(stage >= 0 && strip > stage && controls > strip);
  assert.match(atlasEditor, /className="fx-atlas-repeat-control"/);
  assert.match(atlasEditor, /checked=\{repeatPlayback\}/);
  assert.match(atlasEditor, /playbackCompletedRef\.current/);
  assert.match(atlasPreviewScene, /repeat = false/);
  assert.match(atlasPreviewScene, /repeatCounter = repeat \? -1 : 0/);
});
