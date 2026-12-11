"use client";

import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";
import { useEffect, useRef, useState } from "react";
import { groupAtlasFolderFiles, snapshotAtlasFolderFiles, expandAtlasZip, validateAtlasFiles, atlasValidationFailure, uploadAtlasFiles, isAtlasReimportConflict, isAtlasExistingAssetConfirmationRequired, isAtlasDeletionRestoreConfirmationRequired } from "./atlasImportClient.mjs";
import { getAtlasAudioValidationErrors } from "../../game/studio/atlasAudioCues.mjs";
import AtlasAudioCueEditor from "./AtlasAudioCueEditor.jsx";
import AtlasAnimationPreview from "./AtlasAnimationPreview.jsx";
import AtlasReimportConflictDialog from "./AtlasReimportConflictDialog.jsx";

// Browser APIs can reject with Event/MessageEvent objects rather than Error instances.
// Never pass those objects directly into React text children.
function displayText(value, fallback = "") {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value instanceof Error && typeof value.message === "string") return value.message;
  if (value && typeof value === "object") {
    if (typeof value.message === "string" && value.message) return value.message;
    if (typeof value.data === "string" && value.data) return value.data;
    if (typeof value.data?.message === "string" && value.data.message) return value.data.message;
  }
  return fallback;
}

function FolderCandidate({ candidate, existing, disabled, defaultPreviewOpen = false, onTypeChange, onAudioChange, onAnimationsChange, onReviewChange, onResolveConflict, onCancelConflict }) {
  const [previewOpen, setPreviewOpen] = useState(defaultPreviewOpen);
  return <article className="fx-atlas-folder-item">
    {candidate.imagePreviewUrl
      ? <StudioAssetThumbnail asset={{ name: candidate.name, id: candidate.id, atlasFrames: candidate.validation?.parsed?.frames }} src={candidate.imagePreviewUrl} alt={candidate.name || candidate.id} className="fx-atlas-folder-thumb" />
      : <div className="fx-atlas-folder-placeholder">?</div>}
    <div className="fx-atlas-folder-details">
      <strong>{candidate.name || candidate.id}</strong>
      <code>{candidate.id}</code>
      <span>{candidate.image?.name || "الصورة مفقودة"} · {candidate.metadata?.name || "ملف JSON مفقود"}</span>
      <p className={candidate.validation.valid ? "fx-help" : "fx-help fx-warning"} role={candidate.validation.valid ? "status" : "alert"}>
        {displayText(candidate.validation.category) && <strong>{displayText(candidate.validation.category)}: </strong>}{displayText(candidate.validation.message, "تعذر التحقق من هذه الشخصية.")}
      </p>
      {!candidate.validation.valid && candidate.validation.frameCount != null && <div>
        <p>{candidate.validation.format && <>الصيغة: {candidate.validation.format} · </>}
          معلن {candidate.validation.declaredDimensions?.width}×{candidate.validation.declaredDimensions?.height}
          {" "}· الصورة {candidate.validation.actualDimensions?.width}×{candidate.validation.actualDimensions?.height}
          {" "}· {candidate.validation.frameCount} إطاراً · {candidate.validation.stateCount} حالة · {candidate.validation.fps} FPS
        </p>
        <ul>{(candidate.validation.states || []).map((state) =>
          <li key={state.name}>{state.name}: {state.sequenceLength} موضعاً</li>
        )}</ul>
      </div>}
      {existing && <p className="fx-help fx-warning">المعرّف موجود في المكتبة. تم تثبيت نوع الشخصية على النوع المسجل ({candidate.type === "monster" ? "وحش" : "نبات"}) لمنع تعارض 409؛ ستلزم موافقة مستقلة لحفظ إصدار جديد.</p>}
      {candidate.result && <p className={candidate.result.ok ? "fx-help" : "fx-help fx-warning"} role="status">{displayText(candidate.result.message, "اكتملت العملية دون رسالة نصية.")}</p>}
      <AtlasReimportConflictDialog
        conflict={candidate.pendingConflict}
        disabled={disabled}
        onResolve={(resolution) => onResolveConflict(candidate.key, resolution)}
        onCancel={() => onCancelConflict(candidate.key)}
      />
      {candidate.validation.valid && <label>نوع الشخصية
        <select value={candidate.type} onChange={(event) => onTypeChange(candidate.key, event.target.value)} disabled={disabled || existing}>
          <option value="plant">نبات</option><option value="monster">وحش</option>
        </select>
      </label>}
      {candidate.audioErrors?.length > 0 && <div className="fx-atlas-audio-errors" role="alert">
        {candidate.audioErrors.map((error, index) => <p key={index} className="fx-help fx-warning">{displayText(error, "خطأ غير معروف في ملف الصوت.")}</p>)}
      </div>}
      {candidate.audioFiles?.length > 0 && candidate.validation.valid && <AtlasAudioCueEditor
        files={candidate.audioFiles}
        type={candidate.type}
        animations={candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {}}
        disabled={disabled}
        onChange={(files) => onAudioChange(candidate.key, files)}
        onRemove={(index) => onAudioChange(candidate.key, candidate.audioFiles.filter((_, fileIndex) => fileIndex !== index))}
      />}
      {candidate.validation.valid && candidate.imagePreviewUrl && candidate.validation.parsed && <details open={previewOpen} onToggle={(event) => setPreviewOpen(event.currentTarget.open)}>
        <summary>معاينة الإطارات والأنيميشن</summary>
        {previewOpen && <AtlasAnimationPreview previewMode="import" audioFiles={candidate.audioFiles || []}
          onAudioFilesChange={(files) => onAudioChange(candidate.key, files)}
          sourceWarnings={candidate.validation.parsed.warnings || []} asset={{
          id: candidate.id,
          type: candidate.type,
          name: candidate.name,
          path: candidate.imagePreviewUrl,
          previewUrl: candidate.imagePreviewUrl,
          atlasFormat: candidate.validation.parsed.format,
          atlasFrames: candidate.validation.parsed.frames,
          atlasFrameConfig: candidate.validation.parsed.frameConfig,
          atlasAnimations: candidate.editedAnimations ?? candidate.validation.parsed.animations
        }} onAnimationsChange={(animations) => onAnimationsChange(candidate.key, animations)} />}
      </details>}
      {candidate.validation.valid && candidate.audioErrors?.length === 0 && <label className="fx-atlas-review-check">
        <input type="checkbox" checked={candidate.reviewed === true} disabled={disabled}
          onChange={(event) => onReviewChange(candidate.key, event.target.checked)} />
        اختبرت معاينة هذه الشخصية وحركاتها وأصواتها قبل الاستيراد
      </label>}
    </div>
  </article>;
}

export default function AtlasFolderImport({ assets, busy, defaultType, onImported }) {
  const [candidates, setCandidates] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [scanProgress, setScanProgress] = useState(null);
  const [visibleCount, setVisibleCount] = useState(12);
  const imagePreviewUrls = useRef(new Set());
  const importedIds = useRef(new Set());
  const readyCount = candidates.filter((candidate) => candidate.validation.valid && !candidate.audioErrors?.length && !candidate.result?.ok).length;
  const unreviewedCount = candidates.filter((candidate) => candidate.validation.valid && !candidate.audioErrors?.length && !candidate.result?.ok && candidate.reviewed !== true).length;
  const disabled = busy || scanning || importing;

  useEffect(() => () => {
    for (const url of imagePreviewUrls.current) URL.revokeObjectURL(url);
    imagePreviewUrls.current.clear();
  }, []);

  async function inspectFiles(files) {
    for (const url of imagePreviewUrls.current) URL.revokeObjectURL(url);
    imagePreviewUrls.current.clear();
    setVisibleCount(12);
    if (!files?.length) {
      setCandidates([]);
      setScanProgress(null);
      return;
    }
    setScanning(true);
    setMessage("");
    setCandidates([]);
    setScanProgress({ completed: 0, total: 0 });
    try {
      const grouped = groupAtlasFolderFiles(files);
      if (!grouped.length) {
        setScanProgress(null);
        setMessage("لم يتم العثور على ملفات Atlas قابلة للفحص داخل المجلد المحدد.");
        return;
      }
      for (const candidate of grouped) {
        if (candidate.image) {
          candidate.imagePreviewUrl = URL.createObjectURL(candidate.image);
          imagePreviewUrls.current.add(candidate.imagePreviewUrl);
        }
        for (const entry of candidate.audioFiles || []) {
          entry.previewUrl = URL.createObjectURL(entry.file);
          imagePreviewUrls.current.add(entry.previewUrl);
        }
      }
      const idCounts = new Map();
      for (const candidate of grouped) idCounts.set(candidate.id, (idCounts.get(candidate.id) || 0) + 1);
      const inspected = grouped.map((candidate) => {
        const existingAsset = (assets || []).find((asset) => asset.id === candidate.id);
        candidate.type = existingAsset?.type || defaultType;
        if (idCounts.get(candidate.id) > 1) candidate.errors.push("المعرّف الناتج مكرر داخل المجلد.");
        if (candidate.errors.length) candidate.validation = { valid: false, message: candidate.errors.join(" ") };
        else candidate.validation = { valid: false, message: "بانتظار التحقق من ملفات هذه الشخصية…" };
        candidate.audioErrors = [];
        if (existingAsset) candidate.existing = true;
        return candidate;
      });
      setCandidates(inspected.slice());
      setScanProgress({ completed: 0, total: inspected.length });

      // Validate sequentially in small UI batches: the browser stays responsive,
      // and the user can see each result instead of a blank page until the last file.
      for (let index = 0; index < inspected.length; index += 1) {
        const candidate = inspected[index];
        if (!candidate.errors.length) {
          try { candidate.validation = await validateAtlasFiles(candidate.image, candidate.metadata, candidate.animations); }
          catch (error) { candidate.validation = atlasValidationFailure(error); }
        }
        candidate.audioErrors = candidate.validation.valid
          ? getAtlasAudioValidationErrors(candidate.type, candidate.audioFiles, candidate.validation.parsed?.animations || {})
          : [];
        const completed = index + 1;
        setScanProgress({ completed, total: inspected.length });
        if (completed % 4 === 0 || completed === inspected.length) setCandidates(inspected.slice());
      }
    } catch (error) {
      setCandidates([]);
      setScanProgress(null);
      setMessage(displayText(error, "تعذر قراءة الحزمة."));
    } finally { setScanning(false); }
  }

  async function scanFolder(event) {
    // FileList can be cleared when the input value is reset. Snapshot it first.
    const files = snapshotAtlasFolderFiles(event.currentTarget.files);
    event.currentTarget.value = "";
    if (!files.length) return;
    await inspectFiles(files);
  }

  async function scanZip(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setScanning(true);
    setMessage("");
    try {
      const files = await expandAtlasZip(file);
      await inspectFiles(files);
    } catch (error) {
      setCandidates([]);
      setMessage(displayText(error, "تعذر فك ملف ZIP."));
    } finally { setScanning(false); }
  }

  async function importValidCandidates(startIndex = 0, firstResolution = null) {
    setImporting(true);
    setMessage("");
    try {
      let waitingForDecision = false;
      for (let index = startIndex; index < candidates.length; index += 1) {
        const candidate = candidates[index];
        if (!candidate.validation.valid || candidate.audioErrors?.length || candidate.result?.ok) continue;
        if (candidate.reviewed !== true) {
          setCandidates((current) => current.map((item) => item.key === candidate.key
            ? { ...item, pendingConflict: null, result: { ok: false, message: "تم تعديل هذه الشخصية بعد المراجعة. أعد اختبارها وراجعها قبل الاستيراد." } }
            : item));
          continue;
        }
        const resolution = index === startIndex ? firstResolution : null;
        const replaceExisting = candidate.existing === true;
        if (replaceExisting && !resolution && !window.confirm(
          "المعرّف " + candidate.id + " موجود. سيُحفظ إصدار Atlas جديد مع الإبقاء على إعدادات Studio وتاريخ الإصدارات. هل تريد المتابعة؟"
        )) {
          setCandidates((current) => current.map((item) => item.key === candidate.key
            ? { ...item, pendingConflict: null, result: { ok: false, message: "تم تجاوز الاستيراد؛ لم تتم الموافقة على إعادة الإصدار." } }
            : item));
          continue;
        }
        const uploadCandidate = {
          ...candidate,
          parsedAnimations: candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {},
          animationDraftEdited: candidate.editedAnimations != null
        };
        try {
          const result = await uploadAtlasFiles(uploadCandidate, replaceExisting, resolution);
          importedIds.current.add(result.asset?.id || candidate.id);
          setCandidates((current) => current.map((item) => item.key === candidate.key
            ? { ...item, pendingConflict: null, result: { ok: true, message: "تم الاستيراد كمسودة." } }
            : item));
        } catch (error) {
          if (isAtlasExistingAssetConfirmationRequired(error) && !replaceExisting) {
            if (!window.confirm("المعرّف " + error.asset.id + " موجود بالفعل في سجل Studio. هل تريد إنشاء إصدار Atlas جديد مع الحفاظ على تعديلات Studio؟")) {
              setCandidates((current) => current.map((item) => item.key === candidate.key
                ? { ...item, pendingConflict: null, result: { ok: false, message: "تم إلغاء إعادة الاستيراد؛ لم تتغير الشخصية الموجودة." } }
                : item));
              continue;
            }
            try {
              const result = await uploadAtlasFiles(uploadCandidate, true, resolution);
              importedIds.current.add(result.asset?.id || candidate.id);
              setCandidates((current) => current.map((item) => item.key === candidate.key
                ? { ...item, pendingConflict: null, result: { ok: true, message: "تم الاستيراد كمسودة جديدة مع الحفاظ على تعديلات Studio." } }
                : item));
              continue;
            } catch (retryError) {
              error = retryError;
            }
          }
          if (isAtlasDeletionRestoreConfirmationRequired(error)) {
            if (!window.confirm("الشخصية أو أحد أصواتها محذوف محلياً. هل تريد استعادة معرّفها من ملفات Atlas الحالية؟ سيُحفظ سجل الحذف في سجل الاستعادات، ولن يُسمح بهذا المسار إذا كان الحذف إنتاجياً معتمداً.")) {
              setCandidates((current) => current.map((item) => item.key === candidate.key
                ? { ...item, pendingConflict: null, result: { ok: false, message: "تم إلغاء الاستعادة؛ لم تتغير سجلات الحذف." } }
                : item));
              continue;
            }
            try {
              const result = await uploadAtlasFiles(uploadCandidate, replaceExisting, resolution, true);
              importedIds.current.add(result.asset?.id || candidate.id);
              setCandidates((current) => current.map((item) => item.key === candidate.key
                ? { ...item, pendingConflict: null, result: { ok: true, message: "تمت استعادة الشخصية كمسودة مع الاحتفاظ بسجل الحذف السابق." } }
                : item));
              continue;
            } catch (restoreError) {
              error = restoreError;
            }
          }
          if (isAtlasReimportConflict(error)) {
            waitingForDecision = true;
            setCandidates((current) => current.map((item) => item.key === candidate.key
              ? { ...item, pendingConflict: error, result: null }
              : item));
            setMessage("اختر طريقة حل التعارض لهذه الشخصية للمتابعة مع بقية المجلد.");
            break;
          }
          setCandidates((current) => current.map((item) => item.key === candidate.key
            ? { ...item, pendingConflict: null, result: { ok: false, message: error.message || "تعذر استيراد هذه الشخصية." } }
            : item));
        }
      }
      if (!waitingForDecision) {
        const completedIds = [...importedIds.current];
        if (completedIds.length) {
          try {
            await onImported(completedIds[completedIds.length - 1]);
          } catch (error) {
            setMessage("تم حفظ الاستيرادات، لكن تعذر تحديث مكتبة Studio: " + (error.message || "خطأ غير معروف."));
            return;
          }
        }
        setMessage(completedIds.length
          ? "تم استيراد " + completedIds.length + " شخصية؛ بقيت نتائج التحقق والأخطاء ظاهرة لكل ملف."
          : "لم يتم استيراد أي شخصية.");
        importedIds.current.clear();
      }
    } catch (error) {
      setMessage(displayText(error, "تعذر إكمال استيراد المجلد."));
    } finally {
      setImporting(false);
    }
  }

  function resolveCandidateConflict(key, resolution) {
    const index = candidates.findIndex((candidate) => candidate.key === key);
    if (index >= 0) void importValidCandidates(index, resolution);
  }

  function cancelCandidateConflict(key) {
    const index = candidates.findIndex((candidate) => candidate.key === key);
    if (index < 0) return;
    setCandidates((current) => current.map((candidate) => candidate.key === key
      ? { ...candidate, pendingConflict: null, result: { ok: false, message: "لم يتم الاستيراد؛ لم يُتخذ قرار بشأن التعارض." } }
      : candidate));
    void importValidCandidates(index + 1);
  }

  function changeType(key, type) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      type,
      reviewed: false,
      audioErrors: getAtlasAudioValidationErrors(type, candidate.audioFiles, candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {})
    } : candidate));
  }

  function changeAnimations(key, animations) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      editedAnimations: animations,
      reviewed: false,
      audioErrors: getAtlasAudioValidationErrors(candidate.type, candidate.audioFiles, animations)
    } : candidate));
  }

  function changeAudioFiles(key, audioFiles) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      audioFiles,
      reviewed: false,
      audioErrors: getAtlasAudioValidationErrors(candidate.type, audioFiles, candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {})
    } : candidate));
  }

  const visibleCandidates = candidates.slice(0, visibleCount);

  return <section className="fx-atlas-folder-import" aria-labelledby="fx-atlas-folder-title">
    <div className="fx-panel-heading"><div><small>استيراد متعدد</small><h3 id="fx-atlas-folder-title">Import Character Folder</h3></div></div>
    <p className="fx-help">اختر مجلداً كاملاً أو ZIP. تُطابق ملفات Atlas حسب الاسم والمسار. توضع الأصوات داخل audio/{"{event}"}/ أو مباشرة داخل audio مع لاحقة اسم الحدث؛ أحداث الوحوش تشمل حالات Runtime مثل spawn وprojectile-impact وstatus-burn، أما النباتات فتدعم walk وattack وhurt وdeath.</p>
    <label className="fx-file-drop" htmlFor="fx-atlas-folder">
      <strong>＋ اختر مجلد الشخصيات</strong><span>سيظهر فحص مستقل لكل زوج قبل الاستيراد.</span>
      <input id="fx-atlas-folder" type="file" accept=".png,.webp,.json,.jpg,.jpeg,.gif,.mp3,.wav,.ogg,.m4a,audio/*" multiple webkitdirectory="" directory="" disabled={disabled} onChange={scanFolder} />
    </label>
    <label className="fx-file-drop" htmlFor="fx-atlas-zip">
      <strong>＋ اختر حزمة ZIP</strong><span>حتى 500 ملف، و64 MB إجمالي بعد فك الضغط، و8 MB لكل ملف.</span>
      <input id="fx-atlas-zip" type="file" accept=".zip,application/zip" disabled={disabled} onChange={scanZip} />
    </label>
    {scanning && <div className="fx-atlas-scan-progress" role="status" aria-live="polite"><p className="fx-help">جارٍ فحص ملفات الشخصيات: {scanProgress?.completed || 0} من {scanProgress?.total || "—"}</p>{scanProgress?.total > 0 && <progress max={scanProgress.total} value={scanProgress.completed} />}</div>}
    {candidates.length > 0 && <>
      <p className="fx-help">تظهر معاينة مستقلة لكل شخصية صالحة، بما فيها تشغيل الحركات وفحص الإطارات وتجربة ملفات الصوت. راجع واختبر كل شخصية ثم أكد ذلك قبل الاستيراد.</p>
      <div className="fx-atlas-folder-list" aria-label="معاينة واختبار جميع شخصيات الحزمة">
        {visibleCandidates.map((candidate) => <FolderCandidate
          key={candidate.key}
          candidate={candidate}
          defaultPreviewOpen={false}
          existing={candidate.existing}
          disabled={disabled}
          onTypeChange={changeType}
          onAudioChange={changeAudioFiles}
          onAnimationsChange={changeAnimations}
          onReviewChange={(key, reviewed) => setCandidates((current) => current.map((item) => item.key === key ? { ...item, reviewed } : item))}
          onResolveConflict={resolveCandidateConflict}
          onCancelConflict={cancelCandidateConflict}
        />)}
      </div>
      {visibleCount < candidates.length && <button type="button" className="fx-atlas-folder-show-more" onClick={() => setVisibleCount((count) => Math.min(count + 12, candidates.length))}>عرض 12 شخصية أخرى ({candidates.length - visibleCount} متبقية)</button>}
      <p className="fx-help">المعروض {visibleCandidates.length} من أصل {candidates.length} شخصية؛ تُحتسب جميع الشخصيات في مراجعة الاستيراد.</p>
      <button type="button" disabled={disabled || scanning || readyCount === 0 || unreviewedCount > 0 || candidates.some((candidate) => candidate.pendingConflict)} onClick={() => importValidCandidates()}>
        {importing ? "جارٍ استيراد الشخصيات…" : unreviewedCount > 0 ? "اختبر وراجع جميع الشخصيات أولاً (" + unreviewedCount + " متبقية)" : "استيراد الشخصيات التي تمت مراجعتها (" + readyCount + ")"}
      </button>
    </>}
    {message && <p className="fx-help" role="status">{displayText(message, "حدث خطأ أثناء الاستيراد.")}</p>}
  </section>;
}
