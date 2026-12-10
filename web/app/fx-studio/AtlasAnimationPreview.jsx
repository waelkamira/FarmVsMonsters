"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildStudioAtlasAnimationRanges,
  buildStudioAtlasAnimationTimeline,
  getStudioAtlasAnimationWarnings,
  getStudioAtlasTimelineCoverage,
  getStudioAtlasPositionTimeMs,
  getStudioAtlasPreviewFrame,
  getUnusedStudioAtlasFrames,
  moveStudioAtlasTimelinePosition,
  removeStudioAtlasAnimationRange,
  normalizeStudioAtlasPreviewScale,
  rebuildStudioAtlasAnimations,
  setStudioAtlasAnimationBoundary,
  snapStudioAtlasTimelinePosition,
  splitStudioAtlasAnimationRange
} from "../../game/studio/atlasPreview.mjs";

const TRACK_COLORS = ["#64d8b4", "#ffb86b", "#c6a0f6", "#7db8ff", "#ff8e9e", "#d7d76a", "#67c7d8", "#f08ccc"];
const TIMELINE_CELL_WIDTH = 72;

function drawAtlasFrame(context, image, frame, canvasWidth, canvasHeight, sizeScale = 1, flipX = false) {
  if (!context || !image || !frame) throw new TypeError("Atlas preview is missing its drawing context, image, or frame.");
  const source = frame.spriteSourceSize || {};
  const logical = frame.sourceSize || {};
  const rect = frame.frame && typeof frame.frame === "object" ? frame.frame : frame;
  const x = Number(rect.x ?? frame.x);
  const y = Number(rect.y ?? frame.y);
  const frameWidth = Number(rect.w ?? rect.width ?? frame.w ?? frame.width);
  const frameHeight = Number(rect.h ?? rect.height ?? frame.h ?? frame.height);
  const logicalWidth = Number(frame.logicalWidth ?? logical.w ?? logical.width) || frameWidth;
  const logicalHeight = Number(frame.logicalHeight ?? logical.h ?? logical.height) || frameHeight;
  if (![x, y, frameWidth, frameHeight, logicalWidth, logicalHeight].every(Number.isFinite) ||
      x < 0 || y < 0 || frameWidth < 1 || frameHeight < 1 || logicalWidth < 1 || logicalHeight < 1) {
    throw new TypeError("Atlas frame coordinates or dimensions are invalid.");
  }
  const imageWidth = Number(image.naturalWidth || image.width);
  const imageHeight = Number(image.naturalHeight || image.height);
  if (x + frameWidth > imageWidth || y + frameHeight > imageHeight) {
    throw new RangeError(`Atlas frame exceeds image bounds (${imageWidth}×${imageHeight}).`);
  }
  const rotated = frame.rotated === true;
  // TexturePacker stores rotated frames with their packed width/height swapped.
  // Restore their original orientation before placing them in the logical frame box.
  const sourceWidth = rotated ? frameHeight : frameWidth;
  const sourceHeight = rotated ? frameWidth : frameHeight;
  // Reserve breathing room so tall/wide characters remain fully visible at 100% zoom.
  const fitScale = Math.min((canvasWidth * 0.88) / logicalWidth, (canvasHeight * 0.88) / logicalHeight);
  const scale = fitScale * sizeScale;
  const width = logicalWidth * scale;
  const height = logicalHeight * scale;
  const offsetX = Number(frame.offsetX ?? source.x ?? 0) || 0;
  const offsetY = Number(frame.offsetY ?? source.y ?? 0) || 0;
  if (offsetX < 0 || offsetY < 0 || offsetX + sourceWidth > logicalWidth || offsetY + sourceHeight > logicalHeight) {
    throw new RangeError("Atlas frame trim offsets exceed its logical source dimensions.");
  }
  const logicalLeft = (canvasWidth - width) / 2;
  const logicalTop = (canvasHeight - height) / 2;
  const targetX = logicalLeft + offsetX * scale;
  const targetY = logicalTop + offsetY * scale;
  context.clearRect(0, 0, canvasWidth, canvasHeight);
  context.imageSmoothingEnabled = false;
  context.save();
  if (flipX) {
    context.translate(canvasWidth, 0);
    context.scale(-1, 1);
  }
  if (rotated) {
    context.translate(targetX, targetY + sourceHeight * scale);
    context.rotate(-Math.PI / 2);
    context.drawImage(
      image,
      x, y, frameWidth, frameHeight,
      0, 0, sourceHeight * scale, sourceWidth * scale
    );
  } else {
    context.drawImage(
      image,
      x, y, frameWidth, frameHeight,
      targetX, targetY, sourceWidth * scale, sourceHeight * scale
    );
  }
  context.restore();
}

function frameReferenceName(reference) {
  const value = typeof reference === "object" && reference !== null
    ? reference.frame ?? reference.name ?? reference.index
    : reference;
  return value == null ? null : String(value);
}

function findAtlasFrame(reference, frames) {
  const name = frameReferenceName(reference);
  if (name == null) return null;
  return frames.find((frame, index) =>
    String(frame.name ?? index) === name || String(frame.index ?? index) === name
  ) || null;
}

function atlasFrameIndex(frame, frames) {
  const declared = Number(frame?.index);
  return frame?.index != null && Number.isInteger(declared) ? declared : frames.indexOf(frame);
}

function frameReference(frame, frames) {
  const index = frames.indexOf(frame);
  return { frame: String(frame.name ?? frame.index ?? index) };
}

function FrameCanvas({ image, frame, selected, onSelect, actionLabel, zoom = 1 }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !frame) return;
    const logicalWidth = Number(frame.logicalWidth) || frame.width;
    const logicalHeight = Number(frame.logicalHeight) || frame.height;
    const scale = Math.min((110 * zoom) / logicalWidth, (92 * zoom) / logicalHeight);
    canvas.width = Math.max(1, Math.round(logicalWidth * scale));
    canvas.height = Math.max(1, Math.round(logicalHeight * scale));
    drawAtlasFrame(canvas.getContext("2d"), image, frame, canvas.width, canvas.height);
  }, [image, frame, zoom]);
  return <button type="button" className={"fx-atlas-frame" + (selected ? " is-active" : "")} style={{ "--atlas-frame-zoom": zoom }} onClick={onSelect} title={frame.name}>
    <canvas ref={canvasRef} aria-hidden="true" />
    <span>إطار Atlas {frame.index} · {frame.name}</span>
    <small>{frame.width}×{frame.height}{frame.trimmed ? " · إزاحة " + frame.offsetX + "," + frame.offsetY : ""}</small>
    {actionLabel && <b>{actionLabel}</b>}
  </button>;
}

function TimelineCell({ image, frame, position, selected, trackColor, onSelect }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !frame) return;
    canvas.width = 52;
    canvas.height = 42;
    drawAtlasFrame(canvas.getContext("2d"), image, frame, canvas.width, canvas.height);
  }, [image, frame]);
  return <button type="button" className={"fx-atlas-timeline-cell" + (selected ? " is-active" : "")}
    style={{ "--track-color": trackColor }}
    onClick={onSelect}
    aria-label={`الإطار ${position + 1} · ${frame?.name || "مفقود"}`}>
    {frame ? <canvas ref={canvasRef} aria-hidden="true" /> : <span>؟</span>}
    <small>{position + 1}</small>
  </button>;
}

function describeWarning(warning) {
  if (warning.code === "empty-animation") return `الحركة "${warning.animationName}" فارغة.`;
  if (warning.code === "attack-without-hit-frame") return "حركة attack لا تملك موضع hitFrame محدداً.";
  if (warning.code === "hit-frame-out-of-range") return `hitFrame (${warning.hitFrame}) خارج نطاق attack الجديد (0–${warning.frameCount - 1}).`;
  if (warning.code === "transition-to-walk-difference") return `نهاية ${warning.animationName} تختلف كثيراً عن بداية walk في الأبعاد أو الإزاحة؛ لا يوجد انتقال خاص بين الحركتين في Runtime.`;
  if (warning.code === "animation-endpoint-difference") return `بداية ونهاية "${warning.animationName}" تختلفان كثيراً في الأبعاد أو الإزاحة.`;
  return warning.code;
}

function initialCombat(asset) {
  if (asset.atlasCombat) return { ...asset.atlasCombat };
  return null;
}

export default function AtlasAnimationPreview({ asset, onSaved, previewMode = "workspace", audioFiles = [] }) {
  const source = asset.previewUrl || asset.path;
  const frames = useMemo(() => Array.isArray(asset.atlasFrames) ? asset.atlasFrames : [], [asset.atlasFrames]);
  const initialAnimations = asset.atlasAnimations || {};
  const initialTimeline = buildStudioAtlasAnimationTimeline(initialAnimations);
  const initialRanges = buildStudioAtlasAnimationRanges(initialAnimations);
  const preferredFrame = getStudioAtlasPreviewFrame(asset);
  const preferredPosition = preferredFrame
    ? initialTimeline.findIndex((row) => findAtlasFrame(row.reference, frames) === preferredFrame)
    : -1;
  const initialFramePosition = preferredPosition >= 0 ? preferredPosition : 0;
  const initialAnimationName = initialTimeline[initialFramePosition]?.animationName || Object.keys(initialAnimations)[0] || "";
  const [image, setImage] = useState(null);
  const [animations, setAnimations] = useState(() => JSON.parse(JSON.stringify(initialAnimations)));
  const [timeline, setTimeline] = useState(() => initialTimeline);
  const [ranges, setRanges] = useState(() => initialRanges);
  const [animationName, setAnimationName] = useState(() => initialAnimationName);
  const [framePosition, setFramePosition] = useState(() => initialFramePosition);
  const [combat, setCombat] = useState(() => initialCombat(asset));
  const [previewZoom, setPreviewZoom] = useState(1);
  const [framesZoom, setFramesZoom] = useState(1);
  const [previewSettings, setPreviewSettings] = useState(() => ({
    revisionKey: `${asset.id}:${asset.revision || 1}`,
    flipX: Boolean(asset.flipX)
  }));
  const [newAnimationName, setNewAnimationName] = useState("");
  const [renameValue, setRenameValue] = useState(() => Object.keys(asset.atlasAnimations || {})[0] || "");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [audioError, setAudioError] = useState("");
  const audioRef = useRef(null);
  const [imageError, setImageError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revisionConflict, setRevisionConflict] = useState(false);
  const canvasRef = useRef(null);
  const framePositionRef = useRef(framePosition);
  const boundaryDragRef = useRef(null);
  const scrubDragRef = useRef(null);

  useEffect(() => { framePositionRef.current = framePosition; }, [framePosition]);

  function startPlayback() {
    const audio = audioRef.current;
    if (audio && selectedAudio?.previewUrl) {
      audio.loop = selectedClip?.loop ?? (animationName === "walk");
      audio.playbackRate = speed;
      audio.currentTime = 0;
      audio.play().then(() => setAudioError("")).catch(() => {
        setAudioError("تعذر تشغيل الصوت تلقائياً؛ تحقق من صيغة الملف أو أعد الضغط على تشغيل الحركة.");
      });
    }
    setPlaying(true);
  }

  function stopPlayback(resetAudio = false) {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      if (resetAudio) audio.currentTime = 0;
    }
    setPlaying(false);
  }
  const revisionKey = `${asset.id}:${asset.revision || 1}`;
  const currentPreviewSettings = previewSettings.revisionKey === revisionKey
    ? previewSettings
    : { revisionKey, flipX: Boolean(asset.flipX) };
  const flipX = currentPreviewSettings.flipX;
  const names = Object.keys(animations);
  const selectedClip = animations[animationName] || null;
  const selectedAudio = audioFiles.find((entry) => String(entry.state || "").trim().toLowerCase() === String(animationName || "").trim().toLowerCase() && entry.previewUrl) || null;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!playing) {
      audio.pause();
      return;
    }
    audio.loop = selectedClip?.loop ?? (animationName === "walk");
    audio.playbackRate = speed;
    audio.play().then(() => setAudioError("")).catch(() => {
      setAudioError("تعذر تشغيل الصوت تلقائياً؛ تحقق من صيغة الملف أو أعد الضغط على تشغيل الحركة.");
    });
    return () => audio.pause();
  }, [playing, animationName, selectedAudio?.previewUrl, speed]);

  const selectedRange = ranges[animationName] || { start: 0, end: -1 };
  const selectedLength = Math.max(0, selectedRange.end - selectedRange.start + 1);
  const timelineCoverage = useMemo(
    () => getStudioAtlasTimelineCoverage(ranges, timeline.length),
    [ranges, timeline.length]
  );
  const rebuiltAnimations = useMemo(
    () => rebuildStudioAtlasAnimations(animations, ranges, timeline),
    [animations, ranges, timeline]
  );
  const warnings = useMemo(() => getStudioAtlasAnimationWarnings({
    atlasFrames: frames,
    atlasAnimations: animations,
    atlasCombat: combat,
    requireHitFrame: asset.type === "monster",
    ranges,
    timeline
  }), [frames, animations, combat, asset.type, ranges, timeline]);
  const unusedFrames = useMemo(() => getUnusedStudioAtlasFrames(frames, rebuiltAnimations), [frames, rebuiltAnimations]);
  const currentRow = timeline[framePosition] || null;
  const currentFrame = (currentRow ? findAtlasFrame(currentRow.reference, frames) : null) || frames[0] || null;
  const missingFrames = timeline.filter((row) => row.frameName != null && !findAtlasFrame(row.reference, frames));
  const currentSequencePosition = currentRow && framePosition >= selectedRange.start && framePosition <= selectedRange.end
    ? framePosition - selectedRange.start : null;
  const attackLength = Math.max(0, (ranges.attack?.end ?? -1) - (ranges.attack?.start ?? 0) + 1);
  const attackFps = Number(animations.attack?.fps ?? asset.atlasFrameConfig?.fps) || 10;
  const invalidHitFrame = Boolean(combat && (
    combat.hitFrame === "" ||
    combat.hitFrame == null ||
    !Number.isInteger(Number(combat.hitFrame)) ||
    Number(combat.hitFrame) < 0 ||
    Number(combat.hitFrame) >= attackLength
  ));
  const outOfBoundsFrames = image ? frames.filter((frame) =>
    frame.x < 0 || frame.y < 0 || frame.width < 1 || frame.height < 1 ||
    frame.x + frame.width > image.width || frame.y + frame.height > image.height
  ) : [];

  function setPreviewScale(scale) {
    setPreviewZoom(normalizeStudioAtlasPreviewScale(scale));
  }

  function togglePreviewDirection() {
    setPreviewSettings({ revisionKey, flipX: !flipX });
  }

  useEffect(() => {
    let active = true;
    const candidates = [...new Set([asset.previewUrl, asset.path].filter((value) => typeof value === "string" && value.trim()))];
    const loadedImages = [];
    let attempt = 0;
    const loadNext = () => {
      if (!active) return;
      if (attempt >= candidates.length) {
        setImageError("تعذر تحميل صورة Atlas من مسار المعاينة أو المسار الأصلي. تحقق من صلاحية الملف ومسار /assets.");
        return;
      }
      const atlasImage = new Image();
      loadedImages.push(atlasImage);
      const candidate = candidates[attempt++];
      atlasImage.onload = () => {
        if (!active) return;
        if (!(atlasImage.naturalWidth > 0 && atlasImage.naturalHeight > 0)) {
          loadNext();
          return;
        }
        setImage(atlasImage);
        setImageError("");
      };
      atlasImage.onerror = loadNext;
      atlasImage.src = candidate;
    };
    loadNext();
    return () => {
      active = false;
      for (const atlasImage of loadedImages) {
        atlasImage.onload = null;
        atlasImage.onerror = null;
      }
    };
  }, [asset.previewUrl, asset.path, asset.atlasFormat]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = canvas?.parentElement;
    if (!canvas || !stage || !image || !currentFrame) return undefined;
    let active = true;
    let resizeObserver;
    const render = () => {
      if (!active) return;
      const rect = stage.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width - 24));
      const height = Math.max(1, Math.floor(rect.height - 24));
      const pixelRatio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      try {
        drawAtlasFrame(context, image, currentFrame, width, height, previewZoom, flipX);
        setImageError("");
      } catch (error) {
        setImageError(error?.message || "تعذر رسم إطار Atlas في المعاينة.");
      }
    };
    render();
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(render);
      resizeObserver.observe(stage);
    } else {
      window.addEventListener("resize", render);
    }
    return () => {
      active = false;
      resizeObserver?.disconnect();
      window.removeEventListener("resize", render);
    };
  }, [image, currentFrame, previewZoom, flipX]);

  useEffect(() => {
    if (!playing || selectedLength < 1) return undefined;
    let request = 0;
    let previous = performance.now();
    let elapsed = 0;
    let position = Math.max(selectedRange.start, Math.min(selectedRange.end, framePositionRef.current));
    const fps = Number(selectedClip?.fps ?? asset.atlasFrameConfig?.fps) || 10;
    const advance = (now) => {
      elapsed += now - previous;
      previous = now;
      let guard = 0;
      while (guard++ < selectedLength + 1) {
        const row = timeline[position];
        const duration = Number(row?.durationMs) || 1000 / fps;
        if (elapsed < duration / speed) break;
        elapsed -= duration / speed;
        position = moveStudioAtlasTimelinePosition(position, 1, selectedRange.start, selectedRange.end);
      }
      // Publish only actual frame changes. Keep the ref in sync immediately so
      // queued animation frames cannot enqueue redundant state updates.
      if (position !== framePositionRef.current) {
        framePositionRef.current = position;
        setFramePosition(position);
      }
      request = requestAnimationFrame(advance);
    };
    request = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(request);
  }, [playing, selectedLength, selectedRange.start, selectedRange.end, timeline, selectedClip?.fps, asset.atlasFrameConfig?.fps, speed]);

  function choosePosition(position, preferredName = "") {
    setPlaying(false);
    setFramePosition(position);
    const candidates = Object.entries(ranges)
      .filter(([, range]) => position >= range.start && position <= range.end)
      .map(([name]) => name);
    const nextName = candidates.includes(preferredName) ? preferredName : candidates[0];
    if (nextName) {
      setAnimationName(nextName);
      setRenameValue(nextName);
    }
  }

  function setBoundaryAtPosition(name, field, position) {
    if (!timeline.length) return;
    setPlaying(false);
    setRanges((current) => setStudioAtlasAnimationBoundary(current, name, field, position, timeline.length));
  }

  function scrubAtPointer(event, track, preferredName = "") {
    if (!timeline.length) return;
    const rect = track.getBoundingClientRect();
    const position = snapStudioAtlasTimelinePosition(event.clientX, rect.left, rect.width, timeline.length);
    setPlaying(false);
    setFramePosition(position);
    const candidates = Object.entries(ranges)
      .filter(([, range]) => position >= range.start && position <= range.end)
      .map(([name]) => name);
    const owner = candidates.includes(preferredName) ? preferredName : candidates[0];
    if (owner) {
      setAnimationName(owner);
      setRenameValue(owner);
    }
  }

  function beginTimelineScrub(event) {
    if (event.target instanceof HTMLElement && event.target.closest(".fx-atlas-range-handle")) return;
    if (!timeline.length) return;
    event.preventDefault();
    scrubDragRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubAtPointer(event, event.currentTarget);
  }

  function beginClipLaneScrub(event, name) {
    if (event.target instanceof HTMLElement && event.target.closest(".fx-atlas-range-handle")) return;
    if (!timeline.length) return;
    event.preventDefault();
    scrubDragRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubAtPointer(event, event.currentTarget, name);
  }

  function moveTimelinePointer(event, track) {
    if (boundaryDragRef.current) {
      moveBoundaryFromPointer(event, track);
      return;
    }
    if (scrubDragRef.current === event.pointerId) scrubAtPointer(event, track);
  }

  function finishTimelinePointer(event) {
    if (boundaryDragRef.current?.pointerId === event.pointerId) boundaryDragRef.current = null;
    if (scrubDragRef.current === event.pointerId) scrubDragRef.current = null;
  }

  function splitAnimationAtPosition() {
    const nextName = newAnimationName.trim();
    if (!animationName || !nextName || !timeline.length) {
      setMessage("اختر حركة واكتب اسم الحالة الجديدة قبل القطع.");
      return;
    }
    try {
      const split = splitStudioAtlasAnimationRange(ranges, animations, animationName, nextName, framePosition, timeline.length);
      setAnimations(split.animations);
      setRanges(split.ranges);
      setAnimationName(nextName);
      setRenameValue(nextName);
      setNewAnimationName("");
      setPlaying(false);
      setMessage(`تم القطع عند الإطار ${framePosition + 1} وإنشاء الحالة "${nextName}".`);
    } catch (error) {
      setMessage(error.message || "تعذر قطع الحركة عند هذا الإطار.");
    }
  }

  function moveBoundaryFromPointer(event, track, drag = boundaryDragRef.current) {
    if (!drag || drag.pointerId !== event.pointerId || !timeline.length) return;
    const rect = track.getBoundingClientRect();
    const position = snapStudioAtlasTimelinePosition(event.clientX, rect.left, rect.width, timeline.length);
    setBoundaryAtPosition(drag.name, drag.field, position);
  }

  function beginBoundaryDrag(event, name, field) {
    if (!timeline.length) return;
    event.preventDefault();
    event.stopPropagation();
    const track = event.currentTarget.parentElement;
    if (!track) return;
    const drag = { name, field, pointerId: event.pointerId };
    boundaryDragRef.current = drag;
    setAnimationName(name);
    setRenameValue(name);
    event.currentTarget.setPointerCapture(event.pointerId);
    moveBoundaryFromPointer(event, track, drag);
  }

  function handleEditorKeyDown(event) {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("input,select,textarea,[contenteditable=true]")) return;
    if ((event.key === " " || event.code === "Space") &&
        target instanceof HTMLElement && target.closest("button,a")) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      if (selectedLength < 1) return;
      event.preventDefault();
      setPlaying(false);
      setFramePosition(moveStudioAtlasTimelinePosition(
        framePosition,
        event.key === "ArrowLeft" ? -1 : 1,
        selectedRange.start,
        selectedRange.end
      ));
      return;
    }
    if (event.key === " " || event.code === "Space") {
      if (selectedLength < 1) return;
      event.preventDefault();
      if (playing) stopPlayback(); else startPlayback();
      return;
    }
    if (event.key === "[" || event.key === "]") {
      if (!animationName || !timeline.length) return;
      event.preventDefault();
      setBoundaryAtPosition(animationName, event.key === "[" ? "start" : "end", framePosition);
    }
  }

  function addAnimation() {
    const name = newAnimationName.trim();
    if (!name || animations[name] || frames.length === 0) {
      setMessage(!name ? "أدخل اسماً للحركة." : animations[name] ? "اسم الحركة موجود مسبقاً." : "لا توجد إطارات Atlas لإضافتها.");
      return;
    }
    const selectedFrame = currentFrame || frames[0];
    const reference = frameReference(selectedFrame, frames);
    const position = timeline.length;
    const nextAnimations = { ...animations, [name]: { frames: [reference], fps: Number(asset.atlasFrameConfig?.fps) || 10, loop: false } };
    const nextTimeline = [...timeline, {
      position, animationName: name, sequencePosition: 0, reference, frameName: frameReferenceName(reference), durationMs: null
    }];
    setAnimations(nextAnimations);
    setTimeline(nextTimeline);
    setRanges((current) => ({ ...current, [name]: { start: position, end: position } }));
    setAnimationName(name);
    setRenameValue(name);
    setFramePosition(position);
    setPlaying(false);
    setNewAnimationName("");
    setMessage("");
  }

  function renameAnimation() {
    const nextName = renameValue.trim();
    if (!nextName || nextName === animationName || animations[nextName]) {
      setMessage(nextName === animationName ? "" : "اسم الحركة غير صالح أو مستخدم مسبقاً.");
      return;
    }
    const nextAnimations = {};
    for (const [name, clip] of Object.entries(animations)) nextAnimations[name === animationName ? nextName : name] = clip;
    const nextRanges = {};
    for (const [name, range] of Object.entries(ranges)) nextRanges[name === animationName ? nextName : name] = range;
    setAnimations(nextAnimations);
    setRanges(nextRanges);
    setAnimationName(nextName);
    setRenameValue(nextName);
    setMessage("");
  }

  function deleteAnimation() {
    if (!animationName) return;
    const deletedName = animationName;
    const nextAnimations = { ...animations };
    delete nextAnimations[deletedName];
    const removed = removeStudioAtlasAnimationRange(ranges, timeline, deletedName);
    const nextName = Object.keys(nextAnimations)[0] || "";
    const nextRange = removed.ranges[nextName];
    const shiftedPosition = framePosition - removed.removedPositions.filter((position) => position < framePosition).length;
    const nextPosition = nextRange?.end >= nextRange?.start &&
      shiftedPosition >= nextRange.start && shiftedPosition <= nextRange.end
      ? shiftedPosition
      : (nextRange?.end >= nextRange?.start ? nextRange.start : 0);
    setAnimations(nextAnimations);
    setTimeline(removed.timeline);
    setRanges(removed.ranges);
    setAnimationName(nextName);
    setRenameValue(nextName);
    setFramePosition(removed.timeline.length
      ? Math.max(0, Math.min(removed.timeline.length - 1, nextPosition))
      : 0);
    setPlaying(false);
    setMessage("");
  }

  function addUnusedFrame(frame) {
    if (!animationName) {
      setMessage("أنشئ حركة أو اختر حركة قبل إضافة إطار Atlas غير مستخدم.");
      return;
    }
    const range = ranges[animationName] || { start: timeline.length, end: timeline.length - 1 };
    const insertion = range.end >= range.start ? range.end + 1 : timeline.length;
    const reference = frameReference(frame, frames);
    const nextTimeline = [...timeline];
    nextTimeline.splice(insertion, 0, {
      position: insertion, animationName, sequencePosition: range.end - range.start + 1,
      reference, frameName: frameReferenceName(reference), durationMs: null
    });
    nextTimeline.forEach((row, position) => { row.position = position; });
    const nextRanges = {};
    for (const [name, current] of Object.entries(ranges)) {
      nextRanges[name] = {
        start: current.start >= insertion ? current.start + 1 : current.start,
        end: current.end >= insertion ? current.end + 1 : current.end
      };
    }
    if (range.end < range.start) nextRanges[animationName] = { start: insertion, end: insertion };
    else nextRanges[animationName] = { ...nextRanges[animationName], end: insertion };
    setTimeline(nextTimeline);
    setRanges(nextRanges);
    setFramePosition(insertion);
    setPlaying(false);
    setMessage("");
  }

  function updateCombat(field, value) {
    setCombat((current) => ({ ...current, [field]: value }));
  }

  function createCombat() {
    setCombat({
      facing: "right",
      walkSpeed: "",
      range: "",
      damage: "",
      hitFrame: currentAttackPosition ?? "",
      cooldownMs: 2400,
      hurtImmunityMs: 500
    });
    setMessage("");
  }

  async function saveEdits() {
    if (invalidHitFrame) {
      setMessage("لا يمكن الحفظ: موضع hitFrame يجب أن يكون ضمن تسلسل attack الجديد (0-based).");
      return;
    }
    setBusy(true);
    setMessage("");
    setRevisionConflict(false);
    let latestAsset = asset;
    let savedChanges = false;

    async function patchAsset(body) {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body)
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.code === "STUDIO_REVISION_CONFLICT") setRevisionConflict(true);
        const error = new Error(result.error || "تعذر حفظ تعديلات الأصل.");
        error.code = result.code;
        throw error;
      }
      if (!result.asset) throw new Error("استجاب مسار الحفظ دون إرجاع الأصل المحدّث.");
      return result.asset;
    }

    async function persist(body) {
      const priorRevision = Number(latestAsset.revision) || 1;
      latestAsset = await patchAsset(body);
      if ((Number(latestAsset.revision) || priorRevision) > priorRevision) savedChanges = true;
    }

    try {
      await persist({
        id: asset.id,
        operation: "set-atlas-data",
        expectedRevision: Number(latestAsset.revision) || 1,
        atlasAnimations: rebuiltAnimations,
        atlasCombat: combat
      });

      if (Boolean(asset.flipX) !== flipX) {
        await persist({
          id: asset.id,
          operation: "set-facing-direction",
          flipX,
          expectedRevision: Number(latestAsset.revision) || 1
        });
      }
    } catch (error) {
      if (savedChanges) {
        try {
          await onSaved?.(asset.id);
        } catch (refreshError) {
          setMessage(`حُفظ جزء من التعديلات، لكن فشل إكمال الحفظ: ${error.message || "خطأ غير معروف."} وتعذر تحديث الأصل: ${refreshError.message || "خطأ غير معروف."}`);
          setBusy(false);
          return;
        }
        setMessage(`حُفظ جزء من التعديلات بإصدار جديد، لكن فشل إكمال الباقي: ${error.message || "خطأ غير معروف."}`);
      } else {
        setMessage(error.message || "تعذر حفظ تعديلات Atlas.");
      }
      setBusy(false);
      return;
    }

    if (!savedChanges) {
      setMessage("لا توجد تغييرات جديدة لحفظها.");
      setBusy(false);
      return;
    }
    try {
      await onSaved?.(asset.id);
      setMessage("تم حفظ الحركات والاتجاه بإصدار Studio جديد؛ التكبير بصري ولا يُحفظ ضمن حجم الشخصية.");
    } catch (refreshError) {
      setMessage("تم الحفظ، لكن تعذر تحديث بيانات الأصل المعروضة: " + (refreshError.message || "خطأ غير معروف."));
    } finally {
      setBusy(false);
    }
  }

  const selectedAtlasFrameIndex = currentFrame ? atlasFrameIndex(currentFrame, frames) : -1;
  const currentAttackPosition = ranges.attack && framePosition >= ranges.attack.start && framePosition <= ranges.attack.end
    ? framePosition - ranges.attack.start : null;
  const hitPosition = combat && combat.hitFrame !== "" && Number.isInteger(Number(combat.hitFrame))
    ? Number(combat.hitFrame) : null;
  const hitPositionTimeMs = hitPosition == null
    ? null : getStudioAtlasPositionTimeMs(rebuiltAnimations.attack, hitPosition, attackFps);

  return <section className="fx-atlas-preview" aria-label="محرر حركات Atlas" tabIndex={0} onKeyDown={handleEditorKeyDown}>
    <div className="fx-atlas-preview-heading">
      <div><small>المعاينة بالحجم الكامل</small><h3>محرر حركات Atlas ومعاينتها</h3></div>
      <span>{frames.length} إطار Atlas · الإصدار {asset.revision || 1}</span>
    </div>
    <div className="fx-atlas-source">
      <div className="fx-atlas-preview-column">
        <b>معاينة الشخصية</b>
        <div className={"fx-atlas-stage" + (previewMode === "import" ? " fx-atlas-stage--import" : "")}>
          {imageError ? <p role="alert">{imageError}</p> : !source ? <p role="alert">لا يوجد مسار لصورة Atlas.</p> : !image ? <p role="status">جارٍ تحميل صورة Atlas…</p> : currentFrame ? <canvas ref={canvasRef} aria-label={`إطار Atlas ${selectedAtlasFrameIndex}، الموضع ${currentSequencePosition ?? "—"}`} /> : <img src={image.src} alt={asset.name || "صورة Atlas"} />}
        </div>
      </div>
      <div className="fx-atlas-controls-column">
        <div className="fx-atlas-appearance-controls">
          <label>زووم شاشة المعاينة · {Math.round(previewZoom * 100)}%
            <input type="range" min="50" max="200" step="1" value={Math.max(50, Math.min(200, Math.round(previewZoom * 100)))}
              onChange={(event) => setPreviewScale(Number(event.target.value) / 100)} />
          </label>
          {(asset.type === "monster" || asset.type === "plant") && <button type="button" aria-pressed={flipX} onClick={togglePreviewDirection}>
            {flipX ? "إلغاء عكس الاتجاه" : "عكس الاتجاه"}
          </button>}
        </div>
        {missingFrames.length > 0 && <p className="fx-help fx-warning" role="alert">مراجع إطارات Atlas مفقودة: {[...new Set(missingFrames.map((row) => row.frameName))].join("، ")}</p>}
        {outOfBoundsFrames.length > 0 && <p className="fx-help fx-warning" role="alert">إطارات Atlas خارج حدود الصورة الأصلية: {outOfBoundsFrames.map((frame) => frame.name).join("، ")}</p>}
        <p>الصيغة: {asset.atlasFormat} · أبعاد الصورة: {image ? image.width + "×" + image.height : "قيد التحميل"}</p>
        <label>الحركة المحددة
          <select value={animationName} onChange={(event) => {
            const name = event.target.value;
            setAnimationName(name);
            setRenameValue(name);
            setPlaying(false);
            if (ranges[name]?.end >= ranges[name]?.start) setFramePosition(ranges[name].start);
          }}>
            {names.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <div className="fx-atlas-player-controls">
          <button type="button" disabled={selectedLength < 1} onClick={() => playing ? stopPlayback() : startPlayback()}>{playing ? "إيقاف مؤقت" : "تشغيل الحركة المحددة"}</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => {
            setPlaying(false);
            setFramePosition(moveStudioAtlasTimelinePosition(framePosition, -1, selectedRange.start, selectedRange.end));
          }}>خطوة للخلف</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => {
            setPlaying(false);
            setFramePosition(moveStudioAtlasTimelinePosition(framePosition, 1, selectedRange.start, selectedRange.end));
          }}>خطوة للأمام</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => { stopPlayback(true); setFramePosition(selectedRange.start); }}>إيقاف وإرجاع للبداية</button>
          <label>سرعة التشغيل
            <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
              <option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option>
              <option value="1.5">1.5×</option><option value="2">2×</option>
            </select>
          </label>
        </div>
        <audio ref={audioRef} src={selectedAudio?.previewUrl || undefined} preload="auto" loop />
        <p className="fx-help" aria-live="polite">
          {selectedAudio ? `الصوت المتزامن مع ${animationName}: ${selectedAudio.file?.name || "ملف صوت"}` : `لا يوجد ملف صوت مطابق للحركة ${animationName || "المحددة"}.`}
        </p>
        {audioError && <p className="fx-help fx-warning" role="status">{audioError}</p>}
        <p aria-live="polite">
          الموضع: {currentSequencePosition == null ? "—" : currentSequencePosition} ·
          إطار Atlas: {selectedAtlasFrameIndex < 0 ? "—" : selectedAtlasFrameIndex}
          {currentFrame ? " · الاسم: " + currentFrame.name : ""}
        </p>
        {currentAttackPosition != null && <p className="fx-atlas-hit-position" aria-live="polite">
          موضع attack المحدد: {currentAttackPosition} · hitFrame: {combat?.hitFrame ?? "غير محدد"}
        </p>}
      </div>
    </div>

    <section className="fx-atlas-timeline-editor" aria-label="شريط تقطيع الحالات">
      <div className="fx-atlas-timeline-heading">
        <div><h4>الشريط الزمني وتقسيم الحالات</h4><small>الشريط العلوي للتنقل بين الإطارات. كل صف أدناه يمثل حركة مستقلة؛ اختر الصف ثم اسحب مقبضي البداية والنهاية. الخط الذهبي يوضح موضع الإطار الحالي.</small></div>
        <span>الإطار {framePosition + 1} / {timeline.length}</span>
      </div>
      <div className="fx-atlas-position-actions">
        <span>الحالة: <b>{animationName || "—"}</b> · موضعها: {currentSequencePosition ?? "غير مرتبط"}</span>
        <label className="fx-atlas-split-name">اسم الحركة الجديدة
          <input value={newAnimationName} onChange={(event) => setNewAnimationName(event.target.value)} maxLength={80}
            placeholder="مثال: attack أو idle" />
        </label>
        <button type="button" className="fx-atlas-split-button"
          disabled={!animationName || !newAnimationName.trim() || !timeline.length}
          onClick={splitAnimationAtPosition}>✂ تقسيم الحركة من الإطار المحدد</button>
        <button type="button" disabled={!newAnimationName.trim() || !timeline.length}
          onClick={addAnimation}>إضافة حركة من الإطار الحالي</button>
        <button type="button" disabled={!combat || currentAttackPosition == null} onClick={() => {
          setCombat((current) => current ? { ...current, hitFrame: currentAttackPosition } : current);
        }}>hitFrame هنا</button>
      </div>
      <div className="fx-atlas-timeline-scroll">
        <div className="fx-atlas-single-timeline"
          style={{ width: Math.max(1, timeline.length * TIMELINE_CELL_WIDTH) }}
          onPointerDown={beginTimelineScrub}
          onPointerMove={(event) => moveTimelinePointer(event, event.currentTarget)}
          onPointerUp={finishTimelinePointer}
          onPointerCancel={finishTimelinePointer}>
          {timeline.map((row, position) => {
            const color = "#617d72";
            const frame = findAtlasFrame(row.reference, frames);
            return <TimelineCell key={position} image={image} frame={frame} position={position}
              selected={position === framePosition} trackColor={color}
              onSelect={() => choosePosition(position)} />;
          })}
          <span className="fx-atlas-playhead" style={{ left: framePosition * TIMELINE_CELL_WIDTH + TIMELINE_CELL_WIDTH / 2 }} />
        </div>
        <div className="fx-atlas-clip-lanes" aria-label="مسارات حدود الحركات">
          {names.map((name, index) => {
            const range = ranges[name] || { start: 0, end: -1 };
            const valid = range.end >= range.start && timeline.length > 0;
            const start = Math.max(0, Math.min(timeline.length - 1, range.start));
            const end = Math.max(0, Math.min(timeline.length - 1, range.end));
            const color = TRACK_COLORS[index % TRACK_COLORS.length];
            const length = valid ? end - start + 1 : 0;
            return <div className={"fx-atlas-clip-lane" + (name === animationName ? " is-selected" : "")} key={name}>
              <div className="fx-atlas-clip-lane-heading">
                <button type="button" className="fx-atlas-clip-lane-name" style={{ "--track-color": color }}
                  onClick={() => { setAnimationName(name); setRenameValue(name); setPlaying(false); if (valid) setFramePosition(start); }}>
                  <i />{name}
                </button>
                <small className="fx-atlas-clip-lane-range-label">{valid ? `${start + 1}–${end + 1} · ${length} إطار` : "بلا إطارات"}</small>
              </div>
              <div className="fx-atlas-clip-lane-track"
                style={{ width: Math.max(1, timeline.length * TIMELINE_CELL_WIDTH) }}
                onPointerDown={(event) => beginClipLaneScrub(event, name)}
                onPointerMove={(event) => moveTimelinePointer(event, event.currentTarget)}
                onPointerUp={finishTimelinePointer}
                onPointerCancel={finishTimelinePointer}>
                {valid && <>
                  <span className="fx-atlas-clip-lane-range"
                    style={{ left: start * TIMELINE_CELL_WIDTH, width: length * TIMELINE_CELL_WIDTH, "--track-color": color }} />
                  {name === animationName && <>
                    <button type="button" className="fx-atlas-range-handle is-start"
                      style={{ left: start * TIMELINE_CELL_WIDTH + TIMELINE_CELL_WIDTH / 2, "--track-color": color }}
                      aria-label={`بداية ${name} · الإطار ${start + 1}`}
                      onPointerDown={(event) => beginBoundaryDrag(event, name, "start")}
                      title={`اسحب لتعديل بداية ${name}`} />
                    <button type="button" className="fx-atlas-range-handle is-end"
                      style={{ left: end * TIMELINE_CELL_WIDTH + TIMELINE_CELL_WIDTH / 2, "--track-color": color }}
                      aria-label={`نهاية ${name} · الإطار ${end + 1}`}
                      onPointerDown={(event) => beginBoundaryDrag(event, name, "end")}
                      title={`اسحب لتعديل نهاية ${name}`} />
                  </>}
                </>}
                <span className="fx-atlas-playhead" style={{ left: framePosition * TIMELINE_CELL_WIDTH + TIMELINE_CELL_WIDTH / 2 }} />
              </div>
            </div>;
          })}
        </div>
        <p className="fx-atlas-coverage-status" aria-live="polite">
          {timelineCoverage.overlapPositions.length > 0
            ? `مواضع مشتركة بين أكثر من حركة: ${timelineCoverage.overlapPositions.length}.`
            : "لا توجد مواضع مشتركة بين الحركات."}
          {" "}
          {timelineCoverage.unassignedPositions.length > 0
            ? `مواضع غير مصنفة ضمن أي حركة: ${timelineCoverage.unassignedPositions.length}.`
            : "جميع مواضع الشريط مصنفة ضمن حركة واحدة على الأقل."}
        </p>
      </div>
      <div className="fx-atlas-timeline-legend">
        {names.map((name, index) => {
          const range = ranges[name] || { start: 0, end: -1 };
          const length = Math.max(0, range.end - range.start + 1);
          const color = TRACK_COLORS[index % TRACK_COLORS.length];
          return <button type="button" key={name} className={name === animationName ? "is-selected" : ""}
            style={{ "--track-color": color }} onClick={() => {
              setAnimationName(name); setRenameValue(name); setPlaying(false);
              if (length) setFramePosition(range.start);
            }}>
            <i />{name}<small>{length ? `${range.start + 1}–${range.end + 1}` : "فارغة"}</small>
          </button>;
        })}
      </div>
      {timeline.length === 0 && <p>لا توجد إطارات في الشريط؛ أضف حركة ومرجع إطار Atlas أولاً.</p>}
    </section>

    <section className="fx-atlas-animation-editor" aria-label="حدود الحركات">
      <div className="fx-atlas-editor-heading"><h4>الحركات وحدودها</h4><small>كل صف في مسارات الأعلى يمثل حركة مستقلة. يمكن أن تتداخل الحركات أو تترك فجوات؛ حدّد الصف ثم اسحب مقبضي البداية والنهاية.</small></div>
      {names.map((name, index) => {
        const range = ranges[name] || { start: 0, end: -1 };
        const length = Math.max(0, range.end - range.start + 1);
        const color = TRACK_COLORS[index % TRACK_COLORS.length];
        return <article className={"fx-atlas-animation-track" + (name === animationName ? " is-selected" : "")} key={name} style={{ "--track-color": color }}>
          <div className="fx-atlas-track-title">
            <button type="button" onClick={() => { setAnimationName(name); setRenameValue(name); if (length) setFramePosition(range.start); setPlaying(false); }}>{name}</button>
            <span>{length} موضعاً · {length ? `من ${range.start} إلى ${range.end}` : "فارغة"}</span>
            <button type="button" className="fx-atlas-danger-button" onClick={deleteAnimation} disabled={name !== animationName}>حذف الحركة</button>
          </div>
        </article>;
      })}
      {animationName && <div className="fx-atlas-animation-actions">
        <label>إعادة تسمية الحركة<input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={80} /></label>
        <button type="button" onClick={renameAnimation}>إعادة تسمية</button>
      </div>}
      <details className="fx-atlas-advanced-settings">
        <summary>إعدادات متقدمة · FPS والتكرار</summary>
        <div className="fx-atlas-track-settings">
          {names.map((name) => <fieldset key={name} className="fx-atlas-advanced-animation" style={{ "--track-color": TRACK_COLORS[names.indexOf(name) % TRACK_COLORS.length] }}>
            <legend>{name}</legend>
            <label>FPS<input type="number" min="0.01" max="60" step="0.1" value={animations[name]?.fps ?? asset.atlasFrameConfig?.fps ?? 10} onChange={(event) => {
              const value = event.target.value === "" ? "" : Number(event.target.value);
              setAnimations((current) => ({ ...current, [name]: { ...current[name], fps: value } }));
            }} /></label>
            <label><input type="checkbox" checked={animations[name]?.loop === true} onChange={(event) => {
              setAnimations((current) => ({ ...current, [name]: { ...current[name], loop: event.target.checked } }));
            }} />تكرار بعد الانتهاء</label>
          </fieldset>)}
        </div>
      </details>
    </section>

    <section className="fx-atlas-unused-frames" aria-label="إطارات Atlas غير المستخدمة">
      <h4>إطارات Atlas غير المستخدمة ({unusedFrames.length})</h4>
      <div className="fx-atlas-frame-list">
        {unusedFrames.map((frame) => <FrameCanvas key={frame.name} image={image} frame={frame} zoom={framesZoom} selected={false} onSelect={() => addUnusedFrame(frame)} actionLabel="إضافة إلى الحركة المحددة" />)}
      </div>
    </section>

    {asset.type === "monster" && <section className="fx-atlas-combat-editor" aria-label="إعدادات قتال Atlas">
      <div className="fx-atlas-editor-heading"><h4>إعدادات قتال Atlas</h4><small>hitFrame هو موضع attack يبدأ من 0، وليس رقم إطار Atlas.</small></div>
      {!combat ? <button type="button" onClick={createCombat}>إنشاء إعدادات قتال لهذا الأصل</button> : <>
        <div className="fx-atlas-combat-fields">
          <label>الاتجاه
            <select value={combat.facing || "right"} onChange={(event) => updateCombat("facing", event.target.value)}>
              <option value="right">يمين</option><option value="left">يسار</option>
            </select>
          </label>
          {[
            ["walkSpeed", "سرعة المشي"],
            ["range", "مدى الهجوم"],
            ["damage", "الضرر"],
            ["hitFrame", "hitFrame · موضع attack"],
            ["cooldownMs", "التبريد (ms)"],
            ["hurtImmunityMs", "مناعة الإصابة (ms)"]
          ].map(([field, label]) => <label key={field}>{label}
            <input type="number" min={field === "hitFrame" ? 0 : undefined} step="any"
              value={combat[field] ?? ""}
              onChange={(event) => updateCombat(field, event.target.value === "" ? "" : Number(event.target.value))} />
          </label>)}
        </div>
        <p className="fx-atlas-hit-position" aria-live="polite">
          hitFrame ÷ FPS: {hitPosition == null ? "—" : (hitPosition / attackFps).toFixed(3)} ثانية ·
          الزمن الفعلي مع مدد المواضع: {hitPositionTimeMs == null ? "—" : (hitPositionTimeMs / 1000).toFixed(3)} ثانية · FPS attack: {attackFps}
        </p>
        {invalidHitFrame && <p className="fx-help fx-warning" role="alert">hitFrame خارج نطاق تسلسل attack الحالي ({attackLength} موضعاً). عدّل حدود attack أو اختر موضعاً صالحاً قبل الحفظ.</p>}
        <button type="button" className="fx-atlas-danger-button" onClick={() => setCombat(null)}>إزالة إعدادات القتال</button>
      </>}
    </section>}

    {warnings.length > 0 && <div className="fx-atlas-editor-warnings" role="status">
      <b>تحذيرات مراجعة غير مانعة</b>
      <ul>{warnings.map((warning, index) => <li key={warning.code + warning.animationName + index}>{describeWarning(warning)}</li>)}</ul>
    </div>}

    <div className="fx-atlas-save-row">
      <span>سيُحفظ التعديل كمسودة بإصدار جديد؛ ملفات Atlas وJSON الأصلية لا تتغير.</span>
      <button type="button" disabled={busy || invalidHitFrame} onClick={saveEdits}>{busy ? "جارٍ الحفظ…" : "حفظ تعديلات Atlas"}</button>
      {revisionConflict && <button type="button" onClick={() => onSaved?.(asset.id)}>إعادة تحميل الإصدار الأحدث</button>}
    </div>
    {message && <p className="fx-help" role={revisionConflict ? "alert" : "status"}>{message}</p>}

    <div className="fx-atlas-all-frames-heading">
      <b>جميع إطارات Atlas ({frames.length})</b>
      <label>زووم جميع الإطارات · {Math.round(framesZoom * 100)}%
        <input aria-label="زووم جميع إطارات Atlas" type="range" min="50" max="400" step="10"
          value={Math.round(framesZoom * 100)} onChange={(event) => setFramesZoom(Number(event.target.value) / 100)} />
      </label>
    </div>
    <div className="fx-atlas-frame-list" aria-label="جميع إطارات Atlas المستخرجة">
      {frames.map((frame) => <FrameCanvas key={frame.name} image={image} frame={frame} zoom={framesZoom} selected={currentFrame?.name === frame.name} onSelect={() => {
        const frameName = String(frame.name ?? frame.index ?? frames.indexOf(frame));
        const position = timeline.findIndex((row) => frameReferenceName(row.reference) === frameName);
        if (position >= 0) choosePosition(position);
      }} />)}
    </div>
    <p className="fx-help">التسلسل يحافظ على ترتيب المراجع وتكراراتها ومددها؛ كل معاينة تستخدم إحداثيات إطار Atlas الفعلية، دون افتراض شبكة منتظمة.</p>
  </section>;
}
