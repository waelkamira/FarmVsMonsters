"use client";

import { useRef, useState } from "react";

function messageOf(error, fallback) {
  return typeof error?.message === "string" && error.message ? error.message : fallback;
}

export default function AtlasPackageImport({ busy = false, onImported }) {
  const inputRef = useRef(null);
  const [type, setType] = useState("plant");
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
      <div><small>استيراد بديل · ZIP</small><h3 id="fx-atlas-package-import-title">حزمة شخصية كاملة</h3></div>
      <span>ملفات التعريف وRig والقذيفة المرفقة</span>
    </div>
    <p className="fx-help">استخدم هذا المسار للحزم الجاهزة. يحتفظ مستورد النبات والوحش ببيانات الحزمة الأصلية وإعداداتها، دون الحاجة إلى صفحة أخرى.</p>
    <form className="fx-upload-form" onSubmit={importPackage}>
      <label>نوع الشخصية
        <select value={type} onChange={(event) => setType(event.target.value)} disabled={working || busy}>
          <option value="plant">نبات</option>
          <option value="monster">وحش</option>
        </select>
      </label>
      <label className="fx-file-drop">
        <strong>＋ اختر حزمة ZIP</strong>
        <span>{file ? file.name : "حزمة النبات أو الوحش · حتى 20 MB"}</span>
        <input ref={inputRef} type="file" accept=".zip,application/zip,application/x-zip-compressed" onChange={(event) => { setFile(event.target.files?.[0] || null); setMessage(""); setAsset(null); }} />
      </label>
      <label className="fx-atlas-review-check">
        <input type="checkbox" checked={replaceExisting} onChange={(event) => setReplaceExisting(event.target.checked)} disabled={working || busy} />
        استبدال الشخصية الموجودة بالمعرّف نفسه مع حفظ الإصدار السابق
      </label>
      <button type="submit" disabled={working || busy || !file}>
        {working ? "جارٍ الفحص والاستيراد…" : "فحص الحزمة واستيرادها"}
      </button>
    </form>
    {message && <p className="fx-help" role="status" aria-live="polite">{message}</p>}
    {asset && <div className="fx-atlas-package-result">
      <strong>{asset.name || asset.externalId || asset.id}</strong>
      <span>{asset.type === "monster" ? "وحش" : "نبات"} · {asset.id} · مسودة</span>
      {asset.type === "monster" && asset.status === "draft" && <button type="button" disabled={working || busy} onClick={prepareMonsterForTest}>تجهيز الوحش للاختبار المحلي</button>}
    </div>}
  </section>;
}
