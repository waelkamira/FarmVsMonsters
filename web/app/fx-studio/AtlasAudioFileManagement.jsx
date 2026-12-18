"use client";

import { useState } from "react";
import { getAtlasAudioStates } from "../../game/studio/atlasAudioCues.mjs";

export default function AtlasAudioFileManagement({ assetType, audioFiles = [], disabled = false, busy = false, onManage }) {
  const [audioState, setAudioState] = useState("walk");
  const [replaceAudioId, setReplaceAudioId] = useState("");
  const states = getAtlasAudioStates(assetType);
  return <section className="fx-atlas-audio-management" aria-label="إدارة ملفات صوت الشخصية">
    <strong>إضافة واستبدال ملفات الصوت</strong>
    <label>الحركة المرتبطة
      <select value={audioState} onChange={(event) => setAudioState(event.target.value)} disabled={disabled || busy}>
        {states.map((state) => <option key={state} value={state}>{state}</option>)}
      </select>
    </label>
    <label>استبدال ملف موجود (اختياري)
      <select value={replaceAudioId} onChange={(event) => { const selected = audioFiles.find((entry) => entry.assetId === event.target.value); setReplaceAudioId(event.target.value); if (selected?.state) setAudioState(selected.state); }} disabled={disabled || busy}>
        <option value="">إضافة ملف جديد</option>
        {audioFiles.map((entry) => <option key={entry.assetId} value={entry.assetId}>{entry.name || entry.filename || entry.assetId}</option>)}
      </select>
    </label>
    <label>ملف الصوت
      <input type="file" accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4" disabled={disabled || busy} onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void onManage?.(file, replaceAudioId ? "replace" : "add", replaceAudioId, audioState);
        event.target.value = "";
      }} />
    </label>
    <p className="fx-help">الصيغ المدعومة MP3 وWAV وOGG وM4A، بحد أقصى 8 MB لكل ملف.</p>
  </section>;
}
