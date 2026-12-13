"use client";
import { useState } from "react";
import Link from "next/link";
import StudioAssetThumbnail from "../../components/StudioAssetThumbnail.jsx";

export default function PlantPackageImportPage() {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [asset, setAsset] = useState(null);
  const [replaceExisting, setReplaceExisting] = useState(false);

  async function importPackage(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!file) { setMessage("اختر ملف ZIP أولاً."); return; }
    setBusy(true); setMessage("جارٍ فحص الحزمة واستيرادها إلى مكتبة النباتات…"); setAsset(null);
    try {
      const form = new FormData();
      form.append("packageZip", file);
      form.append("replace", String(replaceExisting));
      const response = await fetch("/api/studio/plant-package-import", { method: "POST", credentials: "same-origin", body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "فشل استيراد حزمة النبات.");
      setAsset(data.asset || null);
      setMessage(data.message || "تم الاستيراد.");
      setFile(null); setReplaceExisting(false); formElement.reset();
    } catch (error) {
      setMessage(error.message || "تعذر استيراد الحزمة.");
    } finally { setBusy(false); }
  }

  return <main className="plant-import-shell" dir="rtl">
    <header><div><small>FARM VS MONSTERS · PLANT PACKAGE PIPELINE</small><h1>استيراد حزم النباتات</h1><p>استيراد حزم النباتات إلى مكتبة الاستديو كمسودات، مع التحقق من الإطارات وإعدادات القتال.</p></div><nav><Link href="/studio/cutout-import">استيراد حزم الوحوش ↗</Link><Link href="/studio/single-image">نظام الصورة الواحدة ↗</Link><Link href="/studio">الاستديو الرئيسي ↗</Link></nav></header>
    <section className="plant-import-card">
      <h2>حزمة النبات ZIP</h2>
      <p>تحتوي الحزمة على الملفات الأساسية التالية، ويمكن إضافة ملفات الحركة والمؤثرات والقذيفة داخل المجلد نفسه أو مجلد فرعي واحد:</p>
      <ul><li><code>manifest.json</code> — بيانات الإصدار والمعرّف ونوع الأصل plant ومراجع الملفات الاختيارية.</li><li><code>preview.png</code> — صورة PNG شفافة بمقاس 512×512.</li><li><code>plant-def.json</code> — الاسم، شبكة الإطارات، ملف الحركة، وإعدادات القتال.</li><li><code>pvz-rig.json</code> — اختياري: تعريف Rig آمن لحركة idle وattack.</li><li><code>pvz-effects.json</code> — اختياري: إعدادات مؤثرات بصيغة بيانات JSON.</li><li><code>P001-orb-projectile.png</code> — اختياري: ورقة قذيفة شفافة 448×224 (شبكة 4×2).</li><li><code>electric-tree-fx.js</code> — ملف مرجعي فقط؛ لا يتم تشغيل JavaScript المرفق بالحزمة.</li></ul>
      <form onSubmit={importPackage}>
        <label className="plant-import-file">اختر ملف الحزمة<input type="file" accept=".zip,application/zip,application/x-zip-compressed" onChange={event => setFile(event.target.files?.[0] || null)} /></label>
        {file && <p className="plant-import-file-name">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
        <label className="plant-import-replace"><input type="checkbox" checked={replaceExisting} onChange={event => setReplaceExisting(event.target.checked)} /> استبدال النبات الموجود بالمعرّف نفسه مع حفظ الإصدار السابق</label>
        <button type="submit" disabled={busy || !file}>{busy ? "جارٍ الاستيراد…" : "فحص الحزمة واستيراد النبات"}</button>
      </form>
      {message && <p className="plant-import-message" role="status">{message}</p>}
      {asset && <div className="plant-import-result"><StudioAssetThumbnail asset={asset} src={asset.previewUrl || asset.path} alt={asset.name || asset.id} className="plant-import-result-thumb" thumbnailFit="contain"/><div><b>{asset.name || asset.id}</b><span>المعرّف: {asset.id}</span><span>الإطارات: {asset.frameCount} · الشبكة: {asset.rows} × {asset.columns}</span><span>سلوك القتال: {asset.combat?.mode || "—"}</span><span>الحالة: مسودة — لم يتم النشر</span></div></div>}
      <p className="plant-import-note">الحزمة لا تنفّذ أي JavaScript. تُحفظ الصورة في مسار immutable، وتُسجل نسخة سابقة عند الاستبدال. يمكن تضمين صورة القذيفة داخل الحزمة، أو ربط قذيفة موجودة في مكتبة Studio. تُحفظ صورة القذيفة كملف مرفق بسجل النبات وتُستخدم تلقائياً معه؛ ولا تظهر كأصل مستقل قابل للاختيار في المكتبة. لا تُشغّل ملفات JavaScript المرفقة.</p>
    </section>
    <style jsx>{`
      .plant-import-shell{max-width:1100px;margin:0 auto;padding:32px 22px;color:var(--studio-text,#f4f4ef);min-height:100vh}
      header{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;margin-bottom:28px}
      header small{letter-spacing:.12em;color:#9bbf91;font-size:11px}h1{font-size:30px;margin:8px 0}header p{color:#aab8a4;margin:0}nav{display:flex;gap:14px;flex-wrap:wrap}a{color:#b6d6a7}
      .plant-import-card{max-width:760px;border:1px solid #ffffff24;background:linear-gradient(145deg,#244b36cc,#142b20e8);backdrop-filter:blur(18px);border-radius:20px;padding:24px;box-shadow:0 20px 60px #0004}
      h2{margin:0 0 10px}.plant-import-card p,.plant-import-card li{color:#c3d0be;line-height:1.8}.plant-import-file{display:grid;gap:10px;padding:18px;border:1px dashed #9bbf9170;border-radius:14px;margin:20px 0}
      input{max-width:100%}.plant-import-file-name{font-size:13px}.plant-import-replace{display:flex;align-items:center;gap:10px;margin:12px 0;color:#d4dfd0;font-size:13px}.plant-import-replace input{width:18px;height:18px}button{background:#a7d18f;color:#14251b;border:0;border-radius:12px;padding:13px 20px;font-weight:700;cursor:pointer}button:disabled{opacity:.55;cursor:not-allowed}
      .plant-import-message{margin-top:18px;padding:12px;background:#ffffff0d;border-radius:10px}.plant-import-result{display:flex;align-items:center;gap:16px;margin-top:18px;padding:14px;border:1px solid #ffffff24;border-radius:14px}.plant-import-result img,.plant-import-result-thumb{width:112px!important;height:112px!important;flex:0 0 112px;object-fit:contain;background:#ffffff0c;border-radius:10px}.plant-import-result div{display:grid;gap:6px}.plant-import-result span,.plant-import-note{font-size:13px;color:#c3d0be}
      @media(max-width:700px){header{display:grid}.plant-import-card{padding:18px}}
    `}</style>
  </main>;
}
