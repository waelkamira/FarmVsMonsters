"use client";

import { useState } from "react";
import { getAtlasAudioStates } from "../../game/studio/atlasAudioCues.mjs";

export default function AtlasAudioFileManagement({ assetType, audioFiles = [], disabled = false, busy = false, draftMode = false, onManage, onDraftFilesChange }) {
  const states = getAtlasAudioStates(assetType);
  const [audioState, setAudioState] = useState(states[0] || "walk");
  const [replaceAudioId, setReplaceAudioId] = useState("");
  const selectedId = draftMode && !replaceAudioId.startsWith("draft:") ? "" : replaceAudioId;
  return <section className="fx-atlas-audio-management" aria-label="إدارة ملفات صوت الشخصية">
    <strong>إضافة واستبدال ملفات الصوت</strong>
    <label>الحركة المرتبطة
      <select value={audioState} onChange={(event) => setAudioState(event.target.value)} disabled={disabled || busy}>
        {states.map((state) => <option key={state} value={state}>{state}</option>)}
      </select>
    </label>
    <label>استبدال ملف موجود (اختياري)
      <select value={selectedId} onChange={(event) => {
        const selected = !event.target.value ? null : draftMode
          ? audioFiles[Number(event.target.value.slice(6))]
          : audioFiles.find((entry) => entry.assetId === event.target.value);
        setReplaceAudioId(event.target.value);
        if (selected?.state) setAudioState(selected.state);
      }} disabled={disabled || busy}>
        <option value="">إضافة ملف جديد</option>
        {audioFiles.map((entry, index) => <option key={entry.assetId || entry.id || index} value={draftMode ? "draft:" + index : entry.assetId}>{entry.file?.name || entry.name || entry.filename || entry.assetId || entry.state}</option>)}
      </select>
    </label>
    <label>ملف الصوت
      <input type="file" accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4" disabled={disabled || busy} onChange={(event) => {
        const file = event.target.files?.[0];
        if (file && draftMode) {
          const index = selectedId.startsWith("draft:") ? Number(selectedId.slice(6)) : -1;
          const next = [...audioFiles];
          if (index >= 0 && index < next.length) {
            const { previewUrl, ...entry } = next[index];
            next[index] = { ...entry, file };
          } else next.push({ file, state: audioState });
          onDraftFilesChange?.(next);
          setReplaceAudioId("");
        } else if (file) {
          void onManage?.(file, selectedId ? "replace" : "add", selectedId, audioState);
          setReplaceAudioId("");
        }
        event.target.value = "";
      }} />
    </label>
    <p className="fx-help">الصيغ المدعومة MP3 وWAV وOGG وM4A، بحد أقصى 8 MB لكل ملف.</p>
  </section>;
}
