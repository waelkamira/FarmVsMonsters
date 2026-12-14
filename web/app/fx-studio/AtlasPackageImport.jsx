"use client";

import { useRef, useState } from "react";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";

function messageOf(error, fallback) {
  return typeof error?.message === "string" && error.message ? error.message : fallback;
}

export default function AtlasPackageImport({ busy = false, onImported }) {
  const inputRef = useRef(null);
  const [type, setType] = useState("plant");
  const [packageMode, setPackageMode] = useState("character");
  const [universalPreview, setUniversalPreview] = useState(null);
  const [previewError, setPreviewError] = useState(null);
  const [conflicts, setConflicts] = useState([]);
  const [resolutions, setResolutions] = useState({});
  const [conflictFingerprint, setConflictFingerprint] = useState("");
  const [file, setFile] = useState(null);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [asset, setAsset] = useState(null);

  async function importPackage(event) {
    event.preventDefault();
    if (!file || working || busy) return;
    setWorking(true);
    setAsset(null);
    setMessage("جارٍ فحص الحزمة وحفظ الشخصية كمسودة…");
    try {
      const form = new FormData();
      form.append("packageZip", file);
      form.append("replace", String(replaceExisting));
      const endpoint = type === "monster"
        ? "/api/studio/cutout-import"
        : "/api/studio/plant-package-import";
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        body: form
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر استيراد الحزمة.");
      setAsset(data.asset || null);
      setMessage(data.message || "تم استيراد الشخصية كمسودة.");
      setFile(null);
      setReplaceExisting(false);
      if (inputRef.current) inputRef.current.value = "";
      if (data.asset?.id) await onImported?.(data.asset.id);
    } catch (error) {
      setMessage(messageOf(error, "تعذر استيراد الحزمة."));
    } finally {
      setWorking(false);
    }
  }


  function resetUniversalReview() {
    setUniversalPreview(null);
    setPreviewError(null);
    setConflicts([]);
    setResolutions({});
    setConflictFingerprint("");
  }

  async function previewUniversalPackage() {
    if (!file || working || busy) return;
    setWorking(true);
    setAsset(null);
    resetUniversalReview();
    setMessage("جارٍ التحقق من الحزمة وبناء معاينة مؤقتة دون حفظها…");
    try {
      const form = new FormData();
      form.append("packageZip", file);
      const response = await fetch("/api/studio/universal-package-preview", {
        method: "POST", credentials: "same-origin", body: form
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setPreviewError({
          code: data.code || "UNIVERSAL_PREVIEW_FAILED",
          message: data.error || "تعذرت معاينة الحزمة.",
          validation: data.validation || null,
          conflicts: Array.isArray(data.conflicts) ? data.conflicts : []
        });
        throw new Error(data.error || "تعذرت معاينة الحزمة.");
      }
      const previewAsset = data.temporaryRegistry?.assets?.[0];
      if (!previewAsset || !["plant", "monster"].includes(previewAsset.type)) {
        throw new Error("يقبل Atlas Import الحزم العامة الخاصة بالنباتات والوحوش فقط.");
      }
      setUniversalPreview(data);
      setPreviewError(null);
      setMessage(data.message || "اكتملت المعاينة. لم يتم حفظ أي ملف بعد.");
    } catch (error) {
      setMessage(messageOf(error, "تعذرت معاينة الحزمة."));
    } finally {
      setWorking(false);
    }
  }

  async function importUniversalPackage(applyResolutions = false) {
    if (!file || working || busy) return;
    if (applyResolutions && (!conflictFingerprint || !conflicts.length || conflicts.some((item) => !resolutions[item.field]))) return;
    setWorking(true);
    setMessage(applyResolutions ? "جارٍ إعادة التحقق وتطبيق اختيارات التعارض…" : "جارٍ استيراد الحزمة بعد التحقق…");
    try {
      const form = new FormData();
      form.append("packageZip", file);
      form.append("replace", String(replaceExisting));
      if (applyResolutions) {
        form.append("conflictResolutions", JSON.stringify(resolutions));
        form.append("expectedConflictFingerprint", conflictFingerprint);
      }
      const response = await fetch("/api/studio/universal-package-import", {
        method: "POST", credentials: "same-origin", body: form
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (data.code === "STUDIO_WRITE_CONFLICT") {
          setConflicts(Array.isArray(data.conflicts) ? data.conflicts : []);
          setConflictFingerprint(data.conflictFingerprint || "");
          setResolutions({});
          setMessage(data.error || "راجع تعارضات بيانات Studio قبل الاستيراد.");
          return;
        }
        if (data.code === "STUDIO_CONFLICT_STALE") resetUniversalReview();
        throw new Error(data.error || "تعذر استيراد الحزمة.");
      }
      setAsset(data.asset || null);
      setUniversalPreview(null);
      setConflicts([]);
      setResolutions({});
      setConflictFingerprint("");
      setFile(null);
      setReplaceExisting(false);
      if (inputRef.current) inputRef.current.value = "";
      setMessage(data.message || "تم استيراد الحزمة كمسودة.");
      if (data.asset?.id) await onImported?.(data.asset.id);
    } catch (error) {
      setMessage(messageOf(error, "تعذر استيراد الحزمة."));
    } finally {
      setWorking(false);
    }
  }

  const allConflictsResolved = conflicts.length > 0 && conflicts.every((item) =>
    resolutions[item.field] === "studio" || resolutions[item.field] === "producer"
  );

  async function prepareMonsterForTest() {
    if (!asset?.id || working) return;
    setWorking(true);
    setMessage("جارٍ تجهيز الوحش للاختبار المحلي…");
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: asset.id, operation: "prepare-test" })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error([data.error, ...(data.missing || [])].filter(Boolean).join(" — "));
      setAsset(data.asset || asset);
      setMessage("أصبح الوحش جاهزاً للاختبار المحلي. لم يتم نشره.");
      await onImported?.(asset.id);
    } catch (error) {
      setMessage(messageOf(error, "تعذر تجهيز الوحش للاختبار."));
    } finally {
      setWorking(false);
    }
  }

  return <section className="fx-panel fx-atlas-package-import" aria-labelledby="fx-atlas-package-import-title">
    <div className="fx-panel-heading">
      <div><small>صيغة حزم التعريف الجاهزة · ZIP</small><h3 id="fx-atlas-package-import-title">Plant/Monster Package أو Universal</h3></div>
      <span>ملفات التعريف وRig والقذيفة المرفقة</span>
    </div>
    <p className="fx-help">هذا المسار مخصص حصراً لحزم Plant Package وMonster Cutout Package أو Universal التي تحتوي manifest.json وملفات التعريف الخاصة بها. لا ترفع هنا ZIP الخاص بـ Atlas الذي يحتوي صورة PNG/WebP وملف JSON وأصوات audio/؛ استخدم مستورد Atlas أعلاه، فهو يفك ZIP ويفحص كل شخصية قبل الاستيراد.</p>
    <form className="fx-upload-form" onSubmit={importPackage}>
      <label>نوع الحزمة
        <select value={packageMode} onChange={(event) => { setPackageMode(event.target.value); setMessage(""); resetUniversalReview(); setAsset(null); }} disabled={working || busy}>
          <option value="character">حزمة شخصية (نبات أو وحش)</option>
          <option value="universal">حزمة عامة (Universal)</option>
        </select>
      </label>
      {packageMode === "character" && <label>نوع الشخصية
        <select value={type} onChange={(event) => setType(event.target.value)} disabled={working || busy}>
          <option value="plant">نبات</option>
          <option value="monster">وحش</option>
        </select>
      </label>}
      <label className="fx-file-drop">
        <strong>＋ اختر حزمة ZIP</strong>
        <span>{file ? file.name : "حزمة النبات أو الوحش · حتى 20 MB"}</span>
        <input ref={inputRef} type="file" accept=".zip,application/zip,application/x-zip-compressed" onChange={(event) => { setFile(event.target.files?.[0] || null); setMessage(""); setAsset(null); resetUniversalReview(); }} />
      </label>
      <label className="fx-atlas-review-check">
        <input type="checkbox" checked={replaceExisting} onChange={(event) => setReplaceExisting(event.target.checked)} disabled={working || busy} />
        استبدال الشخصية الموجودة بالمعرّف نفسه مع حفظ الإصدار السابق
      </label>
      {packageMode === "character"
        ? <button type="submit" disabled={working || busy || !file}>{working ? "جارٍ الفحص والاستيراد…" : "فحص الحزمة واستيرادها"}</button>
        : <>
            <button type="button" disabled={working || busy || !file} onClick={previewUniversalPackage}>1. فحص ومعاينة الحزمة</button>
            {universalPreview && <button type="button" disabled={working || busy} onClick={() => importUniversalPackage(false)}>2. استيراد كمسودة</button>}
            {conflicts.length > 0 && <button type="button" disabled={working || busy || !allConflictsResolved} onClick={() => importUniversalPackage(true)}>تطبيق الاختيارات والاستيراد</button>}
          </>}
    </form>
    {message && <p className="fx-help" role="status" aria-live="polite">{message}</p>}
    {previewError && <div className="fx-atlas-package-result" role="alert" aria-labelledby="fx-atlas-package-preview-error">
      <strong id="fx-atlas-package-preview-error">تعذرت معاينة الحزمة · {previewError.code}</strong>
      <span>{previewError.message}</span>
      {previewError.validation?.errors?.length > 0 && <ul>{previewError.validation.errors.map((item, index) => <li key={(item.code || "error") + "-" + index}>{item.code || "VALIDATION_ERROR"}{item.path ? " · " + item.path : ""} — {item.message || "تفاصيل إضافية غير متاحة."}</li>)}</ul>}
      {["missing_resources","unsupported_formats","unsupported_capabilities","incompatible_versions","security_violations","correctable_errors"].map((category) => {
        const entries = previewError.validation?.[category];
        return Array.isArray(entries) && entries.length > 0 ? <div key={category}><strong>{category.replaceAll("_", " ")}</strong><ul>{entries.map((entry, index) => <li key={category + "-" + index}>{typeof entry === "string" ? entry : JSON.stringify(entry)}</li>)}</ul></div> : null;
      })}
      {previewError.conflicts.length > 0 && <ul>{previewError.conflicts.map((item, index) => <li key={(item.field || "conflict") + "-" + index}>{item.field || "تعارض"} — {item.reason || "يتطلب المراجعة"}</li>)}</ul>}
    </div>}
    {universalPreview && <div className="fx-atlas-package-result" data-preview-storage="memory-only">
      <strong>{universalPreview.temporaryRegistry.assets[0].name || universalPreview.temporaryRegistry.assets[0].id}</strong>
      <span>{universalPreview.temporaryRegistry.assets[0].type === "monster" ? "وحش" : "نبات"} · معاينة مؤقتة · لم يتم الحفظ</span>
      <img className="fx-atlas-package-preview-image" src={universalPreview.preview.dataUrl} alt="معاينة الأصل من الحزمة" />
      <span>{universalPreview.resources?.length || 0} ملف مورد · {universalPreview.temporaryRegistry.assets[0].universalPackage?.manifest?.components?.length || 0} مكوّن</span>
      {universalPreview.resources?.length > 0 && <ul>{universalPreview.resources.map((resource) => <li key={resource.id}>{resource.id} · {resource.type} · {resource.size} بايت</li>)}</ul>}
      {universalPreview.temporaryRegistry.assets[0].universalPackage?.manifest?.components?.length > 0 && <ul>{universalPreview.temporaryRegistry.assets[0].universalPackage.manifest.components.map((item) => <li key={item.id}>{item.id} · {item.type}</li>)}</ul>}
      {universalPreview.capabilities?.attacks?.length > 0 && <span>الهجمات المدعومة: {universalPreview.capabilities.attacks.map((item) => item.kind).join("، ")}</span>}
      {universalPreview.unknownFiles?.length > 0 && <span>ملفات غير مستخدمة: {universalPreview.unknownFiles.join("، ")}</span>}
    </div>}
    {conflicts.length > 0 && <div className="fx-atlas-package-result" role="group" aria-label="تعارضات بيانات الحزمة">
      <strong>تعارضات مع بيانات الشخصية الحالية</strong>
      <span>اختر القيمة التي تريد الاحتفاظ بها لكل حقل قبل الاستيراد.</span>
      {conflicts.map((item) => <label key={item.field}>{item.field}
        <select value={resolutions[item.field] || ""} onChange={(event) => setResolutions((current) => ({ ...current, [item.field]: event.target.value }))} disabled={working || busy}>
          <option value="">اختر القيمة</option>
          <option value="studio">الاحتفاظ بإعداد Studio</option>
          <option value="producer">استخدام قيمة الحزمة</option>
        </select>
      </label>)}
    </div>}
    {asset && <div className="fx-atlas-package-result">
      <StudioAssetThumbnail asset={asset} src={asset.previewUrl || asset.path} alt={asset.name || asset.id} className="fx-atlas-package-result-thumb" thumbnailFit="contain" />
      <strong>{asset.name || asset.externalId || asset.id}</strong>
      <span>{asset.type === "monster" ? "وحش" : "نبات"} · {asset.id} · مسودة</span>
      {asset.type === "monster" && asset.status === "draft" && <button type="button" disabled={working || busy} onClick={prepareMonsterForTest}>تجهيز الوحش للاختبار المحلي</button>}
    </div>}
  </section>;
}
