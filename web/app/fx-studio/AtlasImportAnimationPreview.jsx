"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createAtlasAudioCuePlayer, resolveAtlasAudioPreviewCues } from "../../game/studio/atlasAudioCues.mjs";

import {
  getStudioAtlasAnimationWarnings,
  getStudioAtlasPositionTimeMs,
  getStudioAtlasPreviewFrame,
  normalizeStudioAtlasPreviewScale
} from "../../game/studio/atlasPreview.mjs";
import {
  copyStudioAtlasAnimationFrame,
  createStudioAtlasAnimation,
  deleteStudioAtlasAnimation,
  insertStudioAtlasAnimationFrame,
  moveStudioAtlasAnimationFrame,
  removeStudioAtlasAnimationFrame,
  renameStudioAtlasAnimation,
  redoStudioAtlasAnimationHistory,
  recordStudioAtlasAnimationHistory,
  reorderStudioAtlasAnimationFrame,
  undoStudioAtlasAnimationHistory,
  updateStudioAtlasAnimationFrameDuration,
  updateStudioAtlasAnimationSettings,
  validateStudioAtlasAnimationEditor,
  getStudioAtlasAnimationSuggestions,
  inspectStudioAtlasAnimationReadiness,
  stepStudioAtlasAnimationPosition,
  setStudioAtlasAnimationFrameRange
} from "../../game/studio/atlasAnimationEditor.mjs";

function displayMessage(value, fallback = "") {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value instanceof Error && typeof value.message === "string") return value.message;
  if (value && typeof value === "object") {
    if (typeof value.message === "string" && value.message) return value.message;
    if (typeof value.data === "string" && value.data) return value.data;
    if (typeof value.data?.message === "string" && value.data.message) return value.data.message;
  }
  return fallback;
}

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
  const raw = reference && typeof reference === "object"
    ? (reference.frame ?? reference.name ?? reference.index)
    : reference;
  if (typeof raw === "number" && Number.isInteger(raw)) return frames[raw] || null;
  const name = frameReferenceName(reference);
  if (name == null) return null;
  return frames.find((frame, index) =>
    String(frame.name ?? index) === name || String(frame.index ?? index) === name
  ) || null;
}

function AudioWaveform({ source }) {
  const [bars, setBars] = useState([]);
  useEffect(() => {
    let active = true;
    let context = null;
    async function decode() {
      if (!source || typeof window === "undefined") { setBars([]); return; }
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) { setBars([]); return; }
      try {
        const response = await fetch(source);
        if (!response.ok) throw new Error("تعذر قراءة ملف الصوت لرسم الموجة.");
        const data = await response.arrayBuffer();
        context = new AudioContextConstructor();
        const decoded = await context.decodeAudioData(data);
        const peaks = Array.from({ length: 64 }, (_, bucket) => {
          const start = Math.floor(bucket * decoded.length / 64);
          const end = Math.max(start + 1, Math.floor((bucket + 1) * decoded.length / 64));
          let peak = 0;
          for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
            const samples = decoded.getChannelData(channel);
            for (let sample = start; sample < end; sample += 1) peak = Math.max(peak, Math.abs(samples[sample] || 0));
          }
          return Math.max(4, Math.round(peak * 100));
        });
        if (active) setBars(peaks);
      } catch {
        if (active) setBars([]);
      } finally {
        if (context && context.state !== "closed") context.close().catch(() => {});
      }
    }
    decode();
    return () => { active = false; };
  }, [source]);
  return <div className="fx-atlas-animation-audio-waveform" aria-hidden="true">
    {bars.map((height, index) => <i key={index} style={{ height: height + "%" }} />)}
  </div>;
}

function atlasFrameIndex(frame, frames) {
  const declared = Number(frame?.index);
  return frame?.index != null && Number.isInteger(declared) ? declared : frames.indexOf(frame);
}

function frameReference(frame, frames) {
  const index = frames.indexOf(frame);
  return { frame: String(frame.name ?? frame.index ?? index) };
}

function FrameCanvas({ image, frame, selected, onSelect, actionLabel, frameNumber = null, zoom = 1, maxWidth = 110, maxHeight = 92, compact = false }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !frame) return;
    const logicalWidth = Number(frame.logicalWidth) || frame.width;
    const logicalHeight = Number(frame.logicalHeight) || frame.height;
    const scale = Math.min((maxWidth * zoom) / logicalWidth, (maxHeight * zoom) / logicalHeight);
    canvas.width = Math.max(1, Math.round(logicalWidth * scale));
    canvas.height = Math.max(1, Math.round(logicalHeight * scale));
    drawAtlasFrame(canvas.getContext("2d"), image, frame, canvas.width, canvas.height);
  }, [image, frame, zoom, maxWidth, maxHeight]);
  const frameClassName = "fx-atlas-frame" + (selected ? " is-active" : "") + (compact ? " is-compact" : "");
  if (compact) return <div className={frameClassName} style={{ "--atlas-frame-zoom": zoom }} aria-hidden="true">
    <canvas ref={canvasRef} />
  </div>;
  return <button type="button" className={frameClassName} style={{ "--atlas-frame-zoom": zoom }} onClick={onSelect} title={frame.name}>
    <canvas ref={canvasRef} aria-hidden="true" />
    <span>{frameNumber == null ? `إطار Atlas ${frame.index ?? frame.name}` : `الإطار ${frameNumber}`}{frame.name ? ` · ${frame.name}` : ""}</span>
    <small>{frame.width}×{frame.height}{frame.trimmed ? " · إزاحة " + frame.offsetX + "," + frame.offsetY : ""}</small>
    {actionLabel && <b>{actionLabel}</b>}
  </button>;
}

function AtlasFrameTimeline({ frames, frameUsage, currentFrame, currentSequencePosition, animationName, selectedClip, image, onSeek, onAdd }) {
  const currentSequenceIndex = Number.isInteger(currentSequencePosition) ? currentSequencePosition : -1;
  const [showUsedOnly, setShowUsedOnly] = useState(false);
  const visibleFrames = showUsedOnly
    ? frames.filter((frame, index) => (frameUsage[String(frame.name ?? frame.index ?? index)] || []).length > 0)
    : frames;
  return <section className="fx-atlas-frame-timeline" aria-label="المسار الزمني لجميع إطارات Atlas">
    <header className="fx-atlas-frame-timeline-heading">
      <div><strong>المسار الزمني لجميع الإطارات</strong>
        <small>{frames.length} إطار Atlas · الحركة الحالية: {animationName || "غير محددة"} · الإطار النشط: {currentSequenceIndex >= 0 ? currentSequenceIndex + 1 : "—"}</small></div>
      <label><input type="checkbox" checked={showUsedOnly} onChange={(event) => setShowUsedOnly(event.target.checked)} /> إظهار الإطارات المستخدمة فقط</label>
    </header>
    <div className="fx-atlas-frame-timeline-track" role="list" aria-label="إطارات Atlas مرتبة">
      {visibleFrames.map((frame) => {
        const atlasIndex = frames.indexOf(frame);
        const key = String(frame.name ?? frame.index ?? atlasIndex);
        const usedBy = frameUsage[key] || [];
        const sequenceIndex = Array.isArray(selectedClip?.frames)
          ? selectedClip.frames.findIndex((reference) => findAtlasFrame(reference, frames) === frame)
          : -1;
        const active = frame === currentFrame && sequenceIndex >= 0;
        return <article className={"fx-atlas-frame-timeline-item" + (active ? " is-current" : "")} key={key} role="listitem">
          <button type="button" className="fx-atlas-frame-timeline-select" onClick={() => sequenceIndex >= 0 && onSeek(sequenceIndex)}
            disabled={sequenceIndex < 0} aria-current={active ? "step" : undefined}
            title={sequenceIndex >= 0 ? "الانتقال إلى هذا الإطار في " + animationName : "هذا الإطار غير موجود في الحركة الحالية"}>
            <FrameCanvas image={image} frame={frame} selected={active} compact maxWidth={72} maxHeight={74}/>
            <strong>#{Number.isInteger(Number(frame.index)) ? Number(frame.index) + 1 : atlasIndex + 1}</strong>
            <small>{frame.name || "إطار " + (atlasIndex + 1)}</small>
            <small className="fx-atlas-frame-timeline-membership">{usedBy.length ? usedBy.join("، ") : "غير مستخدم"}</small>
          </button>
          {sequenceIndex < 0 && <button type="button" className="fx-atlas-frame-timeline-add" onClick={() => onAdd(frame)} disabled={!animationName}>إضافة إلى {animationName || "الحركة"}</button>}
        </article>;
      })}
    </div>
    <footer className="fx-atlas-frame-timeline-help">الإطار المضيء هو موضع التشغيل الحالي. اختر إطاراً من الحركة الحالية للانتقال إليه، أو أضف إطاراً آخر إلى الحركة بزر الإضافة.</footer>
  </section>;
}

function readAtlasDragPayload(event) {
  try {
    const raw = event.dataTransfer?.getData("text/plain");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function AnimationCard({
  name, clip, frames, image, animationNames, selected, selectedSequencePosition,
  onSelect, onSelectFrame, onRename, onDelete, onInsert, onRemove, onReorder,
  onSettings, onDuration, onDropLibraryFrame, onCopy, onMove,
  importMode = false, onRange, audioFiles = [], onAudioCueChange, onAudioCueRemove
}) {
  const [renameValue, setRenameValue] = useState(name);
  const [transferTarget, setTransferTarget] = useState("");
  const sequence = Array.isArray(clip?.frames) ? clip.frames : [];
  const selectedAtlasIndices = sequence.map((reference) => {
    const frame = findAtlasFrame(reference, frames);
    return frame ? atlasFrameIndex(frame, frames) : null;
  }).filter(Number.isInteger);
  const currentRangeStart = selectedAtlasIndices.length ? Math.min(...selectedAtlasIndices) : 0;
  const currentRangeEnd = selectedAtlasIndices.length ? Math.max(...selectedAtlasIndices) : 0;
  const [rangeStartDraft, setRangeStartDraft] = useState(null);
  const [rangeEndDraft, setRangeEndDraft] = useState(null);
  const frameStripRef = useRef(null);
  const audioTrackViewportRef = useRef(null);
  const rangeStart = rangeStartDraft ?? currentRangeStart;
  const rangeEnd = rangeEndDraft ?? currentRangeEnd;

  function handleDrop(event, index) {
    event.preventDefault();
    event.stopPropagation();
    const payload = readAtlasDragPayload(event);
    if (!payload) return;
    if (payload.type === "atlas-library-frame") {
      onDropLibraryFrame(name, payload.frameName, index);
    } else if (payload.type === "atlas-clip-frame") {
      if (payload.animationName === name) {
        onReorder(name, payload.sourceIndex, Math.min(index, Math.max(0, sequence.length - 1)));
      } else {
        onCopy(payload.animationName, payload.sourceIndex, name, index);
      }
    }
  }

  return <article className={"fx-atlas-animation-card" + (selected ? " is-selected" : "")}
    onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDrop(event, sequence.length)}>
    <header className="fx-atlas-animation-card-header">
      <button type="button" className="fx-atlas-animation-card-title" onClick={onSelect}>{name}</button>
      <span>{sequence.length} إطار</span>
      <button type="button" className="fx-atlas-danger-button" onClick={() => onDelete(name)}>حذف الحركة</button>
    </header>
    <div className="fx-atlas-animation-card-settings">
      <label>اسم الحركة<input value={renameValue} maxLength={80} onChange={(event) => setRenameValue(event.target.value)} /></label>
      <button type="button" disabled={!renameValue.trim() || renameValue.trim() === name} onClick={() => onRename(name, renameValue)}>إعادة تسمية</button>
      <label>FPS<input type="number" min="0.01" max="60" step="0.1" value={clip?.fps ?? 10}
        onChange={(event) => onSettings(name, { fps: event.target.value === "" ? "" : Number(event.target.value) })} /></label>
      <label className="fx-atlas-loop-setting"><input type="checkbox" checked={clip?.loop === true}
        onChange={(event) => onSettings(name, { loop: event.target.checked })} /> تكرار الحركة</label>
      <label>نسخ/نقل الإطار إلى
        <select value={transferTarget} onChange={(event) => setTransferTarget(event.target.value)}>
          <option value="">اختر حركة أخرى</option>
          {animationNames.filter((candidate) => candidate !== name).map((candidate) =>
            <option key={candidate} value={candidate}>{candidate}</option>)}
        </select>
      </label>
    </div>
    {importMode && <div className="fx-atlas-animation-range" aria-label={"نطاق إطارات الحركة " + name}>
      <strong>نطاق الحركة على Atlas</strong>
      <label>إطار البداية (0-based)
        <input type="number" min="0" max={Math.max(0, ...frames.map((frame, index) => atlasFrameIndex(frame, frames) >= 0 ? atlasFrameIndex(frame, frames) : index))}
          value={rangeStart} onChange={(event) => setRangeStartDraft(event.target.value === "" ? "" : Number(event.target.value))} />
      </label>
      <label>إطار النهاية (0-based)
        <input type="number" min="0" max={Math.max(0, ...frames.map((frame, index) => atlasFrameIndex(frame, frames) >= 0 ? atlasFrameIndex(frame, frames) : index))}
          value={rangeEnd} onChange={(event) => setRangeEndDraft(event.target.value === "" ? "" : Number(event.target.value))} />
      </label>
      <button type="button" disabled={!frames.length || rangeStart === "" || rangeEnd === "" || !Number.isInteger(Number(rangeStart)) || !Number.isInteger(Number(rangeEnd)) || Number(rangeStart) < 0 || Number(rangeEnd) < Number(rangeStart)}
        onClick={() => { onRange?.(name, Number(rangeStart), Number(rangeEnd)); setRangeStartDraft(null); setRangeEndDraft(null); }}>تطبيق النطاق الشامل</button>
      <small>سيتم استخدام جميع إطارات Atlas من البداية إلى النهاية، مع الحفاظ على مدد الإطارات المطابقة. لا تتغير الحركات الأخرى.</small>
    </div>}
    <div ref={frameStripRef} className="fx-atlas-animation-card-frames" style={{ "--atlas-frame-count": Math.max(1, sequence.length) }} aria-label={"إطارات الحركة " + name}
      onScroll={(event) => { if (audioTrackViewportRef.current && audioTrackViewportRef.current.scrollLeft !== event.currentTarget.scrollLeft) audioTrackViewportRef.current.scrollLeft = event.currentTarget.scrollLeft; }}
      onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDrop(event, sequence.length)}>
      <div className="fx-atlas-import-frame-ruler" aria-hidden="true">
        {sequence.map((_, index) => <span key={"ruler-" + name + "-" + index}>{index === 0 || (index + 1) % 4 === 0 ? index + 1 : ""}</span>)}
      </div>
      {sequence.map((reference, index) => {
        const frame = findAtlasFrame(reference, frames);
        return <div className="fx-atlas-animation-card-frame" key={name + ":" + index + ":" + frameReferenceName(reference)}
          draggable onDragStart={(event) => {
            event.dataTransfer.effectAllowed = "copyMove";
            event.dataTransfer.setData("text/plain", JSON.stringify({ type: "atlas-clip-frame", animationName: name, sourceIndex: index }));
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => handleDrop(event, index)}>
          <small className="fx-atlas-import-frame-index">{index + 1}</small>
          {frame ? <FrameCanvas image={image} frame={frame} selected={selected && selectedSequencePosition === index}
            onSelect={() => onSelectFrame(name, index)} />
            : <span className="fx-help fx-warning">مرجع مفقود: {frameReferenceName(reference) || "—"}</span>}
          <label className="fx-atlas-frame-duration">مدة الإطار · ms
            <input type="number" min="16" max="2000" step="1"
              value={clip?.frameDurationsMs?.[index] ?? reference?.durationMs ?? reference?.duration ?? Math.min(2000, Math.max(16, Math.round(1000 / (Number(clip?.fps) || 10))))}
              onChange={(event) => {
                if (event.target.value !== "") onDuration(name, index, Number(event.target.value));
              }} />
          </label>
          <div className="fx-atlas-animation-card-frame-actions">
            <button type="button" disabled={index === 0} onClick={() => onReorder(name, index, index - 1)} aria-label={"تحريك الإطار " + (index + 1) + " للأعلى"}>↑</button>
            <button type="button" disabled={index === sequence.length - 1} onClick={() => onReorder(name, index, index + 1)} aria-label={"تحريك الإطار " + (index + 1) + " للأسفل"}>↓</button>
            <button type="button" className="fx-atlas-danger-button" onClick={() => onRemove(name, index)}>إزالة</button>
            <button type="button" disabled={!transferTarget} onClick={() => onCopy(name, index, transferTarget)}>نسخ</button>
            <button type="button" className="fx-atlas-danger-button" disabled={!transferTarget} onClick={() => onMove(name, index, transferTarget)}>نقل</button>
          </div>
        </div>;
      })}
      {sequence.length === 0 && <p className="fx-help fx-warning">هذه الحركة فارغة؛ أضف إطاراً قبل الحفظ.</p>}
      <div className="fx-atlas-drop-hint">اسحب إطاراً من المكتبة هنا لإضافته إلى الحركة</div>
    </div>
    {audioFiles.filter((entry) => String(entry.state || "").toLowerCase() === String(name).toLowerCase()).map((entry) => {
      const cueIndex = audioFiles.indexOf(entry);
      const frameCount = sequence.length;
      const frameIndex = Math.max(0, Math.min(Math.max(0, frameCount - 1), Number(entry.frameIndex) || 0));
      const position = frameCount > 1 ? (frameIndex / (frameCount - 1)) * 100 : 0;
      const cueName = entry.file?.name || entry.name || entry.assetId || entry.key || "صوت الحركة";
      let derivedEndFrameIndex = Math.max(0, frameCount - 1);
      if (entry.durationMs != null && Number.isFinite(Number(entry.durationMs))) {
        let elapsedDuration = 0;
        for (let frame = frameIndex; frame < frameCount; frame += 1) {
          const reference = sequence[frame];
          const duration = Number(clip?.frameDurationsMs?.[frame] ?? reference?.durationMs ?? reference?.duration ?? 1000 / (Number(clip?.fps) || 10));
          elapsedDuration += Number.isFinite(duration) && duration > 0 ? duration : 1000 / (Number(clip?.fps) || 10);
          derivedEndFrameIndex = frame;
          if (elapsedDuration >= Number(entry.durationMs)) break;
        }
      }
      const audioEndFrameIndex = Math.max(frameIndex, Math.min(Math.max(frameIndex, frameCount - 1),
        Number.isInteger(Number(entry.endFrameIndex)) ? Number(entry.endFrameIndex) : derivedEndFrameIndex));
      const moveCue = (event) => {
        if (!frameCount || !onAudioCueChange) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / Math.max(1, bounds.width)));
        const nextFrame = Math.min(frameCount - 1, Math.round(ratio * Math.max(0, frameCount - 1)));
        let atMs = 0;
        for (let frame = 0; frame < nextFrame; frame += 1) {
          const reference = sequence[frame];
          const duration = Number(clip?.frameDurationsMs?.[frame] ?? reference?.durationMs ?? reference?.duration ?? 1000 / (Number(clip?.fps) || 10));
          atMs += Number.isFinite(duration) && duration > 0 ? duration : 1000 / (Number(clip?.fps) || 10);
        }
        onAudioCueChange(cueIndex, { frameIndex: nextFrame, atMs: Math.round(atMs * 1000) / 1000 });
      };
      return <div className="fx-atlas-animation-audio-row" key={entry.id || entry.assetId || entry.key || cueName + cueIndex}>
        <div className="fx-atlas-animation-audio-label">
          <strong title={cueName}>{cueName}</strong>
          <small>{frameCount ? `إطار ${frameIndex + 1} / ${frameCount}` : "لا توجد إطارات"}</small>
        </div>
        <div ref={audioTrackViewportRef} className="fx-atlas-animation-audio-track-viewport" onScroll={(event) => { if (frameStripRef.current && frameStripRef.current.scrollLeft !== event.currentTarget.scrollLeft) frameStripRef.current.scrollLeft = event.currentTarget.scrollLeft; }}>
        <div className="fx-atlas-animation-audio-track" style={{ width: Math.max(240, frameCount * (importMode ? 97 : 132)) + "px", "--atlas-audio-frame-count": Math.max(1, frameCount) }}
          role="slider" tabIndex={frameCount ? 0 : -1}
          aria-label={`موضع صوت ${cueName} في حركة ${name}`}
          aria-valuemin={0} aria-valuemax={Math.max(0, frameCount - 1)} aria-valuenow={frameIndex}
          onPointerDown={(event) => { if (!frameCount) return; event.currentTarget.setPointerCapture?.(event.pointerId); moveCue(event); }}
          onPointerMove={(event) => { if (event.buttons === 1 && frameCount) moveCue(event); }}
          onKeyDown={(event) => {
            if (!frameCount || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === "Home" ? 0 : event.key === "End" ? frameCount - 1
              : Math.max(0, Math.min(frameCount - 1, frameIndex + (event.key === "ArrowRight" ? 1 : -1)));
            let atMs = 0;
            for (let frame = 0; frame < next; frame += 1) {
              const reference = sequence[frame];
              const duration = Number(clip?.frameDurationsMs?.[frame] ?? reference?.durationMs ?? reference?.duration ?? 1000 / (Number(clip?.fps) || 10));
              atMs += Number.isFinite(duration) && duration > 0 ? duration : 1000 / (Number(clip?.fps) || 10);
            }
            onAudioCueChange?.(cueIndex, { frameIndex: next, atMs: Math.round(atMs * 1000) / 1000 });
          }}>
          <AudioWaveform source={entry.previewUrl || entry.path || ""} />
          <span className="fx-atlas-animation-audio-playhead" style={{ left: position + "%" }} />
          <button type="button" className="fx-atlas-audio-repeat-indicator" aria-label="تبديل تكرار الصوت" aria-pressed={entry.loop === true} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onAudioCueChange?.(cueIndex, { loop: entry.loop !== true }); }}>↻</button>
          <small>اسحب الموجة لتحديد إطار بدء الصوت</small>
        </div>
        </div>
        <div className="fx-atlas-animation-audio-actions">
          {entry.previewUrl || entry.path ? <audio controls preload="none" loop={entry.loop === true} src={entry.previewUrl || entry.path} ref={(element) => { if (element) element.volume = Math.max(0, Math.min(1, Number(entry.volume ?? 1))); }} /> : null}
          <label>بداية الصوت · إطار
            <input aria-label="إطار بداية الصوت" type="number" min="1" max={Math.max(1, frameCount)}
              value={frameIndex + 1}
              onChange={(event) => {
                if (event.target.value === "") return;
                const nextFrame = Math.max(0, Math.min(frameCount - 1, Math.trunc(Number(event.target.value) || 1) - 1));
                let atMs = 0;
                for (let frame = 0; frame < nextFrame; frame += 1) {
                  const reference = sequence[frame];
                  const duration = Number(clip?.frameDurationsMs?.[frame] ?? reference?.durationMs ?? reference?.duration ?? 1000 / (Number(clip?.fps) || 10));
                  atMs += Number.isFinite(duration) && duration > 0 ? duration : 1000 / (Number(clip?.fps) || 10);
                }
                onAudioCueChange?.(cueIndex, { frameIndex: nextFrame, atMs: Math.round(atMs * 1000) / 1000 });
              }} />
          </label>
          <label>نهاية الصوت · إطار
            <input aria-label="إطار نهاية الصوت" type="number" min={frameIndex + 1} max={Math.max(frameIndex + 1, frameCount)}
              value={audioEndFrameIndex + 1}
              onChange={(event) => {
                if (event.target.value === "") return;
                const endFrame = Math.max(frameIndex, Math.min(frameCount - 1, Math.trunc(Number(event.target.value) || frameCount) - 1));
                let durationMs = 0;
                for (let frame = frameIndex; frame <= endFrame; frame += 1) {
                  const reference = sequence[frame];
                  const duration = Number(clip?.frameDurationsMs?.[frame] ?? reference?.durationMs ?? reference?.duration ?? 1000 / (Number(clip?.fps) || 10));
                  durationMs += Number.isFinite(duration) && duration > 0 ? duration : 1000 / (Number(clip?.fps) || 10);
                }
                onAudioCueChange?.(cueIndex, { endFrameIndex: endFrame, durationMs: Math.max(20, Math.round(durationMs)) });
              }} />
          </label>
          <label><input type="checkbox" checked={entry.loop === true} onChange={(event) => onAudioCueChange?.(cueIndex, { loop: event.target.checked })} /> ↻ تكرار حتى نهاية الحركة</label>
          <label>الصوت <input aria-label="مستوى الصوت" type="range" min="0" max="1" step="0.05" value={entry.volume ?? 1}
            onChange={(event) => onAudioCueChange?.(cueIndex, { volume: Number(event.target.value) })} /></label>
          <label>مدة الصوت · ms <input aria-label="مدة الصوت بالمللي ثانية" type="number" min="20" max="10000" step="10" value={entry.durationMs ?? ""} placeholder="كامل الحركة"
            onChange={(event) => onAudioCueChange?.(cueIndex, { durationMs: event.target.value === "" ? null : Math.max(20, Math.min(10000, Number(event.target.value) || 20)) })} /></label>
          <button type="button" className="fx-atlas-danger-button" onClick={() => onAudioCueRemove?.(cueIndex)}>حذف</button>
        </div>
      </div>;
    })}
    {audioFiles.every((entry) => String(entry.state || "").toLowerCase() !== String(name).toLowerCase()) &&
      <div className="fx-atlas-animation-audio-empty"><span>مسار الصوت · {name}</span><small>أضف ملف OGG من قسم الأصوات؛ سيظهر هنا أسفل إطارات هذه الحركة.</small></div>}
    <footer className="fx-atlas-animation-card-footer">
      <button type="button" onClick={onSelect}>اختيار ومعاينة الحركة</button>
      <button type="button" onClick={() => onInsert(name)}>تحديد الحركة للإضافة من المكتبة</button>
    </footer>
  </article>;
}


function AnimationRangeRow({ name, clip, frames, onApply }) {
  const sequence = Array.isArray(clip?.frames) ? clip.frames : [];
  const atlasIndices = sequence
    .map((reference) => findAtlasFrame(reference, frames))
    .filter(Boolean)
    .map((frame) => atlasFrameIndex(frame, frames))
    .filter(Number.isInteger);
  const availableIndices = frames.map((frame) => atlasFrameIndex(frame, frames))
    .filter(Number.isInteger).sort((left, right) => left - right);
  const uniqueFrameNumbers = new Set(availableIndices).size === availableIndices.length;
  const minFrameNumber = availableIndices.length ? availableIndices[0] + 1 : 1;
  const maxFrameNumber = availableIndices.length ? availableIndices[availableIndices.length - 1] + 1 : 0;
  const currentStart = atlasIndices.length ? Math.min(...atlasIndices) + 1 : minFrameNumber;
  const currentEnd = atlasIndices.length ? Math.max(...atlasIndices) + 1 : minFrameNumber;
  const [start, setStart] = useState(String(currentStart));
  const [end, setEnd] = useState(String(currentEnd));
  const startNumber = Number(start);
  const endNumber = Number(end);
  const startIndex = startNumber - 1;
  const endIndex = endNumber - 1;
  const valid = frames.length > 0 && uniqueFrameNumbers && start.trim() !== "" && end.trim() !== "" &&
    Number.isInteger(startNumber) && Number.isInteger(endNumber) &&
    startNumber >= minFrameNumber && endNumber <= maxFrameNumber && endNumber >= startNumber &&
    availableIndices.includes(startIndex) && availableIndices.includes(endIndex);
  const rangeStart = valid ? startNumber : currentStart;
  const rangeEnd = valid ? endNumber : currentEnd;
  const labels = { idle: "الخمول", walk: "المشي", run: "الجري", attack: "الهجوم", hurt: "الضرر", death: "الموت" };
  const selectedCount = valid ? availableIndices.filter((index) => index >= startIndex && index <= endIndex).length : 0;
  const currentCount = atlasIndices.length;
  const expectedCurrent = availableIndices.filter((index) => index >= currentStart - 1 && index <= currentEnd - 1);
  const actualCurrent = [...atlasIndices].sort((left, right) => left - right);
  const applied = currentCount > 0 && actualCurrent.length === expectedCurrent.length &&
    actualCurrent.every((index, position) => index === expectedCurrent[position]) &&
    start === String(currentStart) && end === String(currentEnd);
  const indexSpan = Math.max(1, maxFrameNumber - minFrameNumber + 1);
  const startPercent = ((rangeStart - minFrameNumber) / indexSpan) * 100;
  const widthPercent = (Math.max(1, rangeEnd - rangeStart + 1) / indexSpan) * 100;
  return <article className={"fx-atlas-import-range-row" + (applied ? " is-applied" : "")} data-animation={name}>
    <header className="fx-atlas-import-range-row-heading">
      <div className="fx-atlas-import-range-name">
        <strong>{labels[name] || name}</strong>
        <small>{currentCount ? currentCount + " إطار مطبق" : "لم يُحدد نطاق لهذه الحركة بعد"}</small>
      </div>
      <span className="fx-atlas-import-range-status">{applied ? "النطاق محفوظ في المحرر" : "تعديلات غير مطبقة"}</span>
    </header>
    <div className="fx-atlas-import-range-fields">
      <label>إطار البداية
        <input aria-label={"بداية حركة " + name} type="number" inputMode="numeric" min={minFrameNumber} max={maxFrameNumber} value={start}
          onChange={(event) => setStart(event.target.value)} />
      </label>
      <label>إطار النهاية
        <input aria-label={"نهاية حركة " + name} type="number" inputMode="numeric" min={minFrameNumber} max={maxFrameNumber} value={end}
          onChange={(event) => setEnd(event.target.value)} />
      </label>
      <div className="fx-atlas-import-range-count"><strong>{valid ? selectedCount : "—"}</strong><small>إطار في الحركة</small></div>
    </div>
    <button className="fx-atlas-import-range-apply" type="button" disabled={!valid || applied}
      onClick={() => onApply(name, startIndex, endIndex)}>تطبيق النطاق</button>
    <div className="fx-atlas-import-range-track-wrap">
      <div className="fx-atlas-import-range-track" role="img" aria-label={"النطاق المحدد للحركة " + name}>
        <span className="fx-atlas-import-range-track-selection" style={{ left: startPercent + "%", width: widthPercent + "%" }} />
        <i style={{ left: startPercent + "%" }} />
        <i style={{ left: (startPercent + widthPercent) + "%" }} />
      </div>
      <div className="fx-atlas-import-range-track-labels"><span>{minFrameNumber}</span><span>{maxFrameNumber} رقم إطار في الأطلس</span></div>
    </div>
    <footer className="fx-atlas-import-range-row-footer">
      <span>النطاق المطبق: {currentCount ? currentStart + " – " + currentEnd : "لا يوجد"}</span>
      <span>{valid ? "سيتم استخدام أرقام الإطارات " + startNumber + " إلى " + endNumber : "اختر رقمَي إطار موجودَين في الأطلس، وتأكد أن البداية لا تتجاوز النهاية."}</span>
    </footer>
  </article>;
}

function AnimationCardsEditor({
  animations, frames, image, frameUsage, selectedAnimation, selectedSequencePosition,
  history, onUndo, onRedo, onCreate, onSelectAnimation, onSelectFrame, onRename,
  onDelete, onInsert, onRemove, onReorder, onSettings, onDuration,
  onDropLibraryFrame, onCopy, onMove, onAddLibraryFrame,
  suggestions = [], onApplySuggestion, importMode = false, onRange,
  audioFiles = [], onAudioCueChange, onAudioCueRemove
}) {
  const [newName, setNewName] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [libraryZoom, setLibraryZoom] = useState(1);
  const animationNames = Object.keys(animations);
  const filteredFrames = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return frames.filter((frame, index) => {
      const key = String(frame.name ?? frame.index ?? index);
      const usedBy = frameUsage[key] || [];
      if (filter === "unused" && usedBy.length > 0) return false;
      if (filter === "used" && usedBy.length === 0) return false;
      if (!needle) return true;
      const haystack = [key, frame.index, frame.width, frame.height, ...usedBy].join(" ").toLowerCase();
      return haystack.includes(needle);
    });
  }, [frames, frameUsage, search, filter]);
  const unassignedCount = frames.filter((frame, index) =>
    (frameUsage[String(frame.name ?? frame.index ?? index)] || []).length === 0
  ).length;

  return <>
    <section className="fx-atlas-animation-cards" aria-label="بطاقات الحركات">
      <div className="fx-atlas-animation-cards-heading">
        <div><h4>الحركات</h4><small>كل حركة قائمة إطارات مستقلة. اسحب الإطارات لإعادة ترتيبها أو إضافتها، واستخدم النسخ/النقل لنقل المراجع بين الحركات.</small></div>
        <div className="fx-atlas-history-controls">
          <button type="button" disabled={!history.past.length} onClick={onUndo}>تراجع</button>
          <button type="button" disabled={!history.future.length} onClick={onRedo}>إعادة</button>
          <span>{animationNames.length} حركة</span>
        </div>
      </div>
      <div className="fx-atlas-animation-create">
        <label>اسم الحركة الجديدة<input value={newName} maxLength={80} placeholder="مثال: idle أو attack أو victory"
          onChange={(event) => setNewName(event.target.value)} /></label>
        <button type="button" disabled={!newName.trim() || frames.length === 0}
          onClick={() => { onCreate(newName); setNewName(""); }}>إنشاء حركة من الإطار المعروض</button>
      </div>
      {suggestions.length > 0 && <section className="fx-atlas-animation-suggestions" aria-label="اقتراحات الحركات">
        <div className="fx-atlas-animation-suggestions-heading">
          <div><h5>اقتراحات تلقائية قابلة للمراجعة</h5>
            <small>المصدر: أسماء الإطارات ذات اللاحقة الرقمية فقط. بيانات animations وframeTags الموثوقة تظهر كحركات مستوردة ولا تستبدلها هذه الاقتراحات.</small></div>
          <span>{suggestions.length} اقتراح</span>
        </div>
        <ul>{suggestions.map((suggestion) => <li key={suggestion.name}>
          <div><strong>{suggestion.name}</strong>
            <small>{suggestion.frames.length} إطار · {suggestion.explanation}</small></div>
          <button type="button" onClick={() => onApplySuggestion?.(suggestion)}>إنشاء بطاقة من الاقتراح</button>
        </li>)}</ul>
      </section>}
      {importMode && <section className="fx-atlas-import-all-ranges" aria-label="حدود جميع الحركات">
        <div className="fx-atlas-import-all-ranges-heading">
          <div><h4>بداية ونهاية كل حركة</h4><p>اضبط نطاق كل حركة من صورة Atlas كاملة. الأرقام تبدأ من 1، ويمكنك تعديل كل الحركات من هنا دون التنقل بينها.</p></div>
          <span>{animationNames.length} حركات</span>
        </div>
        <div className="fx-atlas-import-all-ranges-grid">
          {Object.entries(animations).map(([name, clip]) =>
            <AnimationRangeRow key={name + ":" + (Array.isArray(clip?.frames) ? clip.frames.map(frameReferenceName).join("|") : "") + ":" + frames.map((frame, index) => frameReferenceName(frame) ?? index).join("|")} name={name} clip={clip} frames={frames} onApply={onRange} />
          )}
        </div>
      </section>}
      <div className="fx-atlas-animation-cards-list">
        {Object.entries(animations).filter(([name]) => !importMode || name === selectedAnimation).map(([name, clip]) => <AnimationCard key={name}
          name={name} clip={clip} frames={frames} image={image} animationNames={animationNames}
          selected={name === selectedAnimation} selectedSequencePosition={selectedSequencePosition}
          onSelect={() => onSelectAnimation(name)} onSelectFrame={onSelectFrame}
          onRename={onRename} onDelete={onDelete} onInsert={onInsert}
          onRemove={onRemove} onReorder={onReorder} onSettings={onSettings} onDuration={onDuration}
          onDropLibraryFrame={onDropLibraryFrame} onCopy={onCopy} onMove={onMove}
          importMode={false} onRange={onRange}
          audioFiles={audioFiles} onAudioCueChange={onAudioCueChange} onAudioCueRemove={onAudioCueRemove} />)}
        {animationNames.length === 0 && <p className="fx-help">لا توجد حركات بعد. أنشئ أول بطاقة من الإطار المعروض.</p>}
      </div>
    </section>
    <section className="fx-atlas-frame-library" aria-label="مكتبة إطارات Atlas">
      <div className="fx-atlas-frame-library-heading">
        <div><h4>مكتبة إطارات Atlas</h4>
          <small>{frames.length} إجمالي · {frames.length - unassignedCount} مستخدم · {unassignedCount} غير مستخدم · المعروض {filteredFrames.length}</small></div>
        <label>زووم المكتبة · {Math.round(libraryZoom * 100)}%
          <input type="range" min="50" max="200" step="10" value={Math.round(libraryZoom * 100)}
            onChange={(event) => setLibraryZoom(Number(event.target.value) / 100)} />
        </label>
      </div>
      <div className="fx-atlas-frame-library-filters">
        <label>بحث بالاسم أو الحركة أو الأبعاد
          <input type="search" value={search} placeholder="اسم الإطار، رقم، عرض، ارتفاع، حركة…"
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label>عرض
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">جميع الإطارات</option>
            <option value="unused">غير المستخدمة فقط</option>
            <option value="used">المستخدمة فقط</option>
          </select>
        </label>
      </div>
      <div className="fx-atlas-library-grid">
        {filteredFrames.map((frame) => {
          const originalIndex = frames.indexOf(frame);
          const key = String(frame.name ?? frame.index ?? originalIndex);
          const usedBy = frameUsage[key] || [];
          return <div className="fx-atlas-library-item" key={key} style={{ "--atlas-library-zoom": libraryZoom }} draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "copy";
              event.dataTransfer.setData("text/plain", JSON.stringify({ type: "atlas-library-frame", frameName: key }));
            }}>
            <FrameCanvas image={image} frame={frame} frameNumber={originalIndex + 1} zoom={libraryZoom} selected={false} maxWidth={104} maxHeight={86}
              onSelect={() => onAddLibraryFrame(frame)}
              actionLabel={selectedAnimation ? "إضافة إلى " + selectedAnimation : "اختر حركة أولاً"} />
            <small className={usedBy.length ? "fx-atlas-frame-used" : "fx-atlas-frame-unused"}>
              {usedBy.length ? "مستخدم في: " + usedBy.join("، ") : "غير مستخدم"}
            </small>
          </div>;
        })}
        {filteredFrames.length === 0 && <p className="fx-help">لا توجد إطارات تطابق البحث أو عامل التصفية.</p>}
      </div>
    </section>
  </>;
}

const EMPTY_AUDIO_FILES = Object.freeze([]);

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

export default function AtlasAnimationPreview({ asset, onSaved, onClose, previewMode = "workspace", audioFiles = EMPTY_AUDIO_FILES, onAudioFilesChange, sourceWarnings = [], onAnimationsChange, gameScalePercent = 100, onGameScaleChange }) {
  const source = asset.previewUrl || asset.path;
  const previewAsset = useMemo(() => ({
    id: asset.id,
    atlasFormat: asset.atlasFormat,
    atlasFrameConfig: asset.atlasFrameConfig
  }), [asset.id, asset.atlasFormat, asset.atlasFrameConfig]);
  const frames = useMemo(() => Array.isArray(asset.atlasFrames) ? asset.atlasFrames : [], [asset.atlasFrames]);
  const initialAnimations = asset.atlasAnimations || {};
  const preferredFrame = getStudioAtlasPreviewFrame(asset);
  const initialAnimationName = (preferredFrame
    ? ["idle", "walk", "run"].find((name) =>
      initialAnimations[name]?.frames?.some((reference) => findAtlasFrame(reference, frames) === preferredFrame)
    ) || Object.keys(initialAnimations).find((name) =>
      initialAnimations[name]?.frames?.some((reference) => findAtlasFrame(reference, frames) === preferredFrame)
    )
    : null) || ["idle", "walk", "run"].find((name) =>
      Array.isArray(initialAnimations[name]?.frames) && initialAnimations[name].frames.length > 0
    ) || Object.keys(initialAnimations).find((name) =>
      Array.isArray(initialAnimations[name]?.frames) && initialAnimations[name].frames.length > 0
    ) || Object.keys(initialAnimations)[0] || "";
  const preferredPosition = preferredFrame && initialAnimationName
    ? initialAnimations[initialAnimationName]?.frames?.findIndex((reference) => findAtlasFrame(reference, frames) === preferredFrame)
    : -1;
  const initialSequencePosition = preferredPosition >= 0 ? preferredPosition : 0;
  const [image, setImage] = useState(null);
  const [animations, setAnimations] = useState(() => JSON.parse(JSON.stringify(initialAnimations)));
  const [animationName, setAnimationName] = useState(() => initialAnimationName);
  const [sequencePosition, setSequencePosition] = useState(() => initialSequencePosition);
  const [combat, setCombat] = useState(() => initialCombat(asset));
  const [previewZoom, setPreviewZoom] = useState(1);
  const [animationHistory, setAnimationHistory] = useState({ past: [], future: [] });
  const [previewSettings, setPreviewSettings] = useState(() => ({
    revisionKey: `${asset.id}:${asset.revision || 1}`,
    flipX: Boolean(asset.flipX)
  }));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [audioError, setAudioError] = useState("");
  const audioElementsRef = useRef(new Map());
  const audioCuePlayerRef = useRef(null);
  const [imageError, setImageError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revisionConflict, setRevisionConflict] = useState(false);
  const phaserHostRef = useRef(null);
  const phaserSceneRef = useRef(null);
  const latestPreviewRef = useRef(null);
  const [phaserReady, setPhaserReady] = useState(false);
  const [phaserError, setPhaserError] = useState("");
  const [seekToken, setSeekToken] = useState(0);
  const sequencePositionRef = useRef(sequencePosition);
  useEffect(() => {
    const player = createAtlasAudioCuePlayer({
      getAudioElement: (id) => audioElementsRef.current.get(id),
      onError: (error) => setAudioError(displayMessage(error, "تعذر تشغيل ملف الصوت المرتبط بالحركة."))
    });
    audioCuePlayerRef.current = player;
    return () => {
      player.pause({ reset: true });
      if (audioCuePlayerRef.current === player) audioCuePlayerRef.current = null;
    };
  }, []);

  useEffect(() => { sequencePositionRef.current = sequencePosition; }, [sequencePosition]);
  function startPlayback() {
    audioCuePlayerRef.current?.start(animationName, currentSequencePosition ?? 0, selectedAudioCues, speed);
    setAudioError("");
    setPlaying(true);
  }

  function stopPlayback(resetAudio = false) {
    audioCuePlayerRef.current?.pause({ reset: resetAudio });
    setPlaying(false);
  }
  const revisionKey = `${asset.id}:${asset.revision || 1}`;
  const currentPreviewSettings = previewSettings.revisionKey === revisionKey
    ? previewSettings
    : { revisionKey, flipX: Boolean(asset.flipX) };
  const flipX = currentPreviewSettings.flipX;
  const names = Object.keys(animations);
  const selectedClip = animations[animationName] || null;
  const audioAsset = useMemo(() => ({
    atlasAudio: asset.atlasAudio,
    monsterProductionProfile: asset.monsterProductionProfile,
    monsterBehavior: asset.monsterBehavior,
    behavior: asset.behavior,
    atlasFrameConfig: asset.atlasFrameConfig
  }), [asset.atlasAudio, asset.monsterProductionProfile, asset.monsterBehavior, asset.behavior, asset.atlasFrameConfig]);
  const selectedAudioCues = resolveAtlasAudioPreviewCues({
    asset: audioAsset,
    animationName,
    audioFiles: Array.isArray(audioFiles) ? audioFiles : EMPTY_AUDIO_FILES,
    animations
  });

  useEffect(() => {
    latestPreviewRef.current = { animations, animationName, playing, speed, flipX, previewZoom, gameScalePercent, characterScale: previewMode === "import" ? Math.max(1, Math.min(10, Number(gameScalePercent) / 100 || 1)) : 1, sequencePosition, seekToken, audioCues: selectedAudioCues };
  }, [animations, animationName, playing, speed, flipX, previewZoom, gameScalePercent, previewMode, sequencePosition, seekToken, selectedAudioCues]);

  useEffect(() => {
    audioCuePlayerRef.current?.pause({ reset: true });
  }, [animationName, selectedAudioCues]);

  useEffect(() => {
    audioCuePlayerRef.current?.setSpeed(speed);
  }, [speed, selectedAudioCues]);

  const selectedLength = Array.isArray(selectedClip?.frames) ? selectedClip.frames.length : 0;
  const currentSequencePosition = selectedLength > 0 && sequencePosition >= 0 && sequencePosition < selectedLength
    ? sequencePosition : null;
  const editorValidation = useMemo(
    () => validateStudioAtlasAnimationEditor(frames, animations),
    [frames, animations]
  );
  const animationSuggestions = useMemo(
    () => getStudioAtlasAnimationSuggestions(frames, animations),
    [frames, animations]
  );
  const readiness = useMemo(
    () => inspectStudioAtlasAnimationReadiness(frames, animations, { sourceWarnings }),
    [frames, animations, sourceWarnings]
  );
  const warnings = useMemo(() => getStudioAtlasAnimationWarnings({
    atlasFrames: frames,
    atlasAnimations: animations,
    atlasCombat: combat,
    requireHitFrame: asset.type === "monster"
  }), [frames, animations, combat, asset.type]);
  const frameUsage = useMemo(() => {
    const usage = Object.create(null);
    frames.forEach((frame, index) => {
      usage[String(frame.name ?? frame.index ?? index)] = [];
    });
    Object.entries(animations).forEach(([name, clip]) => {
      (Array.isArray(clip?.frames) ? clip.frames : []).forEach((reference) => {
        const resolved = findAtlasFrame(reference, frames);
        if (!resolved) return;
        const index = frames.indexOf(resolved);
        const key = String(resolved.name ?? resolved.index ?? index);
        if (!usage[key]) usage[key] = [];
        if (!usage[key].includes(name)) usage[key].push(name);
      });
    });
    return usage;
  }, [frames, animations]);
  const currentReference = selectedClip?.frames?.[sequencePosition] ?? null;
  const currentFrame = (currentReference ? findAtlasFrame(currentReference, frames) : null) || frames[0] || null;
  const missingFrames = Object.entries(animations).flatMap(([name, clip]) =>
    (Array.isArray(clip?.frames) ? clip.frames : []).flatMap((reference, index) => {
      const frame = findAtlasFrame(reference, frames);
      return frame ? [] : [{ animationName: name, frameName: frameReferenceName(reference) || "موضع " + (index + 1) }];
    })
  );
  const attackLength = Array.isArray(animations.attack?.frames) ? animations.attack.frames.length : 0;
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
    if (!image || !phaserHostRef.current) return undefined;
    let cancelled = false;
    let game = null;
    setPhaserReady(false);
    setPhaserError("");
    setImageError("");
    Promise.all([import("phaser"), import("../../game/studio/atlasPreviewScene.mjs")]).then(([phaserModule, previewModule]) => {
      if (cancelled || !phaserHostRef.current) return;
      const Phaser = phaserModule.default || phaserModule;
      const PreviewScene = previewModule.createStudioAtlasPreviewScene(Phaser, {
        asset: previewAsset,
        image,
        atlasFrames: frames,
        initialAnimations: latestPreviewRef.current.animations,
        onReady: () => { if (!cancelled) setPhaserReady(true); },
        onFrame: (name, index) => {
          if (cancelled) return;
          const latest = latestPreviewRef.current;
          if (!latest || latest.animationName !== name) return;
          const clipLength = latest.animations?.[name]?.frames?.length || 0;
          if (clipLength < 1) return;
          const nextPosition = Math.max(0, Math.min(index, clipLength - 1));
          if (sequencePositionRef.current !== nextPosition) {
            sequencePositionRef.current = nextPosition;
            setSequencePosition(nextPosition);
          }
          audioCuePlayerRef.current?.onFrame(name, index, latest.audioCues || [], latest.speed);
        },
        onComplete: () => {
          if (!cancelled) {
            audioCuePlayerRef.current?.pause({ reset: true });
            setPlaying(false);
          }
        },
        onError: (error) => {
          if (!cancelled) {
            setPhaserError(displayMessage(error, "تعذر تجهيز معاينة Phaser."));
            setPhaserReady(false);
          }
        }
      });
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: phaserHostRef.current,
        width: previewModule.STUDIO_ATLAS_PREVIEW_SIZE.width,
        height: previewModule.STUDIO_ATLAS_PREVIEW_SIZE.height,
        backgroundColor: "#263b2b",
        render: { antialias: true, pixelArt: false, roundPixels: false },
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        audio: { noAudio: true },
        scene: [PreviewScene]
      });
      game.events.once("ready", () => {
        if (cancelled || !game) return;
        phaserSceneRef.current = game.scene.getScene("StudioAtlasPreviewScene");
        const latest = latestPreviewRef.current;
        if (phaserSceneRef.current && latest) {
          phaserSceneRef.current.setPreview({
            ...latest,
            frameIndex: latest.sequencePosition
          });
        }
      });
    }).catch((error) => {
      if (!cancelled) {
        setPhaserError(displayMessage(error, "تعذر تحميل محرك Phaser لمعاينة Atlas."));
        setPhaserReady(false);
      }
    });
    return () => {
      cancelled = true;
      phaserSceneRef.current = null;
      game?.destroy(true);
    };
  }, [image, previewAsset, frames]);

  useEffect(() => {
    const scene = phaserSceneRef.current;
    if (!scene?.sys?.isActive?.()) return;
    scene.setPreview({
      animationName,
      playing,
      speed,
      frameIndex: currentSequencePosition ?? 0,
      flipX,
      zoom: previewZoom,
      characterScale: previewMode === "import" ? Math.max(0.25, Math.min(2, Number(gameScalePercent) / 100 || 1)) : 1,
      animations,
      seekToken
    });
  }, [animationName, playing, speed, flipX, previewZoom, gameScalePercent, previewMode, animations, seekToken, currentSequencePosition]);

  function handleEditorKeyDown(event) {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("input,select,textarea,[contenteditable=true]")) return;
    if ((event.key === " " || event.code === "Space") &&
        target instanceof HTMLElement && target.closest("button,a")) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      if (selectedLength < 1) return;
      event.preventDefault();
      setPlaying(false);
      stepClipPosition(event.key === "ArrowLeft" ? -1 : 1);
      return;
    }
    if (event.key === " " || event.code === "Space") {
      if (selectedLength < 1) return;
      event.preventDefault();
      if (playing) stopPlayback(); else startPlayback();
      return;
    }
  }

  function commitAnimations(next) {
    if (next === animations) return;
    setAnimationHistory((history) => recordStudioAtlasAnimationHistory(history, animations));
    stopPlayback(true);
    setAnimations(next);
    onAnimationsChange?.(next);
  }

  function restoreAnimationHistory(result) {
    if (result.animations === animations) return;
    const availableNames = Object.keys(result.animations);
    const nextName = availableNames.includes(animationName) ? animationName : (availableNames[0] || "");
    const nextLength = result.animations[nextName]?.frames?.length || 0;
    const nextPosition = nextLength > 0 && nextName === animationName
      ? Math.min(currentSequencePosition ?? 0, nextLength - 1) : 0;
    stopPlayback(true);
    setAnimations(result.animations);
    onAnimationsChange?.(result.animations);
    setAnimationHistory(result.history);
    setAnimationName(nextName);
    setSequencePosition(nextPosition);
    sequencePositionRef.current = nextPosition;
    setPlaying(false);
  }

  function undoAnimationEdit() {
    restoreAnimationHistory(undoStudioAtlasAnimationHistory(animationHistory, animations));
  }

  function redoAnimationEdit() {
    restoreAnimationHistory(redoStudioAtlasAnimationHistory(animationHistory, animations));
  }

  function selectAnimation(name, sequencePosition = 0) {
    stopPlayback(true);
    setAnimationName(name);
    const length = animations[name]?.frames?.length || 0;
    const nextPosition = length > 0 ? Math.max(0, Math.min(sequencePosition, length - 1)) : 0;
    setSequencePosition(nextPosition);
    sequencePositionRef.current = nextPosition;
    setSeekToken((value) => value + 1);
  }

  function seekToPosition(position) {
    stopPlayback(true);
    const nextPosition = selectedLength > 0 ? Math.max(0, Math.min(position, selectedLength - 1)) : 0;
    setSequencePosition(nextPosition);
    sequencePositionRef.current = nextPosition;
    setSeekToken((value) => value + 1);
  }

  function stepClipPosition(direction) {
    if (selectedLength < 1) return;
    seekToPosition(stepStudioAtlasAnimationPosition(sequencePosition, direction, selectedLength));
  }

  function addAnimation(name, suggestedFrames = null) {
    const key = String(name || "").trim();
    if (!key || frames.length === 0) {
      setMessage("أدخل اسماً للحركة وتأكد من وجود إطارات Atlas.");
      return;
    }
    try {
      const selectedFrame = currentFrame || frames[0];
      const next = createStudioAtlasAnimation(animations, key, {
        frames: Array.isArray(suggestedFrames) && suggestedFrames.length
          ? suggestedFrames.map((reference) => frameReference(reference, frames))
          : [frameReference(selectedFrame, frames)],
        fps: Number(asset.atlasFrameConfig?.fps) || 10,
        loop: false
      });
      commitAnimations(next);
      setAnimationName(key);
      setSequencePosition(0);
      sequencePositionRef.current = 0;
      setPlaying(false);
      setMessage("");
    } catch (error) {
      setMessage(displayMessage(error, "تعذر إنشاء الحركة."));
    }
  }

  function renameAnimation(currentName, nextName) {
    try {
      const next = renameStudioAtlasAnimation(animations, currentName, nextName);
      commitAnimations(next);
      if (animationName === currentName) setAnimationName(String(nextName).trim());
      setMessage("");
    } catch (error) {
      setMessage(displayMessage(error, "تعذرت إعادة تسمية الحركة."));
    }
  }

  function deleteAnimation(name) {
    const next = deleteStudioAtlasAnimation(animations, name);
    const nextName = animationName === name ? (Object.keys(next)[0] || "") : animationName;
    const nextLength = next[nextName]?.frames?.length || 0;
    const nextPosition = nextLength > 0 && nextName === animationName
      ? Math.min(currentSequencePosition ?? 0, nextLength - 1) : 0;
    commitAnimations(next);
    setAnimationName(nextName);
    setSequencePosition(nextPosition);
    sequencePositionRef.current = nextPosition;
    setPlaying(false);
    setMessage("");
  }

  function addFrameToAnimation(frame, targetName = animationName, targetIndex = null) {
    if (!targetName) {
      setMessage("اختر حركة قبل إضافة إطار من المكتبة.");
      return;
    }
    const clip = animations[targetName];
    if (!clip) return;
    const sequencePosition = Number.isInteger(targetIndex)
      ? Math.max(0, Math.min(targetIndex, clip.frames.length))
      : clip.frames.length;
    try {
      const next = insertStudioAtlasAnimationFrame(animations, targetName, frameReference(frame, frames), sequencePosition);
      commitAnimations(next);
      setAnimationName(targetName);
      setSequencePosition(sequencePosition);
      sequencePositionRef.current = sequencePosition;
      setPlaying(false);
      setMessage("");
    } catch (error) {
      setMessage(displayMessage(error, "تعذرت إضافة الإطار إلى الحركة."));
    }
  }

  function addLibraryFrameAt(targetName, frameName, index) {
    const frame = findAtlasFrame({ frame: frameName }, frames);
    if (!frame) {
      setMessage("الإطار المحدد لم يعد موجوداً في Atlas.");
      return;
    }
    addFrameToAnimation(frame, targetName, index);
  }

  function copyAnimationFrame(sourceName, sourceIndex, targetName, targetIndex = null) {
    const targetClip = animations[targetName];
    if (!targetClip) return;
    const insertionIndex = Number.isInteger(targetIndex)
      ? Math.max(0, Math.min(targetIndex, targetClip.frames.length))
      : targetClip.frames.length;
    try {
      const next = copyStudioAtlasAnimationFrame(animations, sourceName, sourceIndex, targetName, insertionIndex);
      commitAnimations(next);
      setAnimationName(targetName);
      setSequencePosition(insertionIndex);
      sequencePositionRef.current = insertionIndex;
      setPlaying(false);
      setMessage("");
    } catch (error) {
      setMessage(displayMessage(error, "تعذر نسخ الإطار إلى الحركة."));
    }
  }

  function moveAnimationFrame(sourceName, sourceIndex, targetName) {
    const targetClip = animations[targetName];
    if (!targetClip) return;
    const insertionIndex = targetClip.frames.length;
    try {
      const next = moveStudioAtlasAnimationFrame(animations, sourceName, sourceIndex, targetName, insertionIndex);
      commitAnimations(next);
      setAnimationName(targetName);
      setSequencePosition(insertionIndex);
      sequencePositionRef.current = insertionIndex;
      setPlaying(false);
      setMessage("");
    } catch (error) {
      setMessage(displayMessage(error, "تعذر نقل الإطار إلى الحركة."));
    }
  }

  function removeAnimationFrame(name, index) {
    try {
      const next = removeStudioAtlasAnimationFrame(animations, name, index);
      const nextClip = next[name];
      commitAnimations(next);
      if (name === animationName) {
        const nextPosition = nextClip.frames.length ? Math.min(index, nextClip.frames.length - 1) : 0;
        setSequencePosition(nextPosition);
        sequencePositionRef.current = nextPosition;
      }
      setPlaying(false);
      setMessage("");
    } catch (error) {
      setMessage(displayMessage(error, "تعذر إزالة الإطار."));
    }
  }

  function reorderAnimationFrame(name, fromIndex, toIndex) {
    try {
      const next = reorderStudioAtlasAnimationFrame(animations, name, fromIndex, toIndex);
      commitAnimations(next);
      if (name === animationName) {
        setSequencePosition(toIndex);
        sequencePositionRef.current = toIndex;
      }
      setPlaying(false);
      setMessage("");
    } catch (error) {
      setMessage(displayMessage(error, "تعذرت إعادة ترتيب الإطار."));
    }
  }

  function updateAnimationFrameDuration(name, index, durationMs) {
    try {
      commitAnimations(updateStudioAtlasAnimationFrameDuration(animations, name, index, durationMs));
    } catch (error) {
      setMessage(displayMessage(error, "مدة الإطار غير صالحة."));
    }
  }

  function updateAnimationSettings(name, updates) {
    try {
      commitAnimations(updateStudioAtlasAnimationSettings(animations, name, updates));
    } catch (error) {
      setMessage(displayMessage(error, "إعدادات الحركة غير صالحة."));
    }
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
    if (!editorValidation.valid) {
      setMessage("لا يمكن الحفظ: أصلح الحركات الفارغة أو مراجع الإطارات المفقودة أولاً.");
      return;
    }
    if (invalidHitFrame) {
      setMessage("لا يمكن الحفظ: موضع hitFrame يجب أن يكون ضمن تسلسل attack الجديد (0-based).");
      return;
    }
    if (previewMode === "import") {
      onAnimationsChange?.(animations);
      setMessage("تم حفظ تعديلات الحركات في مسودة الاستيراد. اضغط زر Import Atlas لإتمام الاستيراد.");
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
        atlasAnimations: animations,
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
        setMessage(displayMessage(error, "تعذر حفظ تعديلات Atlas."));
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
  const currentAttackPosition = animationName === "attack" ? currentSequencePosition : null;
  const hitPosition = combat && combat.hitFrame !== "" && Number.isInteger(Number(combat.hitFrame))
    ? Number(combat.hitFrame) : null;
  const hitPositionTimeMs = hitPosition == null
    ? null : getStudioAtlasPositionTimeMs(animations.attack, hitPosition, attackFps);

  return <section className={"fx-atlas-preview" + (previewMode === "import" ? " fx-atlas-preview--import" : "")} aria-label="محرر حركات Atlas" tabIndex={0} onKeyDown={handleEditorKeyDown}>
    <div className="fx-atlas-preview-heading">
      <div className="fx-atlas-import-heading-title"><span aria-hidden="true">🍃</span><div><small>استيراد مباشر</small><h3>{previewMode === "import" ? "استيراد شخصيات Atlas" : "محرر حركات Atlas ومعاينتها"}</h3></div></div>
      {previewMode === "import" ? <button type="button" className="fx-atlas-import-close" aria-label="إغلاق محرر الاستيراد" onClick={onClose}>×</button>
        : <span>{frames.length} إطار Atlas · الإصدار {asset.revision || 1}</span>}
    </div>
    {previewMode === "import" && <nav className="fx-atlas-import-animation-tabs" aria-label="اختيار الحركة">
      {names.map((name) => <button type="button" key={name} className={name === animationName ? "is-active" : ""}
        aria-pressed={name === animationName} onClick={() => selectAnimation(name, 0)}>
        {name === "walk" || name === "run" ? "🏃" : name === "attack" ? "⚔" : name === "hurt" ? "🛡" : name === "death" ? "☠" : "◉"}
        {({walk:"المشي",run:"الجري",idle:"الخمول",attack:"الهجوم",hurt:"الضرر",death:"الموت"})[name] || name}
      </button>)}
    </nav>}
    <div className="fx-atlas-source">
      <div className="fx-atlas-preview-column">
        <b>معاينة الشخصية</b>
        <div className={"fx-atlas-stage" + (previewMode === "import" ? " fx-atlas-stage--import" : "")}>
          {imageError ? <p role="alert">{displayMessage(imageError, "تعذر تحميل صورة Atlas.")}</p> : !source ? <p role="alert">لا يوجد مسار لصورة Atlas.</p> : !image ? <p role="status">جارٍ تحميل صورة Atlas…</p> : <div ref={phaserHostRef} className="fx-atlas-phaser-host" aria-label={`معاينة Phaser للحركة ${animationName || "المحددة"}`}><span className="fx-atlas-phaser-status" hidden={phaserReady}>{phaserError ? "تعذر تشغيل معاينة Phaser: " + phaserError : "جارٍ تجهيز معاينة Phaser…"}</span></div>}
        </div>
        {previewMode === "import" && <div className="fx-atlas-import-preview-toolbar" aria-label="أدوات تشغيل المعاينة">
          <div className="fx-atlas-import-transport">
            <button type="button" className="is-primary" disabled={selectedLength < 1} aria-label="تشغيل أو إيقاف الحركة"
              onClick={() => playing ? stopPlayback() : startPlayback()}>{playing ? "Ⅱ" : "▶"}</button>
            <button type="button" disabled={selectedLength < 1} aria-label="إيقاف الحركة" onClick={() => { stopPlayback(true); seekToPosition(0); }}>■</button>
            <button type="button" disabled={selectedLength < 1} aria-label="إعادة الحركة" aria-pressed={selectedClip?.loop === true}
              onClick={() => updateAnimationSettings(animationName, { loop: selectedClip?.loop !== true })}>↻</button>
            <span>الإطار: <b>{currentSequencePosition == null ? 0 : currentSequencePosition + 1} / {selectedLength}</b></span>
          </div>
          <div className="fx-atlas-import-zoom">
            <button type="button" aria-label="تصغير المعاينة" onClick={() => setPreviewScale(Math.max(0.5, Math.round((previewZoom - 0.1) * 100) / 100))}>−</button>
            <b>{Math.round(previewZoom * 100)}%</b>
            <button type="button" aria-label="تكبير المعاينة" onClick={() => setPreviewScale(Math.min(2, Math.round((previewZoom + 0.1) * 100) / 100))}>＋</button>
            <button type="button" aria-label="ملء الشاشة" onClick={() => phaserHostRef.current?.requestFullscreen?.()}>⛶</button>
          </div>
        </div>}
        {previewMode === "import" && <label className="fx-atlas-game-size-control">
          <span className="fx-atlas-game-size-heading">
            <strong>حجم النبات أو الوحش داخل اللعبة</strong>
            <output>{(Math.max(100, Math.min(1000, Number(gameScalePercent) || 100)) / 100).toFixed(2)}×</output>
            <small>{Math.round(Math.max(100, Math.min(1000, Number(gameScalePercent) || 100)))}%</small>
          </span>
          <input type="range" min="100" max="1000" step="1" value={Math.round(Math.max(100, Math.min(1000, Number(gameScalePercent) || 100)))}
            aria-label="مضاعف حجم النبات أو الوحش في اللعبة" aria-valuetext={(Math.max(100, Math.min(1000, Number(gameScalePercent) || 100)) / 100).toFixed(2) + "×"}
            onChange={(event) => onGameScaleChange?.(Number(event.target.value))} />
          <span className="fx-atlas-game-size-ruler" aria-hidden="true">
            {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => <span key={value}><i />{value}×</span>)}
          </span>
          <small>من 1× إلى 10× بدقة 0.01×. يغيّر الحجم الفعلي في ساحة اللعب فقط، ولا يغيّر زووم المعاينة أو ملفات Atlas.</small>
        </label>}
        {previewMode === "import" && <AtlasFrameTimeline frames={frames} frameUsage={frameUsage}
          currentFrame={currentFrame} currentSequencePosition={currentSequencePosition} animationName={animationName} selectedClip={selectedClip} image={image}
          onSeek={seekToPosition} onAdd={(frame) => addFrameToAnimation(frame)} />}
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
          <select value={animationName} onChange={(event) => selectAnimation(event.target.value)}>
            {names.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        {previewMode === "import" && <div className="fx-atlas-import-motion-settings">
          <div className="fx-atlas-import-motion-heading"><strong>إعدادات الحركة الحالية</strong><span aria-hidden="true">🏃</span></div>
          <div><strong>إجمالي الإطارات</strong><b>{selectedLength}</b></div>
          <label>سرعة الحركة
            <select value={selectedClip?.fps ?? asset.atlasFrameConfig?.fps ?? 12}
              onChange={(event) => updateAnimationSettings(animationName, { fps: Number(event.target.value) })}>
              {[6,8,10,12,15,18,24,30].map((fps) => <option key={fps} value={fps}>{fps} FPS</option>)}
            </select>
          </label>
          <label className="fx-atlas-import-audio-loop-setting">
            <input type="checkbox" checked={(Array.isArray(audioFiles) ? audioFiles : EMPTY_AUDIO_FILES).some((entry) => String(entry.state || "").toLowerCase() === String(animationName).toLowerCase() && entry.loop === true)}
              onChange={(event) => onAudioFilesChange?.((current) => (Array.isArray(current) ? current : []).map((entry) =>
                String(entry.state || "").toLowerCase() === String(animationName).toLowerCase()
                  ? { ...entry, loop: event.target.checked } : entry))}/>
            <span><strong>تكرار الصوت</strong><small>تكرار طوال الحركة</small></span>
          </label>
        </div>}
        {previewMode === "import" && <details className="fx-atlas-import-game-size">
          <summary>حجم الشخصية داخل اللعبة · {Math.round(Math.max(25, Math.min(200, Number(gameScalePercent) || 100)))}%</summary>
          <input type="range" min="25" max="200" step="1" value={Math.round(Math.max(25, Math.min(200, Number(gameScalePercent) || 100)))}
            onChange={(event) => onGameScaleChange?.(Number(event.target.value))}/>
          <small>هذا الإعداد يغيّر حجم الشخصية في ساحة اللعب فقط، ولا يتأثر بزووم المعاينة.</small>
        </details>}
        <div className="fx-atlas-player-controls">
          <button type="button" disabled={selectedLength < 1} onClick={() => playing ? stopPlayback() : startPlayback()}>{playing ? "إيقاف مؤقت" : "تشغيل الحركة المحددة"}</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => {
            stepClipPosition(-1);
          }}>خطوة للخلف</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => {
            stepClipPosition(1);
          }}>خطوة للأمام</button>
          <button type="button" disabled={selectedLength < 1} onClick={() => { stopPlayback(true); seekToPosition(0); }}>إيقاف وإرجاع للبداية</button>
        <button type="button" disabled={!combat || currentAttackPosition == null} onClick={() => {
          setCombat((current) => current ? { ...current, hitFrame: currentAttackPosition } : current);
        }}>تعيين hitFrame للإطار الحالي</button>
          <label>سرعة التشغيل
            <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
              <option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option>
              <option value="1.5">1.5×</option><option value="2">2×</option>
            </select>
          </label>
        </div>
        <div className="fx-atlas-audio-elements" aria-hidden="true">
          {selectedAudioCues.map((cue) => <audio key={cue.id} ref={(element) => {
            if (element) audioElementsRef.current.set(cue.id, element);
            else audioElementsRef.current.delete(cue.id);
          }} src={cue.previewUrl || undefined} preload="metadata" />)}
        </div>
        <p className="fx-help" aria-live="polite">
          {selectedAudioCues.length
            ? `مزامنة ${selectedAudioCues.length} صوت/بديل مع ${animationName} عند إطاراته المحددة؛ تُحسب التوقيتات من مدد الإطارات الفعلية.`
            : `لا توجد أصوات مرتبطة بالحركة ${animationName || "المحددة"}.`}
        </p>
        {audioError && <p className="fx-help fx-warning" role="status">{displayMessage(audioError, "تعذر تشغيل ملف الصوت.")}</p>}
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

    <AnimationCardsEditor
      animations={animations} frames={frames} image={image} frameUsage={frameUsage}
      selectedAnimation={animationName} selectedSequencePosition={currentSequencePosition}
      history={animationHistory} onUndo={undoAnimationEdit} onRedo={redoAnimationEdit}
      onCreate={addAnimation}
      onSelectAnimation={(name) => selectAnimation(name, 0)}
      onSelectFrame={(name, index) => selectAnimation(name, index)}
      onRename={renameAnimation} onDelete={deleteAnimation}
      onInsert={(name) => {
        selectAnimation(name, 0);
        setMessage("اختر إطاراً من مكتبة Atlas أدناه أو اسحبه إلى بطاقة الحركة.");
      }}
      onRemove={removeAnimationFrame} onReorder={reorderAnimationFrame}
      onSettings={updateAnimationSettings} onDuration={updateAnimationFrameDuration}
      onDropLibraryFrame={addLibraryFrameAt}
      onCopy={copyAnimationFrame} onMove={moveAnimationFrame}
      onAddLibraryFrame={(frame) => addFrameToAnimation(frame)}
      suggestions={animationSuggestions}
      onApplySuggestion={(suggestion) => addAnimation(suggestion.name, suggestion.frames)}
      importMode={previewMode === "import"}
      audioFiles={audioFiles}
      onAudioCueChange={(index, patch) => onAudioFilesChange?.((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...patch } : entry))}
      onAudioCueRemove={(index) => onAudioFilesChange?.((current) => current.filter((_, entryIndex) => entryIndex !== index))}
      onRange={(name, start, end) => {
        try {
          const next = setStudioAtlasAnimationFrameRange(animations, name, frames, start, end);
          commitAnimations(next);
          if (name === animationName) {
            setSequencePosition(0);
            sequencePositionRef.current = 0;
            setSeekToken((value) => value + 1);
          }
          setMessage("");
        } catch (error) {
          setMessage(displayMessage(error, "تعذر تطبيق نطاق إطارات الحركة."));
        }
      }}
    />

    <section className="fx-atlas-readiness" aria-label="فحص جاهزية الحزمة">
      <div><strong>فحص جاهزية الحركات</strong>
        <span>{readiness.counts.animations} حركة · {readiness.counts.frames} إطار · {readiness.counts.unassignedFrames} غير مصنف</span></div>
      {readiness.valid
        ? <p className="fx-atlas-readiness-ok">لا توجد أخطاء بنيوية تمنع حفظ تعريفات الحركات.</p>
        : <p className="fx-atlas-readiness-error">توجد {readiness.errors.length} أخطاء تمنع الحفظ؛ راجع تفاصيل الأخطاء أدناه.</p>}
      {readiness.warnings.length > 0 && <ul>{readiness.warnings.map((warning, index) =>
        <li key={warning.code + index}>
          {warning.code === "no-animations" ? "لم تُعرّف أي حركة بعد."
            : warning.code === "unassigned-frames" ? warning.count + " إطاراً غير مصنف؛ يمكن تركه أو إضافته يدوياً."
              : warning.message}
        </li>
      )}</ul>}
    </section>

    {!editorValidation.valid && <div className="fx-atlas-editor-warnings" role="alert">
      <b>أخطاء تمنع الحفظ</b>
      <ul>{editorValidation.errors.map((error, index) =>
        <li key={error.code + error.animationName + index}>
          {error.code === "empty-animation" ? `الحركة "${error.animationName}" فارغة.`
            : error.code === "missing-frame" ? `الحركة "${error.animationName}" تشير إلى إطار مفقود عند الموضع ${error.position + 1}.`
              : error.code === "invalid-fps" ? `قيمة FPS للحركة "${error.animationName}" غير صالحة.`
                : `قيمة loop للحركة "${error.animationName}" غير صالحة.`}
        </li>
      )}</ul>
    </div>}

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
      {previewMode === "import" ? <>
        <button type="button" className="fx-atlas-import-save" disabled={busy || invalidHitFrame || !editorValidation.valid} onClick={saveEdits}>✓ حفظ التغييرات</button>
        <button type="button" className="fx-atlas-import-reset" onClick={() => {
          stopPlayback(true);
          commitAnimations(JSON.parse(JSON.stringify(initialAnimations)));
          setAnimationName(initialAnimationName);
          setSequencePosition(0);
          sequencePositionRef.current = 0;
          setSeekToken((value) => value + 1);
          setMessage("تمت إعادة الحركات إلى بيانات Atlas الأصلية؛ لم تُحذف ملفات الصوت.");
        }}>↻ إعادة تعيين</button>
        <button type="button" className="fx-atlas-add-audio-button" onClick={() => document.getElementById("fx-atlas-audio")?.click()}>♫ إضافة صوت جديد</button>
      </> : <button type="button" disabled={busy || invalidHitFrame || !editorValidation.valid} onClick={saveEdits}>{busy ? "جارٍ الحفظ…" : "حفظ تعديلات Atlas"}</button>}
      {revisionConflict && <button type="button" onClick={() => onSaved?.(asset.id)}>إعادة تحميل الإصدار الأحدث</button>}
    </div>
    {message && <p className="fx-help" role={revisionConflict ? "alert" : "status"}>{displayMessage(message, "حدث خطأ أثناء معاينة Atlas أو حفظها.")}</p>}

    <p className="fx-help">البطاقات تعدّل قوائم `atlasAnimations` مباشرة. تبقى أسماء الإطارات وبيانات القص ومددها محفوظة؛ التكبير يغيّر العرض فقط.</p>
  </section>;
}
