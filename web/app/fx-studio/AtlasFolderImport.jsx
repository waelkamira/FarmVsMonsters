"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { groupAtlasFolderFiles, expandAtlasZip, validateAtlasFiles, atlasValidationFailure, uploadAtlasFiles, isAtlasReimportConflict, isAtlasExistingAssetConfirmationRequired } from "./atlasImportClient.mjs";
import { getAtlasAudioValidationErrors } from "../../game/studio/atlasAudioCues.mjs";
import AtlasAnimationPreview from "./AtlasImportAnimationPreview.jsx";
import AtlasReimportConflictDialog from "./AtlasReimportConflictDialog.jsx";

// Browser APIs can reject with Event/MessageEvent objects rather than Error instances.
// Never pass those objects directly into React text children.
function hasValidCandidateIdentity(candidate, candidates) {
  const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
  const id = typeof candidate.id === "string" ? candidate.id : "";
  return Boolean(name && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) &&
    candidates.filter((item) => item.id === id).length === 1);
}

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

function FolderCandidate({ candidate, existing, disabled, reviewAction, defaultPreviewOpen = false, onTypeChange, onIdentityChange, onAudioChange, onAnimationsChange, onGameScaleChange, onReviewChange, onResolveConflict, onCancelConflict }) {
  const [previewOpen, setPreviewOpen] = useState(defaultPreviewOpen);
  return <article className="fx-atlas-folder-item">
    {candidate.imagePreviewUrl
      ? <Image src={candidate.imagePreviewUrl} alt="" width={84} height={84} unoptimized />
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
      {existing && <p className="fx-help fx-warning">المعرّف موجود؛ ستلزم موافقة مستقلة لحفظ إصدار جديد.</p>}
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
      {candidate.warnings?.length > 0 && <div className="fx-atlas-audio-errors" role="status">
        {candidate.warnings.map((warning, index) => <p key={index} className="fx-help fx-warning">{displayText(warning, "تم تجاهل ملف صوت غير مدعوم.")}</p>)}
      </div>}
      {candidate.audioErrors?.length > 0 && <div className="fx-atlas-audio-errors" role="alert">
        {candidate.audioErrors.map((error, index) => <p key={index} className="fx-help fx-warning">{displayText(error, "خطأ غير معروف في ملف الصوت.")}</p>)}
      </div>}
      {candidate.validation.valid && candidate.imagePreviewUrl && candidate.validation.parsed && <details open={previewOpen} onToggle={(event) => setPreviewOpen(event.currentTarget.open)}>
        <summary>معاينة الإطارات والأنيميشن</summary>
        {previewOpen && <AtlasAnimationPreview previewMode="import" identityFields={<div className="fx-atlas-identity-fields" aria-label="بيانات الشخصية"><label>نوع الشخصية<select aria-label="نوع الشخصية" value={candidate.type} disabled={disabled} onChange={(event) => onIdentityChange(candidate.key, "type", event.target.value)}><option value="plant">نبات</option><option value="monster">وحش</option></select></label><label>اسم الشخصية<input aria-label="اسم الشخصية" type="text" value={candidate.name || ""} maxLength={80} required disabled={disabled} onChange={(event) => onIdentityChange(candidate.key, "name", event.target.value)} /></label><label>المعرّف البرمجي<input aria-label="المعرّف البرمجي" type="text" value={candidate.id || ""} maxLength={64} required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" disabled={disabled} onChange={(event) => onIdentityChange(candidate.key, "id", event.target.value.toLowerCase())} /></label></div>} reviewAction={reviewAction(() => setPreviewOpen(false))} audioFiles={candidate.audioFiles || []} sourceWarnings={candidate.validation.parsed.warnings || []} asset={{
          id: candidate.id,
          type: candidate.type,
          name: candidate.name,
          path: candidate.imagePreviewUrl,
          previewUrl: candidate.imagePreviewUrl,
          atlasFormat: candidate.validation.parsed.format,
          atlasFrames: candidate.validation.parsed.frames,
          atlasFrameConfig: candidate.validation.parsed.frameConfig,
          atlasAnimations: candidate.editedAnimations ?? candidate.validation.parsed.animations
        }} gameScalePercent={candidate.gameScalePercent ?? 100} onClose={() => setPreviewOpen(false)} onGameScaleChange={(value) => onGameScaleChange(candidate.key, value)} onAnimationsChange={(animations) => onAnimationsChange(candidate.key, animations)} />}
      </details>}
      {!previewOpen && candidate.validation.valid && candidate.audioErrors?.length === 0 && <label className="fx-atlas-review-check">
        <input type="checkbox" data-atlas-review-pending={candidate.reviewed !== true && !candidate.result?.ok ? "true" : undefined} checked={candidate.reviewed === true} disabled={disabled}
          onChange={(event) => onReviewChange(candidate.key, event.target.checked)} />
        <span>اختبرت معاينة هذه الشخصية وحركاتها وأصواتها قبل الاستيراد</span>
      </label>}
    </div>
  </article>;
}

export default function AtlasFolderImport({ assets, busy, defaultType, onImported }) {
  const [candidates, setCandidates] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [sessionToken, setSessionToken] = useState("");
  const [sessionLoginBusy, setSessionLoginBusy] = useState(false);
  const [pendingImportIndex, setPendingImportIndex] = useState(null);
  const [focusPendingReview, setFocusPendingReview] = useState(false);
  const imagePreviewUrls = useRef(new Set());
  const importedIds = useRef(new Set());
  const existingIds = useMemo(() => new Set((assets || []).map((asset) => asset.id)), [assets]);
  const readyCount = candidates.filter((candidate) => candidate.validation.valid && !candidate.audioErrors?.length && !candidate.result?.ok && hasValidCandidateIdentity(candidate, candidates)).length;
  const unreviewedCount = candidates.filter((candidate) => candidate.validation.valid && !candidate.audioErrors?.length && !candidate.result?.ok && hasValidCandidateIdentity(candidate, candidates) && candidate.reviewed !== true).length;
  const disabled = busy || scanning || importing || sessionLoginBusy;

  useEffect(() => () => {
    for (const url of imagePreviewUrls.current) URL.revokeObjectURL(url);
    imagePreviewUrls.current.clear();
  }, []);

  useEffect(() => {
    if (!focusPendingReview) return;
    const checkbox = document.querySelector('input[data-atlas-review-pending="true"]');
    if (checkbox) {
      checkbox.scrollIntoView({ behavior: "smooth", block: "center" });
      checkbox.focus({ preventScroll: true });
    }
    setFocusPendingReview(false);
  }, [focusPendingReview]);

  async function inspectFiles(files) {
    for (const url of imagePreviewUrls.current) URL.revokeObjectURL(url);
    imagePreviewUrls.current.clear();
    if (!files?.length) { setCandidates([]); return; }
    setScanning(true);
    setMessage("");
    try {
      const grouped = groupAtlasFolderFiles(files);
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
      const inspected = [];
      for (const candidate of grouped) {
        const existingAsset = (assets || []).find((asset) => asset.id === candidate.id);
        candidate.type = existingAsset?.type || defaultType;
        if (idCounts.get(candidate.id) > 1) candidate.errors.push("المعرّف الناتج مكرر داخل المجلد.");
        if (candidate.errors.length) candidate.validation = { valid: false, message: candidate.errors.join(" ") };
        else {
          try { candidate.validation = await validateAtlasFiles(candidate.image, candidate.metadata, candidate.animations); }
          catch (error) { candidate.validation = atlasValidationFailure(error); }
        }
        candidate.audioErrors = candidate.validation.valid
          ? getAtlasAudioValidationErrors(candidate.type, candidate.audioFiles, candidate.validation.parsed?.animations || {})
          : [];
        const savedScale = Number(existingAsset?.combat?.sizePercent);
        candidate.gameScalePercent = Number.isFinite(savedScale) && savedScale >= 100 && savedScale <= 1000 ? Math.round(savedScale) : null;
        candidate.gameScaleEdited = false;
        if (existingAsset) candidate.existing = true;
        inspected.push(candidate);
      }
      setCandidates(inspected);
    } catch (error) {
      setCandidates([]);
      setMessage(displayText(error, "تعذر قراءة الحزمة."));
    } finally { setScanning(false); }
  }

  async function scanFolder(event) {
    const files = event.target.files;
    event.target.value = "";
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
        if (!candidate.validation.valid || candidate.audioErrors?.length || candidate.result?.ok || candidate.reviewed !== true) continue;
        const resolution = index === startIndex ? firstResolution : null;
        const replaceExisting = candidate.existing === true || existingIds.has(candidate.id);
        if (replaceExisting && !resolution && !window.confirm(
          "المعرّف " + candidate.id + " موجود. سيُحفظ إصدار Atlas جديد مع الإبقاء على إعدادات Studio وتاريخ الإصدارات. هل تريد المتابعة؟"
        )) {
          setCandidates((current) => current.map((item) => item.key === candidate.key
            ? { ...item, pendingConflict: null, result: { ok: false, message: "تم تجاوز الاستيراد؛ لم تتم الموافقة على إعادة الإصدار." } }
            : item));
          continue;
        }
        try {
          const result = await uploadAtlasFiles({
            ...candidate,
            parsedAnimations: candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {},
            animationDraftEdited: candidate.editedAnimations != null
          }, replaceExisting, resolution);
          importedIds.current.add(result.asset?.id || candidate.id);
          setCandidates((current) => current.map((item) => item.key === candidate.key
            ? { ...item, pendingConflict: null, result: { ok: true, message: "تم الاستيراد كمسودة." } }
            : item));
        } catch (error) {
          if (isAtlasExistingAssetConfirmationRequired(error)) {
            const registeredType = error.asset.type;
            if (registeredType && registeredType !== candidate.type) {
              setCandidates((current) => current.map((item) => item.key === candidate.key
                ? { ...item, type: registeredType, existing: true, reviewed: false, pendingConflict: null,
                    result: { ok: false, message: "تم العثور على الشخصية في المكتبة بنوع مختلف. راجع المعاينة والنوع ثم أكد المراجعة مجدداً." } }
                : item));
              waitingForDecision = true;
              setMessage("اختلفت بيانات النوع في مكتبة Studio عن القائمة المحمّلة. تم تحديث النوع؛ أعد مراجعة الشخصية قبل استيرادها.");
              break;
            }
            if (!window.confirm(
              "الشخصية " + candidate.id + " موجودة في مكتبة Studio. سيُحفظ إصدار جديد مع الاحتفاظ بتعديلات Studio وسجل الإصدارات. هل تريد المتابعة؟"
            )) {
              setCandidates((current) => current.map((item) => item.key === candidate.key
                ? { ...item, result: { ok: false, message: "تم تجاوز الاستيراد؛ لم تتم الموافقة على إعادة الإصدار." } }
                : item));
              continue;
            }
            try {
              const result = await uploadAtlasFiles({
                ...candidate,
                parsedAnimations: candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {},
                animationDraftEdited: candidate.editedAnimations != null
              }, true, resolution);
              importedIds.current.add(result.asset?.id || candidate.id);
              setCandidates((current) => current.map((item) => item.key === candidate.key
                ? { ...item, existing: true, pendingConflict: null, result: { ok: true, message: "تم الاستيراد كمسودة وإصدار جديد." } }
                : item));
              continue;
            } catch (retryError) {
              error = retryError;
            }
          }
          if (error?.status === 401 || error?.code === "STUDIO_SESSION_EXPIRED") {
            waitingForDecision = true;
            setPendingImportIndex(index);
            setSessionExpired(true);
            setMessage("انتهت جلسة Studio أو لم تعد صالحة. سجّل الدخول مجدداً؛ ستبقى الملفات والمراجعات ونتائج الشخصيات السابقة محفوظة، ثم سيُستكمل الاستيراد من هذه الشخصية.");
            break;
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

  async function reconnectAndResume(event) {
    event.preventDefault();
    if (!sessionToken.trim() || sessionLoginBusy) return;
    setSessionLoginBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/studio/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: sessionToken })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر تسجيل الدخول إلى Studio.");
      const resumeIndex = Number.isInteger(pendingImportIndex) ? pendingImportIndex : 0;
      setSessionToken("");
      setSessionExpired(false);
      setPendingImportIndex(null);
      setMessage("تم تجديد جلسة Studio؛ جارٍ استكمال الاستيراد من الشخصية المتوقفة…");
      await importValidCandidates(resumeIndex);
    } catch (error) {
      setMessage(displayText(error, "تعذر تجديد جلسة Studio. لم تُفقد ملفات الاستيراد."));
    } finally {
      setSessionLoginBusy(false);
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

  function changeIdentity(key, field, value) {
    setCandidates((current) => current.map((candidate) => {
      if (candidate.key !== key) return candidate;
      const next = { ...candidate, [field]: value, reviewed: false, pendingConflict: null, result: null };
      if (field === "type") {
        next.audioErrors = getAtlasAudioValidationErrors(value, candidate.audioFiles, candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {});
      }
      if (field === "id") next.existing = (assets || []).some((asset) => asset.id === value);
      return next;
    }));
  }

  function changeAnimations(key, animations) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      editedAnimations: animations,
      reviewed: false,
      audioErrors: getAtlasAudioValidationErrors(candidate.type, candidate.audioFiles, animations)
    } : candidate));
  }

  function changeGameScale(key, value) {
    const gameScalePercent = Math.max(100, Math.min(1000, Math.round(Number(value) || 100)));
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      gameScalePercent,
      gameScaleEdited: true,
      reviewed: false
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

  return <section className="fx-atlas-folder-import fx-atlas-dashboard-card fx-atlas-dashboard-folder" aria-labelledby="fx-atlas-folder-title">
    <div className="fx-panel-heading"><div><small>استيراد متعدد</small><h3 id="fx-atlas-folder-title">استيراد مجلد</h3></div></div>
    <p className="fx-help">اختر مجلداً كاملاً أو ZIP. تُطابق ملفات Atlas حسب الاسم والمسار. توضع الأصوات داخل audio/{"{event}"}/ أو مباشرة داخل audio مع لاحقة اسم الحدث؛ أحداث الوحوش تشمل حالات Runtime مثل spawn وprojectile-impact وstatus-burn، أما النباتات فتدعم walk وattack وhurt وdeath.</p>
    <label className="fx-file-drop" htmlFor="fx-atlas-folder">
      <strong>＋ اختر مجلد الشخصيات</strong><span>سيظهر فحص مستقل لكل زوج قبل الاستيراد.</span>
      <input id="fx-atlas-folder" type="file" accept=".png,.webp,.json,.jpg,.jpeg,.gif,.ogg,audio/ogg" multiple webkitdirectory="" directory="" onChange={scanFolder} />
    </label>
    <label className="fx-file-drop" htmlFor="fx-atlas-zip">
      <strong>＋ اختر حزمة ZIP</strong><span>حتى 500 ملف، و64 MB إجمالي بعد فك الضغط، و8 MB لكل ملف.</span>
      <input id="fx-atlas-zip" type="file" accept=".zip,application/zip" onChange={scanZip} />
    </label>
    {scanning && <p className="fx-help" role="status">جارٍ فحص الملفات وفك الحزمة…</p>}
    {candidates.length > 0 && <>
      <p className="fx-help">تظهر معاينة مستقلة لكل شخصية صالحة، بما فيها تشغيل الحركات وفحص الإطارات وتجربة ملفات الصوت. راجع واختبر كل شخصية ثم أكد ذلك قبل الاستيراد.</p>
      <div className="fx-atlas-folder-list" aria-label="معاينة واختبار جميع شخصيات الحزمة">
        {candidates.map((candidate) => <FolderCandidate
          key={candidate.key}
          candidate={candidate}
          defaultPreviewOpen={Boolean(candidate.validation.valid && candidate.imagePreviewUrl && candidate.validation.parsed)}
          existing={candidate.existing}
          disabled={disabled}
          onTypeChange={changeType}
          onIdentityChange={changeIdentity}
          onAudioChange={changeAudioFiles}
          onAnimationsChange={changeAnimations}
          onGameScaleChange={changeGameScale}
          reviewAction={(closePreview) => <>
            {candidate.validation.valid && candidate.audioErrors?.length === 0 && <label className="fx-atlas-review-check">
              <input type="checkbox" data-atlas-review-pending={candidate.reviewed !== true && !candidate.result?.ok ? "true" : undefined} checked={candidate.reviewed === true} disabled={disabled}
                onChange={(event) => setCandidates((current) => current.map((item) => item.key === candidate.key ? { ...item, reviewed: event.target.checked } : item))} />
              <span>اختبرت معاينة هذه الشخصية وحركاتها وأصواتها قبل الاستيراد</span>
            </label>}
            <button type="button" className="fx-atlas-import-save" disabled={disabled || readyCount === 0 || candidates.some((item) => item.pendingConflict) || sessionExpired} onClick={() => {
              if (unreviewedCount > 0) {
                closePreview();
                setFocusPendingReview(true);
                return;
              }
              void importValidCandidates();
            }}>{importing ? "جارٍ استيراد الشخصيات…" : unreviewedCount > 0 ? "انتقل لمراجعة الشخصية المتبقية (" + unreviewedCount + ")" : "استيراد الشخصيات التي تمت مراجعتها (" + readyCount + ")"}</button>
          </>}
          onReviewChange={(key, reviewed) => setCandidates((current) => current.map((item) => item.key === key ? { ...item, reviewed } : item))}
          onResolveConflict={resolveCandidateConflict}
          onCancelConflict={cancelCandidateConflict}
        />)}
      </div>
      <div className="fx-atlas-folder-actions" aria-label="إتمام استيراد الشخصيات">
        {!candidates.some((candidate) => candidate.validation.valid && candidate.imagePreviewUrl && candidate.validation.parsed) && <button type="button" disabled={disabled || readyCount === 0 || candidates.some((candidate) => candidate.pendingConflict) || sessionExpired} onClick={() => {
          if (unreviewedCount > 0) {
            const checkbox = document.querySelector('input[data-atlas-review-pending="true"]');
            checkbox?.scrollIntoView({ behavior: "smooth", block: "center" });
            checkbox?.focus({ preventScroll: true });
            return;
          }
          void importValidCandidates();
        }}>
          {importing ? "جارٍ استيراد الشخصيات…" : unreviewedCount > 0 ? "انتقل لمراجعة الشخصية المتبقية (" + unreviewedCount + ")" : "استيراد الشخصيات التي تمت مراجعتها (" + readyCount + ")"}</button>}
      {sessionExpired && <form className="fx-atlas-session-reconnect" onSubmit={reconnectAndResume} role="group" aria-label="تجديد جلسة Studio ومتابعة الاستيراد">
        <strong>انتهت جلسة Studio</strong>
        <p className="fx-help">أدخل رمز Studio نفسه. لن نعيد فحص الملفات ولن نفقد تعديلات الحركات أو الأصوات؛ سيُستكمل الاستيراد من الشخصية التي توقفت عندها العملية.</p>
        <label>رمز الدخول إلى Studio
          <input type="password" autoComplete="current-password" value={sessionToken} onChange={(event) => setSessionToken(event.target.value)} disabled={sessionLoginBusy} required />
        </label>
        <button type="submit" disabled={sessionLoginBusy || !sessionToken.trim()}>{sessionLoginBusy ? "جارٍ تسجيل الدخول والمتابعة…" : "تسجيل الدخول ومتابعة الاستيراد"}</button>
      </form>}
      </div>
    </>}
    {message && <p className="fx-help" role="status">{displayText(message, "حدث خطأ أثناء الاستيراد.")}</p>}
  </section>;
}
