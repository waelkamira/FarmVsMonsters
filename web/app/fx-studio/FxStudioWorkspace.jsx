"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import FxStudioFrame from "../studio/fx-kit/FxStudioFrame.jsx";
import AtlasAnimationPreview from "./AtlasAnimationPreview.jsx";
import EffectPicker from "../studio/EffectPicker.jsx";
import FxProjectileLibrary from "./FxProjectileLibrary.jsx";
import TypeSpecificAuthoring from "./TypeSpecificAuthoring.jsx";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";
import { STUDIO_UPLOAD_MAX_FRAMES, getSpriteSheetDivisibilityWarning, inferSpriteGrid, isValidSpriteGrid, resolveSpriteThumbnailGrid } from "../../game/studio/spriteSheetGrid.mjs";
import "./fx-studio-additions.css";

const statusNames = { draft: "مسودة", testing: "قيد الاختبار", approved: "بانتظار اعتماد النشر", published: "منشور", archived: "مؤرشف" };
const typeNames = { plant: "نبات", monster: "وحش", character: "شخصية", machine: "آلة", vehicle: "مركبة", mount: "مركوب", weapon: "سلاح", item: "غرض", projectile: "قذيفة", stage: "مرحلة" };
const defaultAnimation = { idle: { startFrame: 0, endFrame: 0, fps: 6, loop: true }, move: { startFrame: 0, endFrame: 8, fps: 10, loop: true }, attack: { startFrame: 0, endFrame: 8, fps: 12, loop: false } };
const defaultMonster = { baseArchetype: "standard", hpMultiplier: 1, speedMultiplier: 1, damageMultiplier: 1, attackIntervalMultiplier: 1, widthScale: 1, heightScale: 1, spawnWeight: 0, firstWave: 1 };

/** Shows only the FIRST frame of a sprite sheet (the old thumbnail displayed the whole sheet squeezed into a square). */
function CharacterThumb({ asset }) {
  const src = asset.previewUrl || asset.path;
  if (!src) return <span aria-hidden="true">🎭</span>;
  if (asset.atlasFormat && Array.isArray(asset.atlasFrames) && asset.atlasFrames.length > 0) {
    return <StudioAssetThumbnail asset={asset} src={src} fallbackSrc={asset.previewUrl && asset.previewUrl !== asset.path ? asset.path : ""} alt={asset.name || asset.id} className="fx-asset-thumb-frame" />;
  }
  const count = Math.max(1, Number(asset.frameCount) || 1);
  const grid = asset.spriteSheet === false ? { rows: 1, columns: 1 } : resolveSpriteThumbnailGrid(count, asset.rows, asset.columns);
  return <span className="fx-asset-thumb-frame" role="img" aria-label={asset.name || asset.id}
    style={{ backgroundImage: 'url("' + src + '")', backgroundSize: (grid.columns * 100) + "% " + (grid.rows * 100) + "%" }} />;
}
/** Draws the whole sheet with the chosen grid; unused cells in the last row are crossed out. */
function SheetGridPreview({ file, rows, columns, frameCount }) {
  const canvasRef = useRef(null);
  const [bitmap, setBitmap] = useState(null);
  useEffect(() => {
    let active = true; let created = null;
    if (!file) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- discard the previous decoded bitmap when the selected file is cleared
      setBitmap(null); return;
    }
    createImageBitmap(file).then((image) => { if (!active) { image.close(); return; } created = image; setBitmap(image); }).catch(() => { if (active) setBitmap(null); });
    return () => { active = false; created?.close?.(); };
  }, [file]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap) return;
    const scale = Math.min(260 / bitmap.width, 170 / bitmap.height, 1);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    context.strokeStyle = "rgba(255,200,60,.9)"; context.lineWidth = 1;
    for (let column = 1; column < columns; column += 1) { const x = Math.round(column * width / columns) + .5; context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke(); }
    for (let row = 1; row < rows; row += 1) { const y = Math.round(row * height / rows) + .5; context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke(); }
    context.fillStyle = "rgba(0,0,0,.55)";
    context.strokeStyle = "rgba(255,90,90,.95)";
    for (let index = frameCount; index < rows * columns; index += 1) {
      const x = Math.floor((index % columns) * width / columns), y = Math.floor(Math.floor(index / columns) * height / rows);
      const w = Math.floor(width / columns), h = Math.floor(height / rows);
      context.fillRect(x, y, w, h);
      context.beginPath(); context.moveTo(x, y); context.lineTo(x + w, y + h); context.moveTo(x + w, y); context.lineTo(x, y + h); context.stroke();
    }
  }, [bitmap, rows, columns, frameCount]);
  if (!file) return null;
  return <canvas ref={canvasRef} className="fx-sheet-grid-preview" role="img" aria-label="معاينة تقسيم الصورة إلى إطارات" />;
}

export default function FxStudioWorkspace({ initialAssetId = "" }) {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [token, setToken] = useState("");
  const [assets, setAssets] = useState([]);
  const [registryAssets, setRegistryAssets] = useState([]);
  const [selectedId, setSelectedId] = useState(initialAssetId);
  const [storage, setStorage] = useState("");
  const [type, setType] = useState("plant");
  const [assetFilter, setAssetFilter] = useState("all");
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [file, setFile] = useState(null);
  const [imageSize, setImageSize] = useState(null);
  const [rows, setRows] = useState(3);
  const [columns, setColumns] = useState(3);
  const [frameCount, setFrameCount] = useState(9);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const gridValid = isValidSpriteGrid(rows, columns, frameCount) && frameCount <= STUDIO_UPLOAD_MAX_FRAMES;
  const divisibilityWarning = imageSize ? getSpriteSheetDivisibilityWarning(imageSize.width, imageSize.height, rows, columns) : null;

  const refresh = useCallback(async (preferredId = "") => {
    const response = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذر تحميل مكتبة الشخصيات.");
    const registry = data.assets || [];
    const list = registry.filter((asset) => ["plant", "monster"].includes(asset.type));
    setRegistryAssets(registry);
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
        try { await refresh(); } catch (error) { if (active) setMessage(error.message || "تعذر تحميل مكتبة الشخصيات."); }
      } catch {
        if (active) setAuthenticated(false);
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => { active = false; };
  }, [refresh]);

  // Choosing an image fills in a sensible grid for the CURRENT frame count and shows it immediately.
  useEffect(() => {
    let active = true;
    if (!file) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear dimensions associated with the previous upload
      setImageSize(null); return;
    }
    createImageBitmap(file).then((image) => {
      const size = { width: image.width, height: image.height };
      image.close();
      if (!active) return;
      setImageSize(size);
      try { const inferred = inferSpriteGrid(size.width, size.height, frameCount); setRows(inferred.rows); setColumns(inferred.columns); } catch { /* keep manual values */ }
    }).catch(() => { if (active) setMessage("تعذر قراءة أبعاد الصورة."); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-infer only when a new file is chosen
  }, [file]);

  function changeFrameCount(value) {
    const next = Math.max(1, Math.min(STUDIO_UPLOAD_MAX_FRAMES, Math.round(Number(value) || 1)));
    setFrameCount(next);
    try {
      const inferred = imageSize ? inferSpriteGrid(imageSize.width, imageSize.height, next) : { rows: 1, columns: next };
      setRows(inferred.rows); setColumns(inferred.columns);
    } catch { /* keep current grid */ }
  }
  function changeGridSide(side, value) {
    const next = Math.max(1, Math.min(STUDIO_UPLOAD_MAX_FRAMES, Math.round(Number(value) || 1)));
    const candidate = { rows, columns, [side]: next };
    if (!isValidSpriteGrid(candidate.rows, candidate.columns, frameCount)) {
      const filled = candidate.rows * candidate.columns;
      if (filled <= STUDIO_UPLOAD_MAX_FRAMES) setFrameCount(filled);
    }
    if (side === "rows") setRows(next); else setColumns(next);
  }

  const selected = useMemo(() => assets.find((asset) => asset.id === selectedId) || null, [assets, selectedId]);
  const visibleAssets = useMemo(() => assets.filter((asset) => assetFilter === "all" || asset.type === assetFilter), [assets, assetFilter]);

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
    if (!gridValid) return setMessage("يجب أن تتسع الشبكة (الصفوف × الأعمدة) لعدد الإطارات دون صف فارغ بالكامل، وبحد أقصى " + STUDIO_UPLOAD_MAX_FRAMES + " إطاراً.");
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
      const isPublish = operation === "request-publish";
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: selected.id, operation })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تنفيذ الإجراء.");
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
      setAuthenticated(false); setAssets([]); setRegistryAssets([]); setSelectedId(""); setMessage("تم تسجيل الخروج.");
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
      <div><small>FARM VS MONSTERS · CHARACTER ANIMATION & VFX</small><h1>FX Studio</h1><p>ارفع الشخصية، اضبط الإطارات والمؤثرات واختبرها. طلب الاعتماد يُحفظ محلياً، والنشر الفعلي لكل التعديلات يتم لاحقاً من مركز الإصدار.</p></div>
      <nav><Link href="/studio">الاستديو الرئيسي ↗</Link><Link href="/studio/effects">مكتبة التأثيرات ↗</Link><Link href="/studio/atlas-import">استيراد Atlas ↗</Link><button type="button" onClick={logout} disabled={busy}>تسجيل الخروج</button></nav>
    </header>

    <nav className="fx-workflow-strip" aria-label="خطوات العمل">
      {["اختيار الشخصية","الحركة والمعاينة","القذيفة","المؤثرات","الحفظ والاختبار"].map((step, index) => <a key={step} href={"#fx-step-" + (index + 1)}><b>{String(index + 1).padStart(2,"0")}</b><span>{step}</span></a>)}
    </nav>

    <div className="fx-workspace-grid">
      <aside className="fx-side-column">
        <section className="fx-panel" id="fx-step-1">
          <div className="fx-panel-heading"><div><small>الخطوة 01</small><h2>اختيار أو رفع الشخصية</h2></div><span>مسودة</span></div>
          <form className="fx-upload-form" onSubmit={upload}>
            <label>نوع الشخصية<select value={type} onChange={(event) => setType(event.target.value)}><option value="plant">نبات مدافع</option><option value="monster">وحش مهاجم</option></select></label>
            <label>اسم الشخصية<input value={name} onChange={(event) => setName(event.target.value)} placeholder="مثال: Fire Pepper" maxLength={80}/></label>
            <label>المعرّف البرمجي<input value={id} onChange={(event) => setId(event.target.value.toLowerCase())} placeholder="fire-pepper" maxLength={64} required pattern="[a-z0-9]+(?:-[a-z0-9]+)*"/></label>
            <label className="fx-file-drop" htmlFor="fx-character-file"><strong>＋ اختر ملف الشخصية</strong><span>{file ? file.name : "PNG أو WebP · حتى 8 MB"}</span><input id="fx-character-file" type="file" accept="image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] || null)} required/></label>
            <SheetGridPreview file={file} rows={rows} columns={columns} frameCount={frameCount} />
            <div className="fx-grid-fields"><label>الصفوف<input type="number" min="1" max={STUDIO_UPLOAD_MAX_FRAMES} value={rows} onChange={(event) => changeGridSide("rows", event.target.value)}/></label><label>الأعمدة<input type="number" min="1" max={STUDIO_UPLOAD_MAX_FRAMES} value={columns} onChange={(event) => changeGridSide("columns", event.target.value)}/></label><label>عدد الإطارات<input type="number" min="1" max={STUDIO_UPLOAD_MAX_FRAMES} value={frameCount} onChange={(event) => changeFrameCount(event.target.value)}/></label></div>
            <p className="fx-help">يمكن أن يبقى جزء من الصف الأخير فارغاً (يظهر مشطوباً في المعاينة). الحد الأقصى {STUDIO_UPLOAD_MAX_FRAMES} إطاراً، ويمكنك رفع صورة بإطار واحد أيضاً.</p>
            {!gridValid && <p className="fx-help fx-warning" role="alert">الشبكة لا تتسع لعدد الإطارات، أو فيها صف فارغ بالكامل.</p>}
            {divisibilityWarning && <p className="fx-help fx-warning" role="alert">{divisibilityWarning}</p>}
            <button type="submit" disabled={busy || !file || !gridValid}>رفع وحفظ كمسودة</button>
          </form>
        </section>

        <section className="fx-panel">
          <div className="fx-panel-heading"><div><small>STEP 02</small><h2>شخصياتي</h2></div><span>{visibleAssets.length} شخصية</span></div>
          <label className="fx-asset-filter">تصفية حسب النوع<select value={assetFilter} onChange={(event) => setAssetFilter(event.target.value)}><option value="all">جميع الأصول</option><option value="plant">النباتات</option><option value="monster">الوحوش</option><option value="character">الشخصيات</option><option value="machine">الآلات</option><option value="vehicle">المركبات</option><option value="mount">المركوبات</option><option value="weapon">الأسلحة</option><option value="item">الأغراض</option><option value="projectile">القذائف</option></select></label>
          <div className="fx-asset-list">
            {visibleAssets.length === 0 && <p className="fx-empty">{assets.length ? "لا توجد نتائج لهذا النوع." : "لا توجد شخصيات بعد. ارفع أول شخصية من القسم أعلاه."}</p>}
            {visibleAssets.map((asset) => <button type="button" key={asset.id} className={"fx-asset-item" + (asset.id === selectedId ? " is-active" : "")} onClick={() => { setSelectedId(asset.id); setMessage(""); }}>
              <span className="fx-asset-thumb"><CharacterThumb asset={asset} /></span>
              <span className="fx-asset-meta"><b>{asset.name || asset.id}</b><small>{typeNames[asset.type]} · {statusNames[asset.status] || asset.status} · r{asset.revision || 1}</small><small>{asset.id}</small></span><span className="fx-asset-arrow">←</span>
            </button>)}
          </div>
        </section>
      </aside>

      <section className="fx-editor-column">
        {selected ? <>
          {(!selected.path || (!selected.path.startsWith("/assets/") && !selected.previewUrl?.startsWith("/api/studio/assets?preview="))) && <p className="fx-help fx-warning" role="alert">ملف هذا الأصل مفقود أو مساره غير متوافق؛ وضع التحرير والحفظ معطّل لحماية بياناته.</p>}
          <div className="fx-selected-character">
            <div><small>CHARACTER WORKSPACE</small><h2>{selected.name || selected.id}</h2><p>{typeNames[selected.type]} · {selected.id} · {statusNames[selected.status] || selected.status} · revision {selected.revision || 1}</p></div>
            <span data-status={selected.status}>{statusNames[selected.status] || selected.status}</span>
            {selected.cutoutRigProfile ? <span className="fx-single-image-badge">Cutout Rig · حركات مراجعة منفصلة</span> : selected.singleImageProfile?.mode==="single-image" ? <span className="fx-single-image-badge">نظام الصورة الواحدة · لا يحتاج Rig</span> : <Link className="fx-rig-link" href={"/fx-studio/rig?asset=" + encodeURIComponent(selected.id)}>محرر العظام والحركة (Rig) ↗</Link>}
          </div>
          <section id="fx-step-2" className="fx-motion-step"><div className="fx-editor-instructions"><b>الخطوة 02 · الحركة والمعاينة</b><p>ابدأ باختيار الإطارات وترتيب دورة المشي، ثم اضبط السرعة والاتجاه والغبار والدخان ونقاط الهجوم. اختبر الوقوف والمشي والهجوم والإصابة والموت قبل الانتقال للخطوة التالية.</p></div>
          {selected.atlasFormat && Array.isArray(selected.atlasFrames) && selected.atlasFrames.length > 0 && <AtlasAnimationPreview
            key={selected.id + "-atlas-" + (selected.revision || 1)}
            asset={selected}
            onSaved={() => refresh(selected.id)}
          />}
          <FxStudioFrame key={selected.id + "-" + (selected.fxProfile?.updatedAt || selected.updatedAt || "") + "-" + (selected.fxProfile?.profile?.projectileAttachment?.assetId || "no-projectile") + "-" + (selected.fxProfile?.profile?.projectileAttachment?.anchor?.x ?? "") + "-" + (selected.fxProfile?.profile?.projectileAttachment?.anchor?.y ?? "")} assetId={selected.id}/>
          </section>
          <section id="fx-step-3" className="fx-projectile-step"><div className="fx-editor-instructions"><b>الخطوة 03 · القذيفة</b><p>اربط صورة القذيفة بالشخصية واضبط نقطة خروجها وحجمها واتجاهها، ثم احفظ إعداداتها.</p></div><FxProjectileLibrary key={selected.id} asset={selected} onSaved={() => refresh(selected.id)}/></section>
          <section id="fx-step-4" className="fx-effect-library-step"><div><small>الخطوة 04 · مكتبة التأثيرات</small><h2>تأثيرات الشخصية من المكتبة</h2><p>اختر تأثيرات الإطلاق والإصابة والضرر والظهور والموت، واضبط نقاط ارتكازها على جسم الشخصية.</p></div><EffectPicker key={selected.id} asset={selected} onSaved={() => refresh(selected.id)} showCharacterPreview/></section>
          <section className="fx-profile-step">
            <div className="fx-editor-instructions"><b>تحرير الإعدادات الخاصة بنوع الأصل</b><p>كل قسم يحفظ الحقول التي يملكها فقط، مع فحص النوع والمراجع والإصدار على الخادم.</p></div>
            <TypeSpecificAuthoring asset={selected} assets={registryAssets} onSaved={() => refresh(selected.id).catch((error) => setMessage(error.message || "تعذّر تحديث حالة الأصل."))} onRefreshAssets={() => refresh(selected.id)} readOnly={storage === "github" || selected.status === "archived" || !selected.path || (!selected.path.startsWith("/assets/") && !selected.previewUrl?.startsWith("/api/studio/assets?preview="))} />
          </section>
          <section id="fx-step-5" className="fx-publish-panel">
            <div><small>الخطوة 05</small><h3>الحفظ والاختبار والاعتماد</h3><p>احفظ تعديلات الحركة والغبار والدخان من زر «حفظ الآن» في شريط محرر الحركة. أما القذيفة ومكتبة التأثيرات فاحفظ كل قسم من زر الحفظ الموجود داخله. بعد التأكد من اكتمال الحفظ في الأقسام الثلاثة، جهّز الشخصية للاختبار ثم أرسل طلب الاعتماد عند اكتمالها.</p></div>
            <div className="fx-publish-actions">
              {selected.status === "draft" && <button type="button" disabled={busy || !selected.path} onClick={() => assetAction("prepare-test")}>تجهيز للاختبار</button>}
              {selected.status === "testing" && !selected.releaseRequest?.scope && <button type="button" disabled={busy} onClick={() => assetAction("request-publish")}>طلب اعتماد الشخصية محلياً</button>}
              {selected.status === "testing" && selected.releaseRequest?.scope === "local-release-center" && <span>تم حفظ طلب الاعتماد محلياً. يمكنك نشر جميع التعديلات لاحقاً من مركز الإصدار.</span>}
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
