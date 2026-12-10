"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getAtlasAnimationFrameStartMs, getAtlasAnimationFrameIndexAtMs } from "../../game/studio/atlasAudioCues.mjs";
import { listEffects } from "../../game/vfx/effects/effectLibrary.mjs";

const MONSTER_EFFECTS = listEffects({ appliesTo: "monster" });

const TRACK_COLORS = ["#6e9b65", "#5d9bb5", "#c58d50", "#a77db8", "#bd7770", "#8eaa78", "#b2a05e"];

function durationAt(clip, reference, index) {
  const value = Number(reference?.durationMs ?? clip?.frameDurationsMs?.[index] ?? reference?.duration ?? clip?.frameDurationMs);
  return Number.isFinite(value) && value > 0 ? value : 1000 / (Number(clip?.fps) || 10);
}

function resolveFrame(reference, frames) {
  const raw = reference && typeof reference === "object"
    ? (reference.frame ?? reference.name ?? reference.index)
    : reference;
  if (typeof raw === "number" && Number.isInteger(raw)) return frames[raw] || null;
  return frames.find((frame, index) => String(frame?.name ?? index) === String(raw) ||
    String(frame?.index ?? index) === String(raw)) || null;
}

function FrameThumbnail({ image, frame, label }) {
  const rect = frame?.frame && typeof frame.frame === "object" ? frame.frame : frame || {};
  const x = Number(rect.x ?? frame?.x);
  const y = Number(rect.y ?? frame?.y);
  const width = Number(rect.w ?? rect.width ?? frame?.w ?? frame?.width);
  const height = Number(rect.h ?? rect.height ?? frame?.h ?? frame?.height);
  const rotated = frame?.rotated === true;
  const sourceWidth = rotated ? height : width;
  const sourceHeight = rotated ? width : height;
  const logicalWidth = Number(frame?.logicalWidth ?? frame?.sourceSize?.w ?? sourceWidth) || sourceWidth;
  const logicalHeight = Number(frame?.logicalHeight ?? frame?.sourceSize?.h ?? sourceHeight) || sourceHeight;
  const offsetX = Number(frame?.offsetX ?? frame?.spriteSourceSize?.x ?? 0);
  const offsetY = Number(frame?.offsetY ?? frame?.spriteSourceSize?.y ?? 0);
  const scale = Math.min(42 / logicalWidth, 34 / logicalHeight);
  const canvasWidth = Math.max(1, Math.ceil(logicalWidth * scale));
  const canvasHeight = Math.max(1, Math.ceil(logicalHeight * scale));
  const valid = image && [x, y, width, height, logicalWidth, logicalHeight, offsetX, offsetY].every(Number.isFinite) &&
    x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= (image.naturalWidth || image.width) &&
    y + height <= (image.naturalHeight || image.height);
  const style = { width: canvasWidth, height: canvasHeight };
  return <span className="fx-atlas-timeline-thumb" title={label}>
    {valid ? <canvas
      ref={(node) => {
        if (!node || !valid) return;
        node.width = canvasWidth;
        node.height = canvasHeight;
        const context = node.getContext("2d");
        if (!context) return;
        context.clearRect(0, 0, canvasWidth, canvasHeight);
        if (rotated) {
          context.save();
          context.translate(offsetX * scale, (offsetY + sourceHeight) * scale);
          context.rotate(-Math.PI / 2);
          context.drawImage(image, x, y, width, height, 0, 0, sourceHeight * scale, sourceWidth * scale);
          context.restore();
        } else {
          context.drawImage(image, x, y, width, height, offsetX * scale, offsetY * scale, sourceWidth * scale, sourceHeight * scale);
        }
      }}
      style={style} aria-hidden="true"
    /> : <span className="fx-atlas-timeline-thumb-fallback">#{label}</span>}
  </span>;
}

function AudioWaveform({ src, label }) {
  const canvasRef = useRef(null);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    let cancelled = false;
    let context = null;
    async function renderWaveform() {
      if (!src || !canvasRef.current) { setStatus("unavailable"); return; }
      try {
        const response = await fetch(src);
        if (!response.ok) throw new Error("Audio waveform source unavailable");
        const bytes = await response.arrayBuffer();
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) throw new Error("Web Audio unavailable");
        context = new AudioContextClass();
        const decoded = await context.decodeAudioData(bytes.slice(0));
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current;
        const width = 240;
        const height = 24;
        canvas.width = width;
        canvas.height = height;
        const drawing = canvas.getContext("2d");
        if (!drawing) return;
        const samples = decoded.getChannelData(0);
        const step = Math.max(1, Math.floor(samples.length / width));
        drawing.clearRect(0, 0, width, height);
        drawing.fillStyle = "#b8e4ef";
        for (let x = 0; x < width; x += 1) {
          let peak = 0;
          const start = x * step;
          for (let i = start; i < Math.min(samples.length, start + step); i += 1) peak = Math.max(peak, Math.abs(samples[i]));
          const bar = Math.max(1, peak * (height - 2));
          drawing.fillRect(x, (height - bar) / 2, 1, bar);
        }
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("unavailable");
      } finally {
        if (context && context.state !== "closed") void context.close().catch(() => {});
      }
    }
    void renderWaveform();
    return () => { cancelled = true; };
  }, [src]);
  return <span className="fx-atlas-audio-waveform" aria-label={status === "ready" ? "موجة الصوت: " + label : "موجة الصوت غير متاحة"}>
    <canvas ref={canvasRef} aria-hidden="true"/>
    {status === "unavailable" && <small>Waveform unavailable</small>}
  </span>;
}

export default function AtlasMultitrackTimeline({
  animations = {}, audioByAnimation = {}, atlasFrames = [], image = null, audioFiles = [], assetType = "monster",
  onAudioFilesChange, onHitFrameChange, monsterBehavior = null, eventHistory = { past: [], future: [] }, onUndoEvent, onRedoEvent, onEventStepTimeChange, onEventStepChange, onEventStepRemove,
  selectedAnimation, selectedPosition = 0, hitFrame = null,
  history = { past: [], future: [] },
  onSelectFrame, onSelectAnimation, onReorderFrame, onRemoveFrame, onSplitAnimation,
  onDuplicateRange, onRemoveRange, onTrimRange, onDuplicateFrame, onDurationChange, onUndo, onRedo
}) {
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState(false);
  const [rangeMode, setRangeMode] = useState(false);
  const [rangeSelection, setRangeSelection] = useState(null);
  const [rangeAnchor, setRangeAnchor] = useState(null);
  const [resizeDraft, setResizeDraft] = useState(null);
  const resizeDraftRef = useRef(null);
  const [selectedCueIndex, setSelectedCueIndex] = useState(null);
  const [splitName, setSplitName] = useState("");
  const [eventDrag, setEventDrag] = useState(null);
  const eventDragRef = useRef(null);
  const [selectedEventMarker, setSelectedEventMarker] = useState(null);
  const timelineScrollRef = useRef(null);
  const [audioHistory, setAudioHistory] = useState({ past: [], future: [] });
  const commitAudioFiles = (nextFiles) => {
    const current = Array.isArray(audioFiles) ? audioFiles : [];
    if (JSON.stringify(current) === JSON.stringify(nextFiles)) return;
    setAudioHistory((history) => ({ past: [...history.past.slice(-49), current], future: [] }));
    onAudioFilesChange?.(nextFiles);
  };
  const undoAudioFiles = () => {
    if (!audioHistory.past.length) return;
    const previous = audioHistory.past[audioHistory.past.length - 1];
    setAudioHistory((history) => ({ past: history.past.slice(0, -1), future: [...history.future, audioFiles] }));
    onAudioFilesChange?.(previous);
  };
  const redoAudioFiles = () => {
    if (!audioHistory.future.length) return;
    const next = audioHistory.future[audioHistory.future.length - 1];
    setAudioHistory((history) => ({ past: [...history.past, audioFiles], future: history.future.slice(0, -1) }));
    onAudioFilesChange?.(next);
  };
  const lanes = useMemo(() => Object.entries(animations).map(([name, clip], index) => {
    const frames = Array.isArray(clip?.frames) ? clip.frames : [];
    const cues = Array.isArray(audioByAnimation[name]) ? audioByAnimation[name] : [];
    const total = frames.reduce((sum, ref, i) => sum + durationAt(clip, ref, i), 0);
    return { name, clip, frames, cues, total, color: TRACK_COLORS[index % TRACK_COLORS.length] };
  }), [animations, audioByAnimation]);
  const selectedLane = lanes.find((lane) => lane.name === selectedAnimation);
  const playheadMs = selectedLane ? getAtlasAnimationFrameStartMs(selectedLane.clip, selectedPosition) : 0;
  const maxDuration = Math.max(1000, ...lanes.map((lane) => lane.total),
    ...lanes.flatMap((lane) => lane.cues.map((cue) => {
      const at = Number(cue.atMs) || getAtlasAnimationFrameStartMs(lane.clip, Number(cue.frameIndex) || 0);
      return at + (Number(cue.durationMs) || 500);
    })),
    ...Object.values(monsterBehavior?.events || {}).flatMap((entry) => (entry?.steps || [])
      .filter((step) => step.kind === "fx" || step.kind === "projectile")
      .map((step) => Math.max(0, Number(step.atMs) || 0) + 250)));
  const pixelsPerSecond = 90 * zoom;
  const width = Math.max(700, maxDuration / 1000 * pixelsPerSecond + 100);
  const ticks = Array.from({ length: Math.ceil(maxDuration / 1000) + 1 }, (_, i) => i);
  const selectedEventStep = selectedEventMarker
    ? monsterBehavior?.events?.[selectedEventMarker.eventId]?.steps?.[selectedEventMarker.stepIndex] || null
    : null;

  return <section className="fx-atlas-multitrack" aria-label="Animation timeline متعدد المسارات">
    <header className="fx-atlas-multitrack-head">
      <div><small>ANIMATION WORKSPACE</small><h4>Timeline الحركات والصوت</h4>
        <p>مسارات الحركات مبنية مباشرة من atlasAnimations، مع صور الإطارات وموضع التشغيل الحالي ومسارات مستقلة للصوت.</p></div>
      <div className="fx-atlas-timeline-tools">
        <label>تكبير المسارات · {Math.round(zoom * 100)}%
          <input type="range" min="50" max="300" step="10" value={Math.round(zoom * 100)} onChange={e => setZoom(Number(e.target.value) / 100)} />
        </label>
        <button type="button" onClick={() => {
          const viewportWidth = timelineScrollRef.current?.clientWidth || 700;
          const fitScale = (viewportWidth - 100) / Math.max(1, maxDuration / 1000 * 90);
          setZoom(Math.max(0.5, Math.min(3, fitScale)));
        }}>ملاءمة العرض</button>
        <button type="button" onClick={() => setCollapsed(v => !v)}>{collapsed ? "إظهار المسارات" : "طي المسارات"}</button>
      </div>
    </header>
    <div className="fx-atlas-timeline-edit-tools" role="toolbar" aria-label="أدوات تحرير Timeline">
      <button type="button" className={!rangeMode ? "is-active" : ""} onClick={() => { setRangeMode(false); setRangeSelection(null); setRangeAnchor(null); }}>تحديد إطار</button>
      <button type="button" className={rangeMode ? "is-active" : ""} onClick={() => { setRangeMode(true); setRangeSelection(null); setRangeAnchor(null); }}>تحديد نطاق</button>
      <button type="button" disabled={!selectedLane || !selectedLane.frames.length} onClick={() => onDuplicateFrame?.(selectedAnimation, selectedPosition, selectedAnimation, selectedPosition + 1)}>تكرار الإطار</button>
      <button type="button" className="is-danger" disabled={!selectedLane || !selectedLane.frames.length} onClick={() => onRemoveFrame?.(selectedAnimation, selectedPosition)}>حذف الإطار</button>
      <label className="fx-atlas-timeline-split-name">اسم المقطع الجديد
        <input type="text" maxLength="80" value={splitName} onChange={(event) => setSplitName(event.target.value)} placeholder="attack-followup"/>
      </label>
      <button type="button" disabled={!selectedLane || selectedPosition <= 0 || selectedPosition >= selectedLane.frames.length || !splitName.trim()} onClick={() => {
        onSplitAnimation?.(selectedAnimation, selectedPosition, splitName.trim());
        setSplitName("");
      }}>تقسيم من الإطار المحدد</button>
      <button type="button" disabled={!history.past?.length} onClick={onUndo}>تراجع</button>
      <button type="button" disabled={!history.future?.length} onClick={onRedo}>إعادة</button>
      <button type="button" disabled={!audioHistory.past.length} onClick={undoAudioFiles}>تراجع الصوت</button>
      <button type="button" disabled={!audioHistory.future.length} onClick={redoAudioFiles}>إعادة الصوت</button>
      <button type="button" disabled={!eventHistory.past?.length} onClick={onUndoEvent}>تراجع الحدث</button>
      <button type="button" disabled={!eventHistory.future?.length} onClick={onRedoEvent}>إعادة الحدث</button>
      {rangeSelection && <>
        <span>النطاق المحدد: {rangeSelection.start + 1}–{rangeSelection.end + 1}</span>
        <button type="button" disabled={!selectedLane || rangeSelection.animationName !== selectedAnimation || rangeSelection.end - rangeSelection.start + 1 >= selectedLane.frames.length} onClick={() => {
          onTrimRange?.(rangeSelection.animationName, rangeSelection.start, rangeSelection.end);
          setRangeSelection(null);
          setRangeAnchor(null);
        }}>قص الحركة إلى النطاق</button>
        <button type="button" disabled={!selectedLane || rangeSelection.animationName !== selectedAnimation} onClick={() => {
          onDuplicateRange?.(rangeSelection.animationName, rangeSelection.start, rangeSelection.end);
          setRangeSelection(null);
          setRangeAnchor(null);
        }}>تكرار النطاق</button>
        <button type="button" className="is-danger" disabled={!selectedLane || rangeSelection.animationName !== selectedAnimation || rangeSelection.end - rangeSelection.start + 1 >= selectedLane.frames.length} onClick={() => {
          onRemoveRange?.(rangeSelection.animationName, rangeSelection.start, rangeSelection.end);
          setRangeSelection(null);
          setRangeAnchor(null);
        }}>حذف النطاق</button>
      </>}
    </div>
    {!collapsed && <div ref={timelineScrollRef} className="fx-atlas-timeline-scroll" dir="ltr">
      <div className="fx-atlas-timeline-inner" style={{ width }}>
        <div className="fx-atlas-timeline-ruler">
          <div className="fx-atlas-timeline-track-label">TRACK</div>
          <div className="fx-atlas-timeline-ruler-scale">
            {ticks.map(tick => <span key={tick} style={{ left: tick * pixelsPerSecond }}>{tick.toFixed(1)}s</span>)}
          </div>
        </div>
        {lanes.map((lane) => {
          let elapsed = 0;
          const activePlayhead = lane.name === selectedAnimation ? playheadMs : null;
          return <div className={"fx-atlas-timeline-lane" + (lane.name === selectedAnimation ? " is-active" : "")} key={lane.name}>
            <button type="button" className="fx-atlas-timeline-track-label" onClick={() => onSelectAnimation?.(lane.name)} dir="rtl">
              <i style={{ background: lane.color }} />{lane.name}<small>{lane.frames.length} frames</small>
            </button>
            <div className="fx-atlas-timeline-lane-content">
              <div className="fx-atlas-timeline-grid">{ticks.map(tick => <i key={tick} style={{ left: tick * pixelsPerSecond }} />)}</div>
              {lane.frames.map((reference, index) => {
                const start = elapsed;
                const baseDuration = durationAt(lane.clip, reference, index);
                const duration = resizeDraft?.animationName === lane.name && resizeDraft.index === index
                  ? resizeDraft.durationMs : baseDuration;
                elapsed += duration;
                const frame = resolveFrame(reference, atlasFrames);
                const frameName = String(frame?.name ?? (reference && typeof reference === "object" ? reference.frame ?? reference.name ?? reference.index : reference) ?? "?");
                const selected = lane.name === selectedAnimation && index === selectedPosition;
                const inRange = rangeSelection && rangeSelection.animationName === lane.name && index >= rangeSelection.start && index <= rangeSelection.end;
                return <button type="button" key={lane.name + ":" + index} draggable
                  title={lane.name + " · frame " + index + " · " + frameName + " · " + Math.round(duration) + "ms"}
                  className={"fx-atlas-timeline-frame" + (selected ? " is-current" : "") + (inRange ? " is-range-selected" : "")}
                  style={{ left: start / 1000 * pixelsPerSecond, width: Math.max(34, duration / 1000 * pixelsPerSecond - 2), "--track-color": lane.color }}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", JSON.stringify({ animationName: lane.name, index }));
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    try {
                      const source = JSON.parse(event.dataTransfer.getData("text/plain"));
                      if (source.animationName === lane.name && Number.isInteger(source.index)) onReorderFrame?.(lane.name, source.index, index);
                    } catch {}
                  }}
                  onClick={(event) => {
                    onSelectFrame?.(lane.name, index);
                    if (rangeMode) {
                      const anchor = rangeAnchor?.animationName === lane.name ? rangeAnchor.index : index;
                      setRangeAnchor({ animationName: lane.name, index: anchor });
                      setRangeSelection({ animationName: lane.name, start: Math.min(anchor, index), end: Math.max(anchor, index) });
                    } else {
                      setRangeSelection(null);
                      setRangeAnchor(event.shiftKey && rangeAnchor?.animationName === lane.name ? rangeAnchor : { animationName: lane.name, index });
                      if (event.shiftKey && rangeAnchor?.animationName === lane.name) {
                        setRangeSelection({ animationName: lane.name, start: Math.min(rangeAnchor.index, index), end: Math.max(rangeAnchor.index, index) });
                      }
                    }
                  }}>
                  <FrameThumbnail image={image} frame={frame} label={frameName}/>
                  <span className="fx-atlas-timeline-frame-meta"><b>{index + 1}</b><small>{Math.round(duration)}ms</small></span>
                  <span className="fx-atlas-timeline-trim-handle" role="slider" aria-label={"تغيير مدة الإطار " + (index + 1)}
                    aria-valuemin={16} aria-valuemax={2000} aria-valuenow={Math.round(duration)} tabIndex={0}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      const initial = { animationName: lane.name, index, startX: event.clientX, startDuration: baseDuration, durationMs: baseDuration };
                      resizeDraftRef.current = initial;
                      setResizeDraft(initial);
                    }}
                    onPointerMove={(event) => {
                      const current = resizeDraftRef.current;
                      if (!current || current.animationName !== lane.name || current.index !== index) return;
                      const nextDuration = Math.max(16, Math.min(2000, Math.round(current.startDuration + (event.clientX - current.startX) / pixelsPerSecond * 1000)));
                      const next = { ...current, durationMs: nextDuration };
                      resizeDraftRef.current = next;
                      setResizeDraft(next);
                    }}
                    onPointerUp={(event) => {
                      const current = resizeDraftRef.current;
                      if (!current || current.animationName !== lane.name || current.index !== index) return;
                      event.stopPropagation();
                      onDurationChange?.(lane.name, index, current.durationMs);
                      resizeDraftRef.current = null;
                      setResizeDraft(null);
                    }}
                    onPointerCancel={() => { resizeDraftRef.current = null; setResizeDraft(null); }}
                  />
                </button>;
              })}
              {lane.name === "attack" && hitFrame != null && hitFrame !== "" && Number.isInteger(Number(hitFrame)) && Number(hitFrame) >= 0 && Number(hitFrame) < lane.frames.length &&
                <button type="button" className="fx-atlas-timeline-marker fx-hit-marker" style={{ left: getAtlasAnimationFrameStartMs(lane.clip, Number(hitFrame)) / 1000 * pixelsPerSecond }}
                  title={"Hit marker · frame " + (Number(hitFrame) + 1) + " · اسحب لتغيير لحظة الإصابة"}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                    const bounds = event.currentTarget.parentElement.getBoundingClientRect();
                    const atMs = Math.max(0, (event.clientX - bounds.left) / pixelsPerSecond * 1000);
                    const nextFrame = getAtlasAnimationFrameIndexAtMs(lane.clip, atMs);
                    if (nextFrame !== Number(hitFrame)) onHitFrameChange?.(nextFrame);
                  }}
                  onClick={() => onSelectAnimation?.(lane.name)}>HIT</button>}
              {(monsterBehavior?.events?.[lane.name]?.steps || []).map((step, stepIndex) => {
                if (step.kind !== "fx" && step.kind !== "projectile") return null;
                const atMs = eventDrag?.eventId === lane.name && eventDrag.stepIndex === stepIndex
                  ? eventDrag.atMs : Math.max(0, Number(step.atMs) || 0);
                return <button type="button" key={step.id || lane.name + ":event:" + stepIndex}
                  className={"fx-atlas-timeline-marker " + (step.kind === "fx" ? "fx-monster-event-fx" : "fx-monster-event-projectile") + (selectedEventMarker?.eventId === lane.name && selectedEventMarker?.stepIndex === stepIndex ? " is-selected" : "")}
                  style={{ left: atMs / 1000 * pixelsPerSecond }}
                  title={(step.kind === "fx" ? "Effect" : "Projectile") + " · " + (step.effectId || step.channel || step.attackId || "") + " · " + Math.round(atMs) + "ms"}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    const nextDrag = { eventId: lane.name, stepIndex, startX: event.clientX, startAtMs: atMs, atMs };
                    eventDragRef.current = nextDrag;
                    setEventDrag(nextDrag);
                  }}
                  onPointerMove={(event) => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                    const current = eventDragRef.current;
                    if (current?.eventId !== lane.name || current.stepIndex !== stepIndex) return;
                    const nextDrag = {
                      ...current,
                      atMs: Math.max(0, Math.min(10000, Math.round(current.startAtMs + (event.clientX - current.startX) / pixelsPerSecond * 1000)))
                    };
                    eventDragRef.current = nextDrag;
                    setEventDrag(nextDrag);
                  }}
                  onPointerUp={(event) => {
                    event.stopPropagation();
                    const current = eventDragRef.current;
                    if (current?.eventId === lane.name && current.stepIndex === stepIndex) {
                      onEventStepTimeChange?.(lane.name, stepIndex, current.atMs);
                    }
                    eventDragRef.current = null;
                    setEventDrag(null);
                  }}
                  onPointerCancel={() => {
                    eventDragRef.current = null;
                    setEventDrag(null);
                  }}
                  onClick={() => { setSelectedEventMarker({ eventId: lane.name, stepIndex }); onSelectAnimation?.(lane.name); }}>{step.kind === "fx" ? "FX" : "PRJ"}</button>;
              })}
              {activePlayhead != null && <span className="fx-atlas-timeline-playhead" style={{ left: activePlayhead / 1000 * pixelsPerSecond }} aria-label="موضع التشغيل الحالي"/>}
            </div>
          </div>;
        })}
        {animations.attack?.frames?.length > 0 && <aside className="fx-atlas-timeline-properties fx-atlas-event-properties">
          <strong>حدث الإصابة · HIT</strong>
          <label>موضع الإصابة (إطار attack)
            <input type="number" min="0" max={animations.attack.frames.length - 1} step="1"
              value={hitFrame ?? ""}
              onChange={(event) => onHitFrameChange?.(event.target.value === "" ? null : Math.max(0, Math.min(animations.attack.frames.length - 1, Math.trunc(Number(event.target.value) || 0))))}/>
          </label>
          <small>يمكن سحب علامة HIT على مسار attack لتغيير إطار تنفيذ الضرر.</small>
        </aside>}
        {selectedLane && <aside className="fx-atlas-timeline-properties">
          <strong>خصائص الإطار المحدد</strong>
          <span>{selectedAnimation} · Frame {selectedPosition + 1}</span>
          <label>مدة الإطار (ms)
            <input type="number" min="16" max="2000" step="1"
              value={Math.round(durationAt(selectedLane.clip, selectedLane.frames[selectedPosition], selectedPosition))}
              onChange={(event) => { if (event.target.value !== "") onDurationChange?.(selectedAnimation, selectedPosition, Number(event.target.value)); }}/>
          </label>
          <small>السحب والإفلات يعيد ترتيب الإطارات داخل الحركة نفسها ويحفظ الترتيب في atlasAnimations.</small>
        </aside>}
        {selectedCueIndex != null && audioFiles[selectedCueIndex] && <aside className="fx-atlas-timeline-properties fx-atlas-audio-properties">
          <strong>خصائص مقطع الصوت</strong>
          <span>{audioFiles[selectedCueIndex].file?.name || audioFiles[selectedCueIndex].name || "Audio cue"}</span>
          <label>الحركة / الحدث
            <select value={audioFiles[selectedCueIndex].state || selectedAnimation || ""} onChange={(event) => {
              const next = audioFiles.map((entry, index) => index === selectedCueIndex ? { ...entry, state: event.target.value, frameIndex: 0, atMs: 0 } : entry);
              commitAudioFiles(next);
            }}>
              {Object.keys(animations).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label>موضع الإطار
            <select disabled={assetType !== "monster"} value={Math.max(0, Math.min((animations[audioFiles[selectedCueIndex].state]?.frames?.length || 1) - 1, Number(audioFiles[selectedCueIndex].frameIndex) || 0))}
              onChange={(event) => {
                const state = audioFiles[selectedCueIndex].state || selectedAnimation;
                const frameIndex = Number(event.target.value);
                const atMs = getAtlasAnimationFrameStartMs(animations[state], frameIndex);
                commitAudioFiles(audioFiles.map((entry, index) => index === selectedCueIndex ? { ...entry, frameIndex, atMs } : entry));
              }}>
              {(assetType === "monster" ? (animations[audioFiles[selectedCueIndex].state]?.frames || []) : [null]).map((_, index) => <option key={index} value={index}>Frame {index + 1}</option>)}
            </select>
            {assetType !== "monster" && <small>أصوات النباتات تعمل عند بداية الحركة فقط وفق Runtime الحالي.</small>}
          </label>
          <label>مستوى الصوت
            <input type="range" min="0" max="1" step="0.05" value={audioFiles[selectedCueIndex].volume ?? 1}
              onChange={(event) => commitAudioFiles(audioFiles.map((entry, index) => index === selectedCueIndex ? { ...entry, volume: Number(event.target.value) } : entry))}/>
          </label>
          <label>مدة تشغيل الصوت · ms
            <input type="number" min="20" max="10000" step="10" value={audioFiles[selectedCueIndex].durationMs ?? ""} placeholder="كامل الملف"
              onChange={(event) => commitAudioFiles(audioFiles.map((entry, index) => index === selectedCueIndex
                ? { ...entry, durationMs: event.target.value === "" ? null : Math.max(20, Math.min(10000, Number(event.target.value) || 20)) }
                : entry))}/>
          </label>
          <label>السرعة
            <input type="number" min="0.5" max="2" step="0.05" value={audioFiles[selectedCueIndex].rate ?? 1}
              onChange={(event) => commitAudioFiles(audioFiles.map((entry, index) => index === selectedCueIndex ? { ...entry, rate: Math.max(0.5, Math.min(2, Number(event.target.value) || 1)) } : entry))}/>
          </label>
          <label><input type="checkbox" checked={audioFiles[selectedCueIndex].loop === true} onChange={(event) => commitAudioFiles(audioFiles.map((entry, index) => index === selectedCueIndex ? { ...entry, loop: event.target.checked } : entry))}/> تكرار</label>
          <button type="button" className="is-danger" onClick={() => { commitAudioFiles(audioFiles.filter((_, index) => index !== selectedCueIndex)); setSelectedCueIndex(null); }}>إزالة الصوت</button>
        </aside>}
        {selectedEventStep && selectedEventMarker && <aside className="fx-atlas-timeline-properties fx-atlas-event-properties">
          <strong>{selectedEventStep.kind === "fx" ? "خصائص علامة المؤثر" : "خصائص علامة القذيفة"}</strong>
          <span>{selectedEventMarker.eventId} · {selectedEventStep.kind} · Step {selectedEventMarker.stepIndex + 1}</span>
          <label>التوقيت (ms)
            <input type="number" min="0" max="10000" step="10" value={Number(selectedEventStep.atMs) || 0}
              onChange={(event) => onEventStepChange?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex, { atMs: Math.max(0, Math.min(10000, Number(event.target.value) || 0)) })}/>
          </label>
          {selectedEventStep.kind === "fx" && <>
            <label>مصدر المؤثر
              <select value={selectedEventStep.channel ? "channel" : "library"} onChange={(event) => onEventStepChange?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex, event.target.value === "channel" ? { channel: "hit", effectId: undefined } : { effectId: "burn", channel: undefined })}>
                <option value="library">مكتبة المؤثرات</option><option value="channel">قناة FX Studio</option>
              </select>
            </label>
            {selectedEventStep.channel ? <label>قناة FX Studio
              <select value={selectedEventStep.channel} onChange={(event) => onEventStepChange?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex, { channel: event.target.value })}>
                {["fire", "impact", "trail", "hit", "death", "dust", "smoke"].map((channel) => <option key={channel} value={channel}>{channel}</option>)}
              </select>
            </label> : <label>المؤثر
              <select value={selectedEventStep.effectId || "burn"} onChange={(event) => onEventStepChange?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex, { effectId: event.target.value })}>
                {MONSTER_EFFECTS.map((effect) => <option key={effect.id} value={effect.id}>{effect.nameAr} · {effect.category}</option>)}
              </select>
            </label>}
            {[
              ["scale", "الحجم", 0.05, 6, 0.05],
              ["alpha", "الشفافية", 0, 1, 0.05],
              ["rotation", "الدوران", -360, 360, 1],
              ["intensity", "الشدة", 0.1, 3, 0.1],
              ["speed", "السرعة", 0.1, 5, 0.1],
              ["durationMs", "المدة (ms)", 20, 10000, 10]
            ].map(([field, label, min, max, step]) => <label key={field}>{label}
              <input type="number" min={min} max={max} step={step} value={selectedEventStep[field] ?? (field === "durationMs" ? 650 : 1)}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (event.target.value !== "" && Number.isFinite(value)) onEventStepChange?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex, { [field]: Math.max(min, Math.min(max, value)) });
                }}/>
            </label>)}
            <label>إزاحة X
              <input type="number" value={selectedEventStep.offset?.x ?? 0}
                onChange={(event) => onEventStepChange?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex, { offset: { ...(selectedEventStep.offset || {}), x: Number(event.target.value) || 0 } })}/>
            </label>
            <label>إزاحة Y
              <input type="number" value={selectedEventStep.offset?.y ?? 0}
                onChange={(event) => onEventStepChange?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex, { offset: { ...(selectedEventStep.offset || {}), y: Number(event.target.value) || 0 } })}/>
            </label>
          </>}
          {selectedEventStep.kind === "projectile" && <label>الهجوم المرتبط
            <select value={selectedEventStep.attackId || ""} onChange={(event) => onEventStepChange?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex, { attackId: event.target.value })}>
              {(monsterBehavior?.attacks || []).filter((attack) => attack.kind === "projectile" && attack.enabled !== false).map((attack) => <option key={attack.id} value={attack.id}>{attack.label || attack.id}</option>)}
              {!(monsterBehavior?.attacks || []).some((attack) => attack.id === selectedEventStep.attackId && attack.kind === "projectile" && attack.enabled !== false) && <option value={selectedEventStep.attackId || ""} disabled>حدد هجوماً مقذوفاً مفعّلاً</option>}
            </select>
          </label>}
          <small>التعديلات تُكتب إلى خطوة الحدث الأصلية في monsterBehavior وتُحفظ مع إصدار Atlas نفسه.</small>
          <button type="button" className="is-danger" onClick={() => { onEventStepRemove?.(selectedEventMarker.eventId, selectedEventMarker.stepIndex); setSelectedEventMarker(null); }}>حذف علامة الحدث</button>
          <button type="button" onClick={() => setSelectedEventMarker(null)}>إغلاق الخصائص</button>
        </aside>}
        {lanes.flatMap((lane) => lane.cues.map((cue, cueIndex) => {
          const atMs = Number(cue.atMs) || getAtlasAnimationFrameStartMs(lane.clip, Number(cue.frameIndex) || 0);
          const duration = Math.max(80, Number(cue.durationMs) || 500);
          const label = cue.file?.name || cue.name || cue.id || "audio";
          return <div className="fx-atlas-timeline-audio-lane" key={lane.name + ":audio:" + (cue.id || cueIndex)}>
            <div className="fx-atlas-timeline-track-label" dir="rtl"><i/>♪ {lane.name}<small>{label}</small></div>
            <div className="fx-atlas-timeline-lane-content"
              onDragOver={(event) => { if (event.dataTransfer.types.includes("text/plain")) event.preventDefault(); }}
              onDrop={(event) => {
                event.preventDefault();
                try {
                  const payload = JSON.parse(event.dataTransfer.getData("text/plain"));
                  if (payload.kind !== "audioCue" || !Number.isInteger(payload.sourceIndex)) return;
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const targetMs = Math.max(0, (event.clientX - bounds.left) / pixelsPerSecond * 1000);
                  const frameIndex = assetType === "monster" ? getAtlasAnimationFrameIndexAtMs(lane.clip, targetMs) : 0;
                  const nextAtMs = assetType === "monster" ? getAtlasAnimationFrameStartMs(lane.clip, frameIndex) : 0;
                  commitAudioFiles(audioFiles.map((entry, sourceIndex) => sourceIndex === payload.sourceIndex
                    ? { ...entry, state: lane.name, frameIndex, atMs: nextAtMs }
                    : entry));
                  setSelectedCueIndex(payload.sourceIndex);
                } catch {}
              }}>
              <div className="fx-atlas-timeline-grid">{ticks.map(tick => <i key={tick} style={{ left: tick * pixelsPerSecond }} />)}</div>
              <button type="button" draggable={Number.isInteger(cue.sourceIndex)} className="fx-atlas-timeline-audio-clip" style={{ left: atMs / 1000 * pixelsPerSecond, width: Math.max(26, duration / 1000 * pixelsPerSecond), "--track-color": lane.color }}
                onDragStart={(event) => {
                  if (!Number.isInteger(cue.sourceIndex)) return;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", JSON.stringify({ kind: "audioCue", sourceIndex: cue.sourceIndex }));
                }}
                title={label + " · " + Math.round(atMs) + "ms · اسحب لنقل الصوت إلى حركة أو إطار آخر"}
                onClick={() => { onSelectFrame?.(lane.name, Number(cue.frameIndex) || 0); if (Number.isInteger(cue.sourceIndex)) setSelectedCueIndex(cue.sourceIndex); }}>
                <AudioWaveform src={cue.previewUrl} label={label}/><span>♪ {label}</span><small>{Math.round(atMs)}ms</small>
              </button>
              {lane.name === selectedAnimation && <span className="fx-atlas-timeline-playhead" style={{ left: playheadMs / 1000 * pixelsPerSecond }}/>}
            </div>
          </div>;
        }))}
      </div>
    </div>}
    <footer className="fx-atlas-timeline-legend"><span><i className="fx-hit-dot" /> Hit frame</span><span><i className="fx-audio-dot" /> Audio clips</span><span><i className="fx-playhead-dot" /> Playhead</span><span>الزووم بصري فقط ولا يغيّر بيانات الإطارات أو حجم الشخصية في اللعبة.</span></footer>
  </section>;
}
