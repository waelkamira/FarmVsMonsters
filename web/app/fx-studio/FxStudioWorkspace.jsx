"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import FxStudioFrame from "../studio/fx-kit/FxStudioFrame.jsx";
import EffectPicker from "../studio/EffectPicker.jsx";
import FxProjectileLibrary from "./FxProjectileLibrary.jsx";

const statusNames = { draft: "مسودة", testing: "قيد الاختبار", approved: "بانتظار اعتماد النشر", published: "منشور", archived: "مؤرشف" };
const typeNames = { plant: "نبات", monster: "وحش" };
const defaultAnimation = { idle: { startFrame: 0, endFrame: 0, fps: 6, loop: true }, move: { startFrame: 0, endFrame: 8, fps: 10, loop: true }, attack: { startFrame: 0, endFrame: 8, fps: 12, loop: false } };
const defaultMonster = { baseArchetype: "standard", hpMultiplier: 1, speedMultiplier: 1, damageMultiplier: 1, attackIntervalMultiplier: 1, widthScale: 1, heightScale: 1, spawnWeight: 0, firstWave: 1 };

export default function FxStudioWorkspace({ initialAssetId = "" }) {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [token, setToken] = useState("");
  const [assets, setAssets] = useState([]);
  const [selectedId, setSelectedId] = useState(initialAssetId);
  const [storage, setStorage] = useState("");
  const [type, setType] = useState("plant");
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState(3);
  const [columns, setColumns] = useState(3);
  const [frameCount, setFrameCount] = useState(9);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [releaseSubmittedKey, setReleaseSubmittedKey] = useState("");

  const refresh = useCallback(async (preferredId = "") => {
    const response = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذر تحميل مكتبة الشخصيات.");
    const list = (data.assets || []).filter((asset) => ["plant", "monster"].includes(asset.type));
    setAssets(list);
    setSelectedId((current) => {
      const nextId = preferredId || current;
      return list.some((asset) => asset.id === nextId) ? nextId : (list[0]?.id || "");
    });
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/studio/session", { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) throw new Error("no-session");
        const data = await response.json();
        if (!active) return;
        setAuthenticated(true);
        setStorage(data.storage || "");
        await refresh();
      } catch {
        if (active) setAuthenticated(false);
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => { active = false; };
  }, [refresh]);

  const selected = useMemo(() => assets.find((asset) => asset.id === selectedId) || null, [assets, selectedId]);

  async function connect(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/studio/session", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ token }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "فشل تسجيل الدخول.");
      setAuthenticated(true);
      setToken("");
      setStorage(data.storage || "");
      await refresh();
      setMessage("تم تسجيل الدخول. يمكنك الآن رفع الشخصيات وإدارتها.");
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function upload(event) {
    event.preventDefault();
    if (!file) return setMessage("اختر ملف PNG أو WebP للشخصية أولاً.");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id.trim())) return setMessage("اكتب معرّفاً إنجليزياً صغيراً باستخدام الأحرف والأرقام والشرطة فقط.");
    if (rows * columns !== frameCount || frameCount < 1 || frameCount > 24) return setMessage("يجب أن يساوي عدد الإطارات حاصل ضرب الصفوف والأعمدة، وبحد أقصى 24 إطاراً.");
    const form = new FormData();
    const values = {
      type, id: id.trim(), name: name.trim() || id.trim(),
      rows: String(rows), columns: String(columns), frameCount: String(frameCount),
      animationProfile: JSON.stringify({ idle: { ...defaultAnimation.idle, endFrame: 0 }, move: { ...defaultAnimation.move, endFrame: frameCount - 1 }, attack: { ...defaultAnimation.attack, endFrame: frameCount - 1 } }),
      monsterProfile: JSON.stringify(defaultMonster)
    };
    Object.entries(values).forEach(([key, value]) => form.set(key, value));
    form.set("file", file);
    setBusy(true);
    setMessage("جارٍ رفع الشخصية وحفظها كمسودة…");
    try {
      const response = await fetch("/api/studio/assets", { method: "POST", credentials: "same-origin", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "فشل رفع الشخصية.");
      await refresh(data.asset?.id || id.trim());
      setSelectedId(data.asset?.id || id.trim());
      setFile(null); setId(""); setName("");
      const input = document.getElementById("fx-character-file");
      if (input) input.value = "";
      setMessage("تم رفع الشخصية بنجاح وحفظها كمسودة. اخترها من القائمة لبدء ضبط المؤثرات.");
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function assetAction(operation) {
    if (!selected) return;
    setBusy(true);
    setMessage("");
    try {
      const isPublish = operation === "publish";
      const response = await fetch(isPublish ? "/api/studio/asset-release" : "/api/studio/assets", {
        method: isPublish ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(isPublish ? { id: selected.id } : { id: selected.id, operation })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تنفيذ الإجراء.");
      if (isPublish) setReleaseSubmittedKey(selected.id + ":" + selected.revision + ":" + selected.updatedAt);
      await refresh(selected.id);
      setMessage(isPublish
        ? (data.message || "تم إرسال الشخصية إلى بوابة النشر والتحقق الآلي.")
        : "تم تجهيز الشخصية للاختبار. راجعها داخل اللعبة، ثم اطلب نشرها.");
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    try {
      const response = await fetch("/api/studio/session", { method: "DELETE", credentials: "same-origin" });
      if (!response.ok) throw new Error("تعذر إنهاء جلسة Studio.");
      setAuthenticated(false); setAssets([]); setSelectedId(""); setMessage("تم تسجيل الخروج.");
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  if (checking) return <main className="fx-standalone" dir="rtl"><p>جارٍ التحقق من جلسة FX Studio…</p></main>;
  if (!authenticated) return <main className="fx-standalone" dir="rtl">
    <header className="fx-standalone-head"><div><small>FARM VS MONSTERS · FX WORKSPACE</small><h1>FX Studio</h1><p>مساحة مستقلة لرفع الشخصيات وتجهيز حركتها ومؤثراتها ونشرها.</p></div><Link href="/studio">العودة إلى Studio ↗</Link></header>
    <form className="fx-login" onSubmit={connect}><h2>تسجيل الدخول</h2><p>استخدم رمز الدخول نفسه الخاص بـ Studio لإدارة أصول اللعبة.</p><label>رمز الدخول<input type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="current-password" required /></label><button disabled={busy}>{busy ? "جارٍ الدخول…" : "دخول إلى FX Studio"}</button>{message && <p role="status">{message}</p>}</form>
  </main>;

  return <main className="fx-standalone" dir="rtl">
    <header className="fx-standalone-head">
      <div><small>FARM VS MONSTERS · CHARACTER ANIMATION & VFX</small><h1>FX Studio</h1><p>ارفع الشخصية، اضبط الإطارات والمؤثرات، اختبرها، ثم أرسلها للنشر. جميع إعدادات FX تحفظ ضمن نسخة الشخصية نفسها.</p></div>
      <nav><Link href="/studio">الاستديو الرئيسي ↗</Link><Link href="/studio/effects">مكتبة التأثيرات ↗</Link><button type="button" onClick={logout} disabled={busy}>تسجيل الخروج</button></nav>
    </header>

    <section className="fx-workflow-strip" aria-label="خطوات العمل">
      {["رفع الشخصية","ضبط الحركة","ربط القذيفة","تأثيرات الشخصية","الاختبار والنشر"].map((step, index) => <div key={step}><b>{index + 1}</b><span>{step}</span></div>)}
    </section>

    <div className="fx-workspace-grid">
      <aside className="fx-side-column">
        <section className="fx-panel">
          <div className="fx-panel-heading"><div><small>STEP 01</small><h2>رفع شخصية جديدة</h2></div><span>مسودة</span></div>
          <form className="fx-upload-form" onSubmit={upload}>
            <label>نوع الشخصية<select value={type} onChange={(event) => setType(event.target.value)}><option value="plant">نبات مدافع</option><option value="monster">وحش مهاجم</option></select></label>
            <label>اسم الشخصية<input value={name} onChange={(event) => setName(event.target.value)} placeholder="مثال: Fire Pepper" maxLength={80}/></label>
            <label>المعرّف البرمجي<input value={id} onChange={(event) => setId(event.target.value.toLowerCase())} placeholder="fire-pepper" maxLength={64} required pattern="[a-z0-9]+(?:-[a-z0-9]+)*"/></label>
            <label className="fx-file-drop" htmlFor="fx-character-file"><strong>＋ اختر ملف الشخصية</strong><span>{file ? file.name : "PNG أو WebP · حتى 8 MB"}</span><input id="fx-character-file" type="file" accept="image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] || null)} required/></label>
            <div className="fx-grid-fields"><label>الصفوف<input type="number" min="1" max="24" value={rows} onChange={(event) => setRows(Math.max(1, Number(event.target.value) || 1))}/></label><label>الأعمدة<input type="number" min="1" max="24" value={columns} onChange={(event) => setColumns(Math.max(1, Number(event.target.value) || 1))}/></label><label>عدد الإطارات<input type="number" min="1" max="24" value={frameCount} onChange={(event) => setFrameCount(Math.max(1, Math.min(24, Number(event.target.value) || 1)))}/></label></div>
            <p className="fx-help">يجب أن تتطابق شبكة الصورة مع عدد الإطارات. يمكنك رفع صورة بإطار واحد أيضاً.</p>
            <button type="submit" disabled={busy || !file}>رفع وحفظ كمسودة</button>
          </form>
        </section>

        <section className="fx-panel">
          <div className="fx-panel-heading"><div><small>STEP 02</small><h2>شخصياتي</h2></div><span>{assets.length} شخصية</span></div>
          <div className="fx-asset-list">
            {assets.length === 0 && <p className="fx-empty">لا توجد شخصيات بعد. ارفع أول شخصية من القسم أعلاه.</p>}
            {assets.map((asset) => <button type="button" key={asset.id} className={"fx-asset-item" + (asset.id === selectedId ? " is-active" : "")} onClick={() => setSelectedId(asset.id)}>
              <span className="fx-asset-thumb">{asset.previewUrl || asset.path ? <img src={asset.previewUrl || asset.path} alt=""/> : "🎭"}</span>
              <span className="fx-asset-meta"><b>{asset.name || asset.id}</b><small>{typeNames[asset.type]} · {statusNames[asset.status] || asset.status}</small></span><span className="fx-asset-arrow">←</span>
            </button>)}
          </div>
        </section>
      </aside>

      <section className="fx-editor-column">
        {selected ? <>
          <div className="fx-selected-character">
            <div><small>CHARACTER WORKSPACE</small><h2>{selected.name || selected.id}</h2><p>{typeNames[selected.type]} · {selected.id} · {selected.frameCount || 1} إطار</p></div>
            <span data-status={selected.status}>{statusNames[selected.status] || selected.status}</span>
          </div>
          <div className="fx-editor-instructions"><b>STEP 02 · ضبط الحركة والمؤثرات ومعاينة الهجوم</b><p>اضبط الإطارات والحركة والغبار والدخان والهجوم، وشاهد الشخصية وهي تنفذ هجومها داخل المعاينة.</p></div>
          <FxStudioFrame key={selected.id + "-" + (selected.fxProfile?.updatedAt || selected.updatedAt || "") + "-" + (selected.fxProfile?.profile?.projectileAttachment?.assetId || "no-projectile") + "-" + (selected.fxProfile?.profile?.projectileAttachment?.anchor?.x ?? "") + "-" + (selected.fxProfile?.profile?.projectileAttachment?.anchor?.y ?? "")} assetId={selected.id}/>
          <FxProjectileLibrary key={selected.id} asset={selected} onSaved={() => refresh(selected.id)}/>
          <section className="fx-effect-library-step"><div><small>STEP 04 · EFFECT LIBRARY</small><h2>تأثيرات الشخصية من المكتبة</h2><p>اختر تأثيرات الإطلاق والإصابة والضرر والظهور والموت، واضبط نقاط ارتكازها على جسم الشخصية.</p></div><EffectPicker key={selected.id} asset={selected} onSaved={() => refresh(selected.id)} showCharacterPreview/></section>
          <section className="fx-publish-panel">
            <div><small>STEP 05</small><h3>الاختبار والنشر</h3><p>تنتقل الشخصية من المسودة إلى الاختبار، ثم تدخل مسار النشر والمراجعة المعتمد في Studio.</p></div>
            <div className="fx-publish-actions">
              {selected.status === "draft" && <button type="button" disabled={busy || !selected.path} onClick={() => assetAction("prepare-test")}>تجهيز للاختبار</button>}
              {selected.status === "testing" && releaseSubmittedKey !== (selected.id + ":" + selected.revision + ":" + selected.updatedAt) && <button type="button" disabled={busy} onClick={() => assetAction("publish")}>طلب نشر الشخصية</button>}
              {selected.status === "testing" && releaseSubmittedKey === (selected.id + ":" + selected.revision + ":" + selected.updatedAt) && <span>تم إرسال طلب النشر إلى بوابة التحقق الآلي.</span>}
              {selected.status === "approved" && <span>طلب النشر قيد المراجعة.</span>}
              {selected.status === "published" && <span className="fx-published-label">هذه الشخصية منشورة بالفعل.</span>}
              {selected.status === "archived" && <span>الشخصية مؤرشفة؛ استعدها من الاستديو الرئيسي.</span>}
              {busy && <span>جارٍ تنفيذ العملية…</span>}
            </div>
          </section>
        </> : <div className="fx-editor-empty"><span>✦</span><h2>ابدأ برفع شخصية</h2><p>بعد رفع الشخصية ستظهر هنا مساحة تحرير مستقلة للحركة والمؤثرات والمعاينة والنشر.</p></div>}
      </section>
    </div>
    {message && <p className="fx-global-message" role="status" aria-live="polite">{message}</p>}
    <footer className="fx-standalone-foot"><span>FX Studio مستقل عن أدوات تحرير المراحل وإدارة الأصول العامة.</span><span>Storage: {storage || "Studio"}</span></footer>
  </main>;
}
