"use client";

import { getAtlasAudioStates, getAtlasAnimationFrameStartMs } from "../../game/studio/atlasAudioCues.mjs";

function frameIndexFor(entry, clip) {
  if (!clip?.frames?.length) return 0;
  const index = Number(entry.frameIndex);
  return Number.isInteger(index) ? Math.max(0, Math.min(clip.frames.length - 1, index)) : 0;
}

export default function AtlasAudioCueEditor({
  files = [],
  type = "plant",
  animations = {},
  onChange,
  onRemove,
  disabled = false
}) {
  const states = getAtlasAudioStates(type);
  function update(index, patch) {
    onChange?.(files.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...patch } : entry));
  }

  return <section className="fx-atlas-audio-cue-editor" aria-label="أصوات الحركات وتوقيتاتها">
    <div className="fx-atlas-audio-cue-heading">
      <div><strong>أصوات الحركات والتوقيتات</strong>
        <small>{files.length} ملف صوتي · يمكن ربط عدة بدائل بالحركة نفسها أو وضع أصوات الوحش عند إطارات مختلفة.</small>
      </div>
    </div>
    {files.map((entry, index) => {
      const clip = animations?.[entry.state];
      const selectedFrame = frameIndexFor(entry, clip);
      const atMs = type === "plant" ? 0 : clip?.frames?.length
        ? getAtlasAnimationFrameStartMs(clip, selectedFrame, clip.fps || 10)
        : Math.max(0, Number(entry.atMs) || 0);
      const name = entry.file?.name || entry.name || entry.assetId || entry.key || "صوت " + (index + 1);
      const source = entry.previewUrl || entry.path || "";
      const supported = states.includes(entry.state);
      return <article className="fx-atlas-audio-cue-row" key={entry.id || entry.assetId || entry.key || name + ":" + index}>
        <div className="fx-atlas-audio-cue-file">
          <strong>{name}</strong>
          {source ? <audio controls preload="none" src={source} /> : <small className="fx-warning">لا يوجد مسار معاينة لهذا الصوت.</small>}
        </div>
        <label>الحركة / الحدث
          <select value={entry.state || ""} disabled={disabled} onChange={(event) => update(index, {
            state: event.target.value, frameIndex: 0, atMs: 0,
            loop: event.target.value === "walk"
          })}>
            {!supported && entry.state && <option value={entry.state}>{entry.state} · غير مدعوم لهذا النوع</option>}
            {states.map((state) => <option key={state} value={state}>{state}</option>)}
          </select>
        </label>
        {type === "monster" && clip?.frames?.length > 0 ? <label>موضع الصوت داخل الحركة
          <select value={selectedFrame} disabled={disabled} onChange={(event) => {
            const frameIndex = Number(event.target.value);
            update(index, { frameIndex, atMs: getAtlasAnimationFrameStartMs(clip, frameIndex, clip.fps || 10) });
          }}>
            {clip.frames.map((_, frameIndex) => <option key={frameIndex} value={frameIndex}>
              إطار {frameIndex + 1} · {getAtlasAnimationFrameStartMs(clip, frameIndex, clip.fps || 10)} ms
            </option>)}
          </select>
        </label> : type === "monster" ? <label>توقيت الحدث · ms
          <input type="number" min="0" max="10000" step="1" value={entry.atMs ?? 0} disabled={disabled}
            onChange={(event) => update(index, { atMs: Math.max(0, Math.min(10000, Number(event.target.value) || 0)), frameIndex: 0 })} />
        </label> : <p className="fx-atlas-audio-cue-start">يعمل عند بداية الحركة (0 ms)؛ Runtime النباتات لا يدعم توقيتاً داخلياً بعد.</p>}
        <div className="fx-atlas-audio-cue-options">
          <label><input type="checkbox" checked={entry.loop ?? entry.state === "walk"} disabled={disabled}
            onChange={(event) => update(index, { loop: event.target.checked })} /> تكرار الصوت</label>
          <label>مستوى الصوت
            <input type="range" min="0" max="1" step="0.05" value={entry.volume ?? 1} disabled={disabled}
              onChange={(event) => update(index, { volume: Number(event.target.value) })} />
          </label>
          <label>السرعة
            <input type="number" min="0.5" max="2" step="0.05" value={entry.rate ?? 1} disabled={disabled}
              onChange={(event) => update(index, { rate: Math.max(0.5, Math.min(2, Number(event.target.value) || 1)) })} />
          </label>
          <label>مدة تشغيل الصوت · ms
            <input type="number" min="20" max="10000" step="10" value={entry.durationMs ?? ""} placeholder="كامل الملف" disabled={disabled}
              onChange={(event) => update(index, { durationMs: event.target.value === "" ? null : Math.max(20, Math.min(10000, Number(event.target.value) || 20)) })} />
          </label>
          <label>الوزن
            <input type="number" min="0.01" max="100" step="0.1" value={entry.weight ?? 1} disabled={disabled}
              onChange={(event) => update(index, { weight: Math.max(0.01, Math.min(100, Number(event.target.value) || 1)) })} />
          </label>
          <label>الاحتمال
            <input type="number" min="0" max="1" step="0.05" value={entry.probability ?? 1} disabled={disabled}
              onChange={(event) => update(index, { probability: Math.max(0, Math.min(1, Number(event.target.value) || 0)) })} />
          </label>
        </div>
        <div className="fx-atlas-audio-cue-meta">
          <span>{entry.state || "—"} · {atMs} ms</span>
          {onRemove && <button type="button" className="fx-atlas-danger-button" disabled={disabled}
            onClick={() => onRemove(index)}>إزالة الصوت</button>}
        </div>
      </article>;
    })}
    {files.length === 0 && <p className="fx-help">لم تتم إضافة أصوات. يمكنك استيراد Atlas دون صوت.</p>}
  </section>;
}
