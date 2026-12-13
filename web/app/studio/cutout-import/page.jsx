"use client";
import { useState } from "react";
import Link from "next/link";
import StudioAssetThumbnail from "../../components/StudioAssetThumbnail.jsx";

export default function CutoutPackageImportPage() {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [asset, setAsset] = useState(null);
  const [replaceExisting, setReplaceExisting] = useState(false);

  async function prepareTest() {
    if (!asset?.id) return;
    setBusy(true); setMessage("جارٍ تجهيز الوحش للاختبار المحلي…");
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: asset.id, operation: "prepare-test" })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error([data.error, ...(data.missing || [])].filter(Boolean).join(" — "));
      setAsset(data.asset || asset);
      setMessage("أصبح الوحش جاهزاً للاختبار المحلي. لم يتم نشره.");
    } catch (error) {
      setMessage(error.message || "تعذر تجهيز الوحش للاختبار.");
    } finally { setBusy(false); }
  }

  async function importPackage(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!file) { setMessage("اختر ملف ZIP أولاً."); return; }
    setBusy(true); setMessage("جارٍ فحص الحزمة واستيرادها إلى مكتبة الوحوش…"); setAsset(null);
    try {
      const form = new FormData();
      form.append("packageZip", file);
      form.append("replace", String(replaceExisting));
      const response = await fetch("/api/studio/cutout-import", { method: "POST", credentials: "same-origin", body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "فشل استيراد الحزمة.");
      setAsset(data.asset || null);
      setMessage(data.message || "تم الاستيراد.");
      setFile(null);
      setReplaceExisting(false);
      formElement.reset();
    } catch (error) {
      setMessage(error.message || "تعذر استيراد الحزمة.");
    } finally { setBusy(false); }
  }

  return <main className="cutout-import-shell" dir="rtl">
    <header><div><small>FARM VS MONSTERS · CUTOUT PACKAGE PIPELINE</small><h1>استيراد حزم الوحوش</h1><p>استيراد حزمة Claude إلى سجل الاستديو مع الحفاظ على rig والبيانات الأصلية.</p></div><nav><Link href="/studio/plant-package-import">استيراد حزم النباتات ↗</Link><Link href="/studio/single-image">نظام الصورة الواحدة ↗</Link><Link href="/studio">الاستديو الرئيسي ↗</Link></nav></header>
    <section className="cutout-import-card">
      <h2>حزمة الوحش ZIP</h2>
      <p>يدعم المستورد حالياً حزمة الوحش ذات الملفات الخمسة: manifest.json وpreview.png وmonster-def.json وpvz-rig.json وpvz-effects.json.</p>
      <form onSubmit={importPackage}>
        <label className="cutout-import-file">اختر ملف الحزمة
          <input type="file" accept=".zip,application/zip,application/x-zip-compressed" onChange={event => setFile(event.target.files?.[0] || null)} />
        </label>
        {file && <p className="cutout-import-file-name">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
        <label className="cutout-import-replace"><input type="checkbox" checked={replaceExisting} onChange={event => setReplaceExisting(event.target.checked)} /> استبدال النسخة الحالية إذا كان رمز الوحش موجوداً (يحفظ الإصدار السابق)</label>
        <button type="submit" disabled={busy || !file}>{busy ? "جارٍ الاستيراد…" : "فحص الحزمة واستيراد الوحش"}</button>
      </form>
      {message && <p className="cutout-import-message" role="status">{message}</p>}
      {asset && <div className="cutout-import-result"><StudioAssetThumbnail asset={asset} src={asset.previewUrl || asset.path} alt={asset.name || asset.id} className="cutout-import-result-thumb" thumbnailFit="contain"/><div><b>{asset.externalId || asset.id}</b><span>{asset.revision > 1 ? "تم تحديث الحزمة مع حفظ الإصدار السابق" : "أضيف إلى مكتبة الوحوش كمسودة"}</span><span>الحركات المتاحة: {(asset.cutoutRigProfile?.reviewedAnimations || ["walk"]).join("، ")}</span><span>حالات تحتاج للمراجعة: {(asset.cutoutRigProfile?.needsReview || []).join("، ") || "لا توجد"}</span>{asset.status === "draft" && <button type="button" onClick={prepareTest} disabled={busy}>تجهيز للاختبار المحلي</button>}</div></div>}
      <p className="cutout-import-note">لا يتم استبدال أصل موجود عند تكرار المعرّف. لا ينفذ المستورد أي JavaScript من ملفات الحزمة، ولا يفعّل حركات غير مراجعة.</p>
    </section>
    <style jsx>{`
      .cutout-import-shell{max-width:1100px;margin:0 auto;padding:32px 22px;color:var(--studio-text,#f4f4ef);min-height:100vh}
      header{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;margin-bottom:28px}
      header small{letter-spacing:.12em;color:#9bbf91;font-size:11px}h1{font-size:30px;margin:8px 0}header p{color:#aab8a4;margin:0}nav{display:flex;gap:14px;flex-wrap:wrap}a{color:#b6d6a7}
      .cutout-import-card{max-width:720px;border:1px solid #ffffff24;background:linear-gradient(145deg,#244b36cc,#142b20e8);backdrop-filter:blur(18px);border-radius:20px;padding:24px;box-shadow:0 20px 60px #0004}
      h2{margin:0 0 10px}.cutout-import-card p{color:#c3d0be;line-height:1.7}.cutout-import-file{display:grid;gap:10px;padding:18px;border:1px dashed #9bbf9170;border-radius:14px;margin:20px 0}
      input{max-width:100%}.cutout-import-file-name{font-size:13px}.cutout-import-replace{display:flex;align-items:center;gap:10px;margin:12px 0;color:#d4dfd0;font-size:13px}.cutout-import-replace input{width:18px;height:18px}button{background:#a7d18f;color:#14251b;border:0;border-radius:12px;padding:13px 20px;font-weight:700;cursor:pointer}button:disabled{opacity:.55;cursor:not-allowed}
      .cutout-import-message{margin-top:18px;padding:12px;background:#ffffff0d;border-radius:10px}.cutout-import-result{display:flex;align-items:center;gap:16px;margin-top:18px;padding:14px;border:1px solid #ffffff24;border-radius:14px}.cutout-import-result-thumb{width:112px;height:112px;object-fit:contain;background:#ffffff0c;border-radius:10px;flex:0 0 112px}.cutout-import-result div{display:grid;gap:6px}.cutout-import-result span,.cutout-import-note{font-size:13px;color:#c3d0be}.cutout-import-result button{margin-top:8px;justify-self:start}
      @media(max-width:700px){header{display:grid}.cutout-import-card{padding:18px}}
    `}</style>
  </main>;
}
