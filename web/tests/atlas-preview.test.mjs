import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildStudioAtlasAnimationRanges,
  buildStudioAtlasAnimationTimeline,
  drawStudioAtlasPreviewFrame,
  getStudioAtlasAnimationWarnings,
  getStudioAtlasTimelineCoverage,
  getStudioAtlasPositionTimeMs,
  getStudioAtlasPreviewAnimation,
  getStudioAtlasPreviewFrame,
  getUnusedStudioAtlasFrames,
  moveStudioAtlasTimelinePosition,
  normalizeStudioAtlasPreviewScale,
  rebuildStudioAtlasAnimations,
  removeStudioAtlasAnimationRange,
  setStudioAtlasAnimationBoundary,
  snapStudioAtlasTimelinePosition,
  splitStudioAtlasAnimationRange
} from "../game/studio/atlasPreview.mjs";

const atlasEditor = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
const atlasImportPanel = readFileSync(new URL("../app/fx-studio/AtlasImportPanel.jsx", import.meta.url), "utf8");
const atlasFolderImport = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
const atlasAnimationEditor = readFileSync(new URL("../game/studio/atlasAnimationEditor.mjs", import.meta.url), "utf8");
const atlasCss = readFileSync(new URL("../app/fx-studio/fx-studio-additions.css", import.meta.url), "utf8");
const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const atlasPreviewScene = readFileSync(new URL("../game/studio/atlasPreviewScene.mjs", import.meta.url), "utf8");

test("atlas monster preview chooses the first idle animation frame and falls back to the first atlas frame", () => {
  const frames = [
    { name: "0", index: 0 },
    { name: "8", index: 1 },
    { name: "12", index: 2 }
  ];

  assert.equal(getStudioAtlasPreviewFrame({
    atlasFrames: frames,
    atlasAnimations: { walk: { frames: [{ frame: "8" }] }, idle: { frames: [{ frame: "12" }] } }
  }), frames[2]);
  assert.equal(getStudioAtlasPreviewFrame({ atlasFrames: frames, atlasAnimations: {} }), frames[0]);
  assert.equal(getStudioAtlasPreviewFrame({ atlasFrames: [] }), null);
});

test("atlas monster preview crops the source rectangle into its logical frame at the authored offset", () => {
  const calls = [];
  const context = {
    canvas: {},
    clearRect(...args) { calls.push(["clearRect", ...args]); },
    drawImage(...args) { calls.push(["drawImage", ...args]); }
  };
  const image = { naturalWidth: 100, naturalHeight: 80 };
  const frame = {
    x: 30, y: 20, width: 14, height: 18,
    logicalWidth: 40, logicalHeight: 32, offsetX: 9, offsetY: 6
  };

  assert.equal(drawStudioAtlasPreviewFrame(context, image, frame), true);
  assert.equal(context.canvas.width, 40);
  assert.equal(context.canvas.height, 32);
  assert.deepEqual(calls, [
    ["clearRect", 0, 0, 40, 32],
    ["drawImage", image, 30, 20, 14, 18, 9, 6, 14, 18]
  ]);
  assert.equal(drawStudioAtlasPreviewFrame(context, image, { ...frame, offsetX: 28 }), false);
});

test("atlas animation preview preserves arbitrary names, ordered duplicate references, FPS, and frame durations", () => {
  const asset = {
    atlasFrames: [{ index: 0 }, { index: 2 }],
    atlasFrameConfig: { fps: 12 },
    atlasAnimations: {
      victory: {
        frames: [{ frame: "2", durationMs: 80 }, { frame: "0" }, { frame: "2" }],
        frameDurationsMs: [null, 40, 120],
        loop: false
      }
    }
  };

  const animation = getStudioAtlasPreviewAnimation(asset, "victory");

  assert.equal(animation.name, "victory");
  assert.deepEqual(animation.frames.map(({ frame }) => frame.index), [2, 0, 2]);
  assert.deepEqual(animation.frames.map(({ durationMs }) => durationMs), [80, 40, 120]);
  assert.equal(animation.fps, 12);
  assert.equal(animation.loop, false);
});

test("atlas animation timeline rebuild retains duplicate references and individual timing", () => {
  const animations = {
    walk: { frames: [{ frame: "0" }, { frame: "1" }], fps: 12, loop: true },
    attack: {
      frames: [{ frame: "2" }, { frame: "2" }, { frame: "1" }],
      frameDurationsMs: [80, 120, 60],
      fps: 12,
      loop: false
    }
  };
  const timeline = buildStudioAtlasAnimationTimeline(animations);
  const ranges = buildStudioAtlasAnimationRanges(animations);
  ranges.attack = { start: 2, end: 4 };

  const rebuilt = rebuildStudioAtlasAnimations(animations, ranges, timeline);

  assert.deepEqual(rebuilt.attack.frames, [{ frame: "2" }, { frame: "2" }, { frame: "1" }]);
  assert.deepEqual(rebuilt.attack.frameDurationsMs, [80, 120, 60]);
  assert.equal(rebuilt.attack.loop, false);
  assert.equal(rebuilt.attack.fps, 12);
  assert.equal(getStudioAtlasPositionTimeMs(rebuilt.attack, 2, 12), 200);
  assert.equal(getStudioAtlasPositionTimeMs({ frames: [{ frame: "0" }, { frame: "1" }] }, 1, 12), 1000 / 12);
});

test("atlas timeline steps one position in either direction and wraps within the selected clip", () => {
  assert.equal(moveStudioAtlasTimelinePosition(2, 1, 1, 3), 3);
  assert.equal(moveStudioAtlasTimelinePosition(2, -1, 1, 3), 1);
  assert.equal(moveStudioAtlasTimelinePosition(3, 1, 1, 3), 1);
  assert.equal(moveStudioAtlasTimelinePosition(1, -1, 1, 3), 3);
});

test("timeline drag snapping and boundary buttons rebuild the same duplicate-preserving sequence", () => {
  const animations = {
    walk: { frames: [{ frame: "0" }, { frame: "1", durationMs: 80 }, { frame: "1" }], fps: 12, loop: true },
    attack: { frames: [{ frame: "2" }, { frame: "3" }], fps: 12, loop: false }
  };
  const timeline = buildStudioAtlasAnimationTimeline(animations);
  const initialRanges = buildStudioAtlasAnimationRanges(animations);
  const buttonRanges = setStudioAtlasAnimationBoundary(initialRanges, "walk", "start", 1, timeline.length);
  const buttonEditedRanges = setStudioAtlasAnimationBoundary(buttonRanges, "walk", "end", 3, timeline.length);
  const pointerStart = snapStudioAtlasTimelinePosition(100 + 1.5 * 88, 100, timeline.length * 88, timeline.length);
  const pointerEnd = snapStudioAtlasTimelinePosition(100 + 3.5 * 88, 100, timeline.length * 88, timeline.length);
  const dragRanges = setStudioAtlasAnimationBoundary(initialRanges, "walk", "start", pointerStart, timeline.length);
  const dragEditedRanges = setStudioAtlasAnimationBoundary(dragRanges, "walk", "end", pointerEnd, timeline.length);

  assert.equal(pointerStart, 1);
  assert.equal(pointerEnd, 3);
  assert.deepEqual(dragEditedRanges, buttonEditedRanges);
  const rebuilt = rebuildStudioAtlasAnimations(animations, dragEditedRanges, timeline);
  assert.deepEqual(rebuilt.walk.frames.map(({ frame }) => frame), ["1", "1", "2"]);
  assert.equal(rebuilt.walk.frames[0].durationMs, 80);

  const overlappingRanges = setStudioAtlasAnimationBoundary(
    setStudioAtlasAnimationBoundary(
      setStudioAtlasAnimationBoundary(initialRanges, "walk", "start", 1, timeline.length),
      "walk",
      "end",
      3,
      timeline.length
    ),
    "attack",
    "start",
    2,
    timeline.length
  );
  const overlapWithEnd = setStudioAtlasAnimationBoundary(
    overlappingRanges,
    "attack",
    "end",
    3,
    timeline.length
  );
  const overlapRebuilt = rebuildStudioAtlasAnimations(animations, overlapWithEnd, timeline);
  assert.deepEqual(overlapRebuilt.attack.frames.map(({ frame }) => frame), ["1", "2"]);
  assert.deepEqual(
    getUnusedStudioAtlasFrames(
      ["0", "1", "2", "3"].map((name, index) => ({ name, index })),
      overlapRebuilt
    ).map(({ name }) => name),
    ["0", "3"]
  );
});

test("atlas preview scale is bounded to 50–200 percent", () => {
  assert.equal(normalizeStudioAtlasPreviewScale(0.1), 0.5);
  assert.equal(normalizeStudioAtlasPreviewScale(2.4), 2);
  assert.equal(normalizeStudioAtlasPreviewScale(1.237), 1.24);
  assert.throws(() => normalizeStudioAtlasPreviewScale(Number.NaN), /finite/);
});

test("Atlas editor exposes animation cards, direct clip controls, playback keyboard actions, and visual-only zoom", () => {
  assert.match(atlasEditor, /className="fx-atlas-animation-cards"/);
  assert.match(atlasEditor, /fx-atlas-animation-card/);
  assert.match(atlasEditor, /تحريك الإطار/);
  assert.match(atlasEditor, /تعيين hitFrame للإطار الحالي/);
  assert.match(atlasEditor, /event\.key === "ArrowLeft"/);
  assert.doesNotMatch(atlasEditor, /event\.key === "\["/);
  assert.match(atlasEditor, /زووم شاشة المعاينة/);
  assert.match(atlasEditor, /previewZoom/);
  assert.match(atlasEditor, /set-facing-direction/);
  assert.doesNotMatch(atlasEditor, /set-authoring-profile/);
  assert.doesNotMatch(atlasEditor, /fx-atlas-timeline-editor|fx-atlas-clip-lane/);
});

test("Atlas cards edit atlasAnimations directly and derive the preview timeline instead of persisting ranges", () => {
  assert.match(atlasEditor, /const timeline = useMemo\(\(\) => buildStudioAtlasAnimationTimeline\(animations\)/);
  assert.match(atlasEditor, /const ranges = useMemo\(\(\) => buildStudioAtlasAnimationRanges\(animations\)/);
  assert.match(atlasEditor, /const rebuiltAnimations = animations/);
  assert.match(atlasEditor, /createStudioAtlasAnimation\(animations, key/);
  assert.match(atlasEditor, /renameStudioAtlasAnimation\(animations/);
  assert.match(atlasEditor, /deleteStudioAtlasAnimation\(animations/);
  assert.match(atlasEditor, /insertStudioAtlasAnimationFrame\(/);
  assert.match(atlasEditor, /removeStudioAtlasAnimationFrame\(/);
  assert.match(atlasEditor, /reorderStudioAtlasAnimationFrame\(/);
  assert.match(atlasEditor, /validateStudioAtlasAnimationEditor\(frames, animations\)/);
  assert.doesNotMatch(atlasEditor, /setTimeline|setRanges|rebuildStudioAtlasAnimations/);
  assert.doesNotMatch(atlasEditor, /fx-atlas-timeline-editor|fx-atlas-clip-lane/);
});

test("splitting a clip creates a new named state whose first frame is the playhead", () => {
  const animations = {
    walk: { frames: [{ frame: "0" }, { frame: "1" }, { frame: "2" }, { frame: "3" }], fps: 12, loop: true }
  };
  const ranges = { walk: { start: 0, end: 3 } };
  const split = splitStudioAtlasAnimationRange(ranges, animations, "walk", "attack", 2, 4);
  assert.deepEqual(split.ranges, {
    walk: { start: 0, end: 1 },
    attack: { start: 2, end: 3 }
  });
  assert.deepEqual(split.animations.attack.frames, animations.walk.frames);
  assert.equal(split.animations.attack.fps, 12);
  assert.equal(split.animations.attack.loop, false);
  assert.throws(() => splitStudioAtlasAnimationRange(ranges, animations, "walk", "attack", 0, 4), /playhead/);
  assert.throws(() => splitStudioAtlasAnimationRange(ranges, animations, "walk", "walk", 2, 4), /unused/);
});

test("dragging a range boundary cannot cross the opposite boundary", () => {
  const ranges = { walk: { start: 2, end: 5 } };
  assert.deepEqual(setStudioAtlasAnimationBoundary(ranges, "walk", "start", 9, 10).walk, { start: 5, end: 5 });
  assert.deepEqual(setStudioAtlasAnimationBoundary(ranges, "walk", "end", 0, 10).walk, { start: 2, end: 2 });
});

test("atlas editor reports empty clips, hit positions outside attack, and large animation transitions", () => {
  const atlasFrames = [
    { name: "0", index: 0, width: 10, height: 12, offsetX: 0, offsetY: 0 },
    { name: "1", index: 1, width: 30, height: 12, offsetX: 12, offsetY: 0 },
    { name: "2", index: 2, width: 12, height: 12, offsetX: 0, offsetY: 0 }
  ];
  const atlasAnimations = {
    walk: { frames: [{ frame: "0" }] },
    attack: { frames: [{ frame: "2" }, { frame: "1" }] },
    hurt: { frames: [{ frame: "0" }, { frame: "1" }] },
    empty: { frames: [{ frame: "0" }] }
  };
  const ranges = buildStudioAtlasAnimationRanges(atlasAnimations);
  const timeline = buildStudioAtlasAnimationTimeline(atlasAnimations);
  ranges.empty = { start: 4, end: 3 };
  const warnings = getStudioAtlasAnimationWarnings({
    atlasFrames,
    atlasAnimations,
    atlasCombat: { hitFrame: 2 },
    ranges,
    timeline
  });

  assert.ok(warnings.some((warning) => warning.code === "empty-animation" && warning.animationName === "empty"));
  assert.ok(warnings.some((warning) => warning.code === "hit-frame-out-of-range" && warning.frameCount === 2));
  assert.ok(warnings.some((warning) => warning.code === "transition-to-walk-difference" && warning.animationName === "attack"));
  assert.deepEqual(
    getUnusedStudioAtlasFrames(atlasFrames, { walk: { frames: [{ frame: "0" }] } }).map((frame) => frame.name),
    ["1", "2"]
  );
});

test("atlas preview uses the available walk clip as idle when no idle clip exists", () => {
  const animation = getStudioAtlasPreviewAnimation({
    atlasFrames: [{ index: 0 }],
    atlasAnimations: { walk: { frames: [0], fps: 12 } }
  }, "idle");

  assert.equal(animation.name, "walk");
  assert.equal(animation.frames.length, 1);
});

test("atlas animation canvas aligns different cropped frames in a shared logical box", () => {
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




const fxWorkspace = readFileSync(new URL("../app/fx-studio/FxStudioWorkspace.jsx", import.meta.url), "utf8");
const fxFrame = readFileSync(new URL("../app/studio/fx-kit/FxStudioFrame.jsx", import.meta.url), "utf8");
const fxKit = readFileSync(new URL("../public/fx-kit/fx_studio.html", import.meta.url), "utf8");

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
  assert.match(atlasEditor, /110 \* zoom/);
  assert.match(atlasEditor, /92 \* zoom/);
  assert.match(atlasCss, /--atlas-frame-zoom/);
  assert.match(atlasEditor, /سيُحفظ التعديل كمسودة بإصدار جديد؛ ملفات Atlas وJSON الأصلية لا تتغير\./);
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
  assert.match(atlasEditor, /atlas-library-frame/);
  assert.match(atlasEditor, /atlas-clip-frame/);
  assert.match(atlasEditor, /onDropLibraryFrame=\{addLibraryFrameAt\}/);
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
  assert.doesNotMatch(atlasEditor, /fx-atlas-clip-lanes|beginClipLaneScrub|beginBoundaryDrag/);
});


test("deleting an Atlas clip removes only unshared timeline positions and rebases remaining ranges", () => {
  const timeline = Array.from({ length: 6 }, (_, position) => ({ position, reference: { frame: String(position) } }));
  const separated = removeStudioAtlasAnimationRange({
    walk: { start: 0, end: 2 },
    attack: { start: 3, end: 5 }
  }, timeline, "walk");
  assert.deepEqual(separated.removedPositions, [0, 1, 2]);
  assert.deepEqual(separated.timeline.map((row) => row.reference.frame), ["3", "4", "5"]);
  assert.deepEqual(separated.ranges, { attack: { start: 0, end: 2 } });

  const overlapping = removeStudioAtlasAnimationRange({
    walk: { start: 0, end: 3 },
    attack: { start: 2, end: 5 }
  }, timeline, "walk");
  assert.deepEqual(overlapping.removedPositions, [0, 1]);
  assert.deepEqual(overlapping.timeline.map((row) => row.reference.frame), ["2", "3", "4", "5"]);
  assert.deepEqual(overlapping.ranges, { attack: { start: 0, end: 3 } });
});


test("Atlas timeline coverage reports overlaps and unassigned positions without hiding them", () => {
  assert.deepEqual(getStudioAtlasTimelineCoverage({
    walk: { start: 0, end: 3 },
    attack: { start: 2, end: 4 }
  }, 6), {
    overlapPositions: [2, 3],
    unassignedPositions: [5],
    assignedPositions: [0, 1, 2, 3, 4]
  });
  assert.deepEqual(getStudioAtlasTimelineCoverage({}, 3), {
    overlapPositions: [],
    unassignedPositions: [0, 1, 2],
    assignedPositions: []
  });
  assert.throws(() => getStudioAtlasTimelineCoverage({}, -1), /non-negative integer/);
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
