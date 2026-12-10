"use client";

import { useMemo, useState } from "react";
import { getAtlasAnimationFrameStartMs } from "../../game/studio/atlasAudioCues.mjs";

const TRACK_COLORS = ["#6e9b65", "#5d9bb5", "#c58d50", "#a77db8", "#bd7770", "#8eaa78", "#b2a05e"];

function durationAt(clip, reference, index) {
  const value = Number(reference?.durationMs ?? reference?.duration ?? clip?.frameDurationsMs?.[index]);
  return Number.isFinite(value) && value > 0 ? value : 1000 / (Number(clip?.fps) || 10);
}

export default function AtlasMultitrackTimeline({
  animations = {}, audioByAnimation = {}, selectedAnimation, selectedPosition = 0,
  hitFrame = null, onSelectFrame, onSelectAnimation
}) {
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState(false);
  const lanes = useMemo(() => Object.entries(animations).map(([name, clip], index) => {
    const frames = Array.isArray(clip?.frames) ? clip.frames : [];
    const cues = Array.isArray(audioByAnimation[name]) ? audioByAnimation[name] : [];
    const total = frames.reduce((sum, ref, i) => sum + durationAt(clip, ref, i), 0);
    return { name, clip, frames, cues, total, color: TRACK_COLORS[index % TRACK_COLORS.length] };
  }), [animations, audioByAnimation]);
  const maxDuration = Math.max(1000, ...lanes.map((lane) => lane.total));
  const pixelsPerSecond = 90 * zoom;
  const width = Math.max(700, maxDuration / 1000 * pixelsPerSecond + 100);
  const ticks = Array.from({ length: Math.ceil(maxDuration / 1000) + 1 }, (_, i) => i);

  return <section className="fx-atlas-multitrack" aria-label="Animation timeline متعدد المسارات">
    <header className="fx-atlas-multitrack-head">
      <div><small>ANIMATION WORKSPACE</small><h4>Timeline الحركات والصوت</h4>
        <p>كل مسار يعرض تسلسل الحركة الفعلي من atlasAnimations؛ لا توجد إعادة تجميع أو قصّ لمراجع الإطارات.</p></div>
      <div className="fx-atlas-timeline-tools">
        <label>تكبير المسارات · {Math.round(zoom * 100)}%
          <input type="range" min="50" max="300" step="10" value={Math.round(zoom * 100)} onChange={e => setZoom(Number(e.target.value) / 100)} />
        </label>
        <button type="button" onClick={() => setCollapsed(v => !v)}>{collapsed ? "إظهار المسارات" : "طي المسارات"}</button>
      </div>
    </header>
    {!collapsed && <div className="fx-atlas-timeline-scroll" dir="ltr">
      <div className="fx-atlas-timeline-inner" style={{ width }}>
        <div className="fx-atlas-timeline-ruler">
          <div className="fx-atlas-timeline-track-label">TRACK</div>
          <div className="fx-atlas-timeline-ruler-scale">
            {ticks.map(tick => <span key={tick} style={{ left: tick * pixelsPerSecond }}>{tick.toFixed(1)}s</span>)}
          </div>
        </div>
        {lanes.map((lane, laneIndex) => {
          let elapsed = 0;
          return <div className={"fx-atlas-timeline-lane" + (lane.name === selectedAnimation ? " is-active" : "")} key={lane.name}>
            <button type="button" className="fx-atlas-timeline-track-label" onClick={() => onSelectAnimation?.(lane.name)} dir="rtl">
              <i style={{ background: lane.color }} />{lane.name}<small>{lane.frames.length} frames</small>
            </button>
            <div className="fx-atlas-timeline-lane-content">
              <div className="fx-atlas-timeline-grid">
                {ticks.map(tick => <i key={tick} style={{ left: tick * pixelsPerSecond }} />)}
              </div>
              {lane.frames.map((reference, index) => {
                const start = elapsed;
                const duration = durationAt(lane.clip, reference, index);
                elapsed += duration;
                const raw = reference && typeof reference === "object" ? (reference.frame ?? reference.name ?? reference.index) : reference;
                const frameName = String(raw ?? "?");
                const selected = lane.name === selectedAnimation && index === selectedPosition;
                return <button type="button" key={lane.name + ":" + index} title={lane.name + " · frame " + index + " · " + frameName + " · " + Math.round(duration) + "ms"}
                  className={"fx-atlas-timeline-frame" + (selected ? " is-current" : "")}
                  style={{ left: start / 1000 * pixelsPerSecond, width: Math.max(12, duration / 1000 * pixelsPerSecond - 2), "--track-color": lane.color }}
                  onClick={() => onSelectFrame?.(lane.name, index)}>
                  <b>{index + 1}</b><span>{frameName}</span><small>{Math.round(duration)}ms</small>
                </button>;
              })}
              {lane.name === "attack" && hitFrame != null && hitFrame !== "" && Number.isInteger(Number(hitFrame)) && Number(hitFrame) >= 0 && Number(hitFrame) < lane.frames.length &&
                <span className="fx-atlas-timeline-marker fx-hit-marker" style={{ left: getAtlasAnimationFrameStartMs(lane.clip, Number(hitFrame)) / 1000 * pixelsPerSecond }} title={"Hit · frame " + hitFrame}>HIT</span>}
              {lane.cues.map((cue, cueIndex) => <span key={cue.id || cueIndex} className="fx-atlas-timeline-marker fx-audio-marker"
                style={{ left: (Number(cue.atMs) || getAtlasAnimationFrameStartMs(lane.clip, Number(cue.frameIndex) || 0)) / 1000 * pixelsPerSecond }}
                title={"Sound cue · " + (cue.file?.name || cue.name || cue.id || "audio")}>♪</span>)}
            </div>
          </div>;
        })}
        <div className="fx-atlas-timeline-audio-summary">
          <div className="fx-atlas-timeline-track-label">AUDIO / EVENTS</div>
          <div>علامات HIT و♪ موضوعة على زمن الحركة الفعلي. اختر أي إطار من المسار لعرضه في نافذة Phaser.</div>
        </div>
      </div>
    </div>}
    <footer className="fx-atlas-timeline-legend"><span><i className="fx-hit-dot" /> Hit frame</span><span><i className="fx-audio-dot" /> Audio cue</span><span>المقياس يغيّر العرض فقط ولا يغيّر مدد الإطارات أو حجم الشخصية في اللعبة.</span></footer>
  </section>;
}
