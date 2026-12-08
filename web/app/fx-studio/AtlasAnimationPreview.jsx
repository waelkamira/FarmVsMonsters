"use client";

import NextImage from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildStudioAtlasAnimationRanges,
  buildStudioAtlasAnimationTimeline,
  getStudioAtlasAnimationWarnings,
  getStudioAtlasPositionTimeMs,
  getUnusedStudioAtlasFrames,
  moveStudioAtlasTimelinePosition,
  normalizeStudioAtlasPreviewScale,
  rebuildStudioAtlasAnimations,
  setStudioAtlasAnimationBoundary,
  snapStudioAtlasTimelinePosition
} from "../../game/studio/atlasPreview.mjs";

const TRACK_COLORS = ["#64d8b4", "#ffb86b", "#c6a0f6", "#7db8ff", "#ff8e9e", "#d7d76a", "#67c7d8", "#f08ccc"];
const TIMELINE_CELL_WIDTH = 88;

function drawAtlasFrame(context, image, frame, canvasWidth, canvasHeight, sizeScale = 1, flipX = false) {
  const logicalWidth = Number(frame.logicalWidth) || frame.width;
  const logicalHeight = Number(frame.logicalHeight) || frame.height;
  const scale = Math.min(canvasWidth / logicalWidth, canvasHeight / logicalHeight) * sizeScale;
  const width = logicalWidth * scale;
  const height = logicalHeight * scale;
  const offsetX = Number(frame.offsetX ?? frame.spriteSourceSize?.x) || 0;
  const offsetY = Number(frame.offsetY ?? frame.spriteSourceSize?.y) || 0;
  const logicalLeft = (canvasWidth - width) / 2;
  const logicalTop = canvasHeight - height;
  context.clearRect(0, 0, canvasWidth, canvasHeight);
  context.drawImage(
    image,
    frame.x, frame.y, frame.width, frame.height,
    logicalLeft + (flipX ? logicalWidth - offsetX - frame.width : offsetX) * scale,
    logicalTop + offsetY * scale,
    frame.width * scale,
    frame.height * scale
  );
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

function FrameCanvas({ image, frame, selected, onSelect, actionLabel }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !frame) return;
    const logicalWidth = Number(frame.logicalWidth) || frame.width;
    const logicalHeight = Number(frame.logicalHeight) || frame.height;
    const scale = Math.min(110 / logicalWidth, 92 / logicalHeight, 1);
    canvas.width = Math.max(1, Math.round(logicalWidth * scale));
    canvas.height = Math.max(1, Math.round(logicalHeight * scale));
    drawAtlasFrame(canvas.getContext("2d"), image, frame, canvas.width, canvas.height);
  }, [image, frame]);
  return <button type="button" className={"fx-atlas-frame" + (selected ? " is-active" : "")} onClick={onSelect} title={frame.name}>
    <canvas ref={canvasRef} aria-hidden="true" />
    <span>إطار Atlas {frame.index} · {frame.name}</span>
    <small>{frame.width}×{frame.height}{frame.trimmed ? " · إزاحة " + frame.offsetX + "," + frame.offsetY : ""}</small>
    {actionLabel && <b>{actionLabel}</b>}
  </button>;
}

function TimelineThumbnail({ image, frame, selected, position, atlasIndex, onSelect, isHit }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !frame) return;
    canvas.width = 72;
    canvas.height = 48;
    drawAtlasFrame(canvas.getContext("2d"), image, frame, canvas.width, canvas.height);
  }, [image, frame]);
  return <button type="button" className={"fx-atlas-timeline-position" + (selected ? " is-active" : "") + (isHit ? " is-hit" : "")}
    onClick={onSelect}
    aria-label={`الموضع ${position}، إطار Atlas ${atlasIndex ?? "مفقود"}${isHit ? "، hitFrame" : ""}`}>
    {frame ? <canvas ref={canvasRef} aria-hidden="true" /> : <span className="fx-atlas-missing-thumb">مفقود</span>}
    <span>الموضع {position}</span>
    <small>إطار Atlas {atlasIndex ?? "مفقود"}</small>
    {isHit && <b>HIT</b>}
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

function initialPreviewScale(asset) {
  if (asset.type === "monster") return Number(asset.monsterProfile?.widthScale) || 1;
  if (asset.type === "plant") return (Number(asset.combat?.sizePercent) || 100) / 100;
  return 1;
}

export default function AtlasAnimationPreview({ asset, onSaved }) {
  const source = asset.previewUrl || asset.path;
  const frames = useMemo(() => Array.isArray(asset.atlasFrames) ? asset.atlasFrames : [], [asset.atlasFrames]);
  const [image, setImage] = useState(null);
  const [animations, setAnimations] = useState(() => JSON.parse(JSON.stringify(asset.atlasAnimations || {})));
  const [timeline, setTimeline] = useState(() => buildStudioAtlasAnimationTimeline(asset.atlasAnimations || {}));
  const [ranges, setRanges] = useState(() => buildStudioAtlasAnimationRanges(asset.atlasAnimations || {}));
  const [animationName, setAnimationName] = useState(() => Object.keys(asset.atlasAnimations || {})[0] || "");
  const [framePosition, setFramePosition] = useState(() => {
    const first = Object.values(buildStudioAtlasAnimationRanges(asset.atlasAnimations || {}))[0];
    return first && first.end >= first.start ? first.start : 0;
  });
  const [combat, setCombat] = useState(() => initialCombat(asset));
  const [previewSettings, setPreviewSettings] = useState(() => ({
    revisionKey: `${asset.id}:${asset.revision || 1}`,
    scale: initialPreviewScale(asset),
    flipX: Boolean(asset.flipX)
  }));
  const [newAnimationName, setNewAnimationName] = useState("");
  const [renameValue, setRenameValue] = useState(() => Object.keys(asset.atlasAnimations || {})[0] || "");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [imageError, setImageError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revisionConflict, setRevisionConflict] = useState(false);
  const canvasRef = useRef(null);
  const framePositionRef = useRef(framePosition);
  const boundaryDragRef = useRef(null);

  useEffect(() => { framePositionRef.current = framePosition; }, [framePosition]);
  const revisionKey = `${asset.id}:${asset.revision || 1}`;
  const currentPreviewSettings = previewSettings.revisionKey === revisionKey
    ? previewSettings
    : { revisionKey, scale: initialPreviewScale(asset), flipX: Boolean(asset.flipX) };
  const previewScale = currentPreviewSettings.scale;
  const flipX = currentPreviewSettings.flipX;
  const names = Object.keys(animations);
  const selectedClip = animations[animationName] || null;
  const selectedRange = ranges[animationName] || { start: 0, end: -1 };
  const selectedLength = Math.max(0, selectedRange.end - selectedRange.start + 1);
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
  const currentFrame = currentRow ? findAtlasFrame(currentRow.reference, frames) : null;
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
    setPreviewSettings({ revisionKey, scale, flipX });
  }

  function togglePreviewDirection() {
    setPreviewSettings({ revisionKey, scale: previewScale, flipX: !flipX });
  }

  useEffect(() => {
    let active = true;
    const atlasImage = new Image();
    atlasImage.onload = () => { if (active) { setImage(atlasImage); setImageError(""); } };
    atlasImage.onerror = () => { if (active) { setImage(null); setImageError("تعذر تحميل صورة Atlas الأصلية."); } };
    atlasImage.src = source;
    return () => { active = false; atlasImage.onload = null; atlasImage.onerror = null; };
  }, [source, asset.atlasFormat]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !currentFrame) return;
    canvas.width = 420;
    canvas.height = 300;
    drawAtlasFrame(canvas.getContext("2d"), image, currentFrame, canvas.width, canvas.height, previewScale, flipX);
  }, [image, currentFrame, previewScale, flipX]);

  useEffect(() => {
    if (!playing || selectedLength < 1) return undefined;
    let request = 0;
    let previous = performance.now();
    let elapsed = 0;
    let position = Math.max(selectedRange.start, Math.min(selectedRange.end, framePositionRef.current));
    const advance = (now) => {
      elapsed += now - previous;
      previous = now;
      let guard = 0;
      while (guard++ < selectedLength + 1) {
        const row = timeline[position];
        const duration = Number(row?.durationMs) ||
          1000 / (Number(selectedClip?.fps ?? asset.atlasFrameConfig?.fps) || 10);
        if (elapsed < duration / speed) break;
        elapsed -= duration / speed;
        position = moveStudioAtlasTimelinePosition(position, 1, selectedRange.start, selectedRange.end);
      }
      setFramePosition(position);
      request = requestAnimationFrame(advance);
    };
    request = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(request);
  }, [playing, selectedLength, selectedRange.start, selectedRange.end, timeline, selectedClip, speed, asset.atlasFrameConfig?.fps]);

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

  function moveBoundaryFromPointer(event, track, drag = boundaryDragRef.current) {
    if (!drag || drag.pointerId !== event.pointerId || !timeline.length) return;
    const rect = track.getBoundingClientRect();
    const position = snapStudioAtlasTimelinePosition(event.clientX, rect.left, rect.width, timeline.length);
    setBoundaryAtPosition(drag.name, drag.field, position);
  }

  function beginBoundaryDrag(event, name, field) {
    if (!timeline.length) return;
    event.preventDefault();
    const track = event.currentTarget.parentElement;
    if (!track) return;
    const drag = { name, field, pointerId: event.pointerId };
    boundaryDragRef.current = drag;
    setAnimationName(name);
    setRenameValue(name);
    event.currentTarget.setPointerCapture(event.pointerId);
    moveBoundaryFromPointer(event, track, drag);
  }

  function finishBoundaryDrag(event) {
    if (boundaryDragRef.current?.pointerId === event.pointerId) boundaryDragRef.current = null;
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
      setPlaying((value) => !value);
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
    const nextAnimations = { ...animations };
    const nextRanges = { ...ranges };
    delete nextAnimations[animationName];
    delete nextRanges[animationName];
    const nextName = Object.keys(nextAnimations)[0] || "";
    setAnimations(nextAnimations);
    setRanges(nextRanges);
    setAnimationName(nextName);
    setRenameValue(nextName);
    setMessage("");
    const nextRange = nextRanges[nextName];
    if (nextRange?.end >= nextRange?.start) setFramePosition(nextRange.start);
    if (!nextName) setPlaying(false);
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

      const sizePercent = Math.round(previewScale * 100);
      const scaleChanged = asset.type === "monster"
        ? Number(asset.monsterProfile?.widthScale ?? 1) !== sizePercent / 100 ||
          Number(asset.monsterProfile?.heightScale ?? 1) !== sizePercent / 100
        : asset.type === "plant" && Number(asset.combat?.sizePercent ?? 100) !== sizePercent;
      if (scaleChanged) {
        const profileType = asset.type === "monster" ? "monsterProfile" : "plantCombat";
        const profile = asset.type === "monster"
          ? { ...(asset.monsterProfile || {}), widthScale: sizePercent / 100, heightScale: sizePercent / 100 }
          : { ...(asset.combat || {}), sizePercent };
        await persist({
          id: asset.id,
          operation: "set-authoring-profile",
          profileType,
          profile,
          expectedRevision: Number(latestAsset.revision) || 1
        });
      }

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
      setMessage("تم حفظ الحركات والمقياس والاتجاه بإصدار Studio جديد.");
    } catch (refreshError) {
      setMessage("تم الحفظ، لكن تعذر تحديث بيانات الأصل المعروضة: " + (refreshError.message || "خطأ غير معروف."));
    } finally {
      setBusy(false);
    }
  }

  if (!frames.length) return null;
  const selectedAtlasFrameIndex = currentFrame ? atlasFrameIndex(currentFrame, frames) : -1;
  const currentAttackPosition = ranges.attack && framePosition >= ranges.attack.start && framePosition <= ranges.attack.end
    ? framePosition - ranges.attack.start : null;
  const hitPosition = combat && combat.hitFrame !== "" && Number.isInteger(Number(combat.hitFrame))
    ? Number(combat.hitFrame) : null;
  const hitPositionTimeMs = hitPosition == null
    ? null : getStudioAtlasPositionTimeMs(rebuiltAnimations.attack, hitPosition, attackFps);

  return <section className="fx-atlas-preview" aria-label="محرر حركات Atlas" tabIndex={0} onKeyDown={handleEditorKeyDown}>
    <div className="fx-atlas-preview-heading">
      <div><small>المصدر الأصلي والمعاينة الدقيقة</small><h3>محرر حركات Atlas ومعاينتها</h3></div>
      <span>{frames.length} إطار Atlas · الإصدار {asset.revision || 1}</span>
    </div>
    <div className="fx-atlas-source">
      <div className="fx-atlas-source-image-wrap">
        <b>صورة Atlas الأصلية</b>
        <NextImage className="fx-atlas-source-image" src={source} alt={"Atlas الأصلي لـ " + (asset.name || asset.id)} width={500} height={300} unoptimized />
      </div>
      <div className="fx-atlas-player">
        <b>معاينة الشخصية</b>
        {(asset.type === "monster" || asset.type === "plant") && <div className="fx-atlas-appearance-controls">
          <label>حجم المعاينة · {Math.round(previewScale * 100)}%
            <input type="range" min="50" max="200" step="1"
              value={Math.max(50, Math.min(200, Math.round(previewScale * 100)))}
              onChange={(event) => setPreviewScale(normalizeStudioAtlasPreviewScale(Number(event.target.value) / 100))} />
          </label>
          <button type="button" aria-pressed={flipX} onClick={togglePreviewDirection}>
            {flipX ? "إلغاء عكس الاتجاه" : "عكس الاتجاه"}
          </button>
        </div>}
        <div className="fx-atlas-stage">
          {imageError ? <p role="alert">{imageError}</p> : currentFrame ? <canvas ref={canvasRef} aria-label={`إطار Atlas ${selectedAtlasFrameIndex}، الموضع ${currentSequencePosition ?? "—"}`} /> : <p role="alert">مرجع الموضع الحالي غير موجود في بيانات Atlas.</p>}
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
          <button type="button" disabled={selectedLength < 1} onClick={() => setPlaying((value) => !value)}>{playing ? "إيقاف مؤقت" : "تشغيل الحركة المحددة"}</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => {
            setPlaying(false);
            setFramePosition(moveStudioAtlasTimelinePosition(framePosition, -1, selectedRange.start, selectedRange.end));
          }}>خطوة للخلف</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => {
            setPlaying(false);
            setFramePosition(moveStudioAtlasTimelinePosition(framePosition, 1, selectedRange.start, selectedRange.end));
          }}>خطوة للأمام</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => { setPlaying(false); setFramePosition(selectedRange.start); }}>إيقاف وإرجاع للبداية</button>
          <label>سرعة التشغيل
            <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
              <option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option>
              <option value="1.5">1.5×</option><option value="2">2×</option>
            </select>
          </label>
        </div>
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

    <section className="fx-atlas-animation-editor" aria-label="حدود الحركات">
      <div className="fx-atlas-editor-heading"><h4>الحركات وحدودها</h4><small>المواضع والفهارس تبدأ من 0؛ يمكن أن تتداخل حدود الحركات أو تترك فجوات.</small></div>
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
      <div className="fx-atlas-animation-actions">
        <label>اسم الحركة الجديدة<input value={newAnimationName} onChange={(event) => setNewAnimationName(event.target.value)} maxLength={80} /></label>
        <button type="button" onClick={addAnimation}>إضافة حركة من الموضع الحالي</button>
      </div>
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

    <section className="fx-atlas-timeline-editor" aria-label="شريط مواضع الحركات">
      <h4>شريط المواضع المشتق من تسلسلات الحركات</h4>
      <div className="fx-atlas-position-actions">
        <span>موضع التسلسل: {currentSequencePosition ?? "غير مرتبط"} · موضع الشريط: {framePosition}</span>
        <button type="button" disabled={!animationName || !timeline.length} onClick={() => setBoundaryAtPosition(animationName, "start", framePosition)}>ابدأ هنا</button>
        <button type="button" disabled={!animationName || !timeline.length} onClick={() => setBoundaryAtPosition(animationName, "end", framePosition)}>انتهِ هنا</button>
        <button type="button" disabled={!combat || currentAttackPosition == null} onClick={() => {
          setCombat((current) => current ? { ...current, hitFrame: currentAttackPosition } : current);
        }}>hitFrame هنا</button>
      </div>
      <div className="fx-atlas-timeline-scroll">
        <div className="fx-atlas-timeline-strip" style={{ "--position-count": timeline.length }}>
          {timeline.map((row, position) => {
            const owners = Object.entries(ranges).filter(([, range]) => position >= range.start && position <= range.end).map(([name]) => name);
            const owner = owners.includes(animationName) ? animationName : owners[0] || row.animationName;
            const ownerRange = ranges[owner];
            const localPosition = ownerRange && position >= ownerRange.start && position <= ownerRange.end ? position - ownerRange.start : null;
            const atlasFrame = findAtlasFrame(row.reference, frames);
            const atlasIndex = atlasFrame ? atlasFrameIndex(atlasFrame, frames) : null;
            const isHit = owner === "attack" && localPosition != null && Number(combat?.hitFrame) === localPosition;
            return <TimelineThumbnail key={position} image={image} frame={atlasFrame} selected={position === framePosition}
              position={localPosition ?? position} atlasIndex={atlasIndex} isHit={isHit}
              onSelect={() => choosePosition(position, owner)} />;
          })}
        </div>
        {names.map((name, index) => {
          const range = ranges[name] || { start: 0, end: -1 };
          const length = Math.max(0, range.end - range.start + 1);
          const start = Math.max(0, Math.min(timeline.length - 1, range.start));
          const end = Math.max(0, Math.min(timeline.length - 1, range.end));
          const color = TRACK_COLORS[index % TRACK_COLORS.length];
          return <div className={"fx-atlas-range-row" + (name === animationName ? " is-selected" : "")} key={name} style={{ "--track-color": color }}>
            <div className="fx-atlas-range-row-title">
              <button type="button" onClick={() => { setAnimationName(name); setRenameValue(name); setPlaying(false); }}>{name}</button>
              <span>{length ? `نطاق الشريط ${range.start}–${range.end}` : "فارغة"}</span>
            </div>
            <div className="fx-atlas-range-track" style={{ "--position-count": timeline.length, width: timeline.length * TIMELINE_CELL_WIDTH }}
              onPointerMove={(event) => moveBoundaryFromPointer(event, event.currentTarget)}
              onPointerUp={finishBoundaryDrag}
              onPointerCancel={finishBoundaryDrag}>
              {length > 0 && <span className="fx-atlas-range-selection"
                style={{ left: start * TIMELINE_CELL_WIDTH, width: length * TIMELINE_CELL_WIDTH }} />}
              <button type="button" className="fx-atlas-range-handle is-start" disabled={!timeline.length}
                style={{ left: start * TIMELINE_CELL_WIDTH + TIMELINE_CELL_WIDTH / 2 }}
                aria-label={`بداية ${name} · موضع الشريط ${start}`}
                onPointerDown={(event) => beginBoundaryDrag(event, name, "start")}
                title={`بداية ${name} · موضع الشريط ${start}`} />
              <button type="button" className="fx-atlas-range-handle is-end" disabled={!timeline.length}
                style={{ left: end * TIMELINE_CELL_WIDTH + TIMELINE_CELL_WIDTH / 2 }}
                aria-label={`نهاية ${name} · موضع الشريط ${end}`}
                onPointerDown={(event) => beginBoundaryDrag(event, name, "end")}
                title={`نهاية ${name} · موضع الشريط ${end}`} />
            </div>
          </div>;
        })}
      </div>
      {timeline.length === 0 && <p>لا توجد مواضع بعد؛ أضف حركة ومرجع إطار Atlas.</p>}
    </section>

    <section className="fx-atlas-unused-frames" aria-label="إطارات Atlas غير المستخدمة">
      <h4>إطارات Atlas غير المستخدمة ({unusedFrames.length})</h4>
      <div className="fx-atlas-frame-list">
        {unusedFrames.map((frame) => <FrameCanvas key={frame.name} image={image} frame={frame} selected={false} onSelect={() => addUnusedFrame(frame)} actionLabel="إضافة إلى الحركة المحددة" />)}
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

    <div className="fx-atlas-frame-list" aria-label="جميع إطارات Atlas المستخرجة">
      {frames.map((frame) => <FrameCanvas key={frame.name} image={image} frame={frame} selected={currentFrame?.name === frame.name} onSelect={() => {
        const frameName = String(frame.name ?? frame.index ?? frames.indexOf(frame));
        const position = timeline.findIndex((row) => frameReferenceName(row.reference) === frameName);
        if (position >= 0) choosePosition(position);
      }} />)}
    </div>
    <p className="fx-help">التسلسل يحافظ على ترتيب المراجع وتكراراتها ومددها؛ كل معاينة تستخدم إحداثيات إطار Atlas الفعلية، دون افتراض شبكة منتظمة.</p>
  </section>;
}
