"use client";

import { useMemo, useState } from "react";
import { convertFxKitProfileToSkeletalRig, FX_KIT_ATTACK_PRESETS } from "../../game/studio/fxKitAdapter.mjs";
import FxKitLivePreview from "./FxKitLivePreview.jsx";

const ATTACK_OPTIONS = Object.keys(FX_KIT_ATTACK_PRESETS);

export default function FxKitProfileImporter({ asset, assets = [], onSaved }) {
  const [profilesFile, setProfilesFile] = useState(null);
  const [profilesData, setProfilesData] = useState(null);
  const [profileId, setProfileId] = useState("");
  const [partAssetId, setPartAssetId] = useState("");
  const [attackPreset, setAttackPreset] = useState("shoot");
  const [width, setWidth] = useState("256");
  const [height, setHeight] = useState("256");
  const [frame, setFrame] = useState("0");
  const [muzzleX, setMuzzleX] = useState("192");
  const [muzzleY, setMuzzleY] = useState("102");
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const candidates = useMemo(() => (assets || []).filter((item) =>
    item.id !== asset.id && ["item", "plant", "monster", "effect"].includes(item.type) &&
    item.status !== "archived" && item.path
  ), [assets, asset.id]);
  const profileIds = Object.keys(profilesData?.profiles || {});
  const sourceProfile = profilesData?.profiles?.[profileId] || null;
  const selectedPart = candidates.find((item) => item.id === partAssetId) || null;
  const projectilePlant = asset.type === "plant" && asset.combat?.mode === "projectile";
  const preview = useMemo(() => {
    if (!sourceProfile || !partAssetId) return { rig: null, error: "" };
    try {
      return {
        rig: convertFxKitProfileToSkeletalRig({
          partAssetId,
          canvas: { width: Number(width), height: Number(height) },
          frame: Number(frame),
          profile: sourceProfile,
          attackPreset,
          muzzle: projectilePlant ? { x: Number(muzzleX), y: Number(muzzleY) } : null
        }),
        error: ""
      };
    } catch (error) {
      return { rig: null, error: error.message || "تعذر إنشاء الحركة." };
    }
  }, [sourceProfile, partAssetId, width, height, frame, attackPreset, projectilePlant, muzzleX, muzzleY]);
  const hasExistingRig = Boolean(asset.rigProfile);
  const readyToPreview = Boolean(profilesFile && sourceProfile && selectedPart && preview.rig);

  async function loadProfiles(file) {
    setProfilesFile(file || null);
    setProfilesData(null);
    setProfileId("");
    setMessage("");
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed.profiles !== "object" || Array.isArray(parsed.profiles) || !Object.keys(parsed.profiles).length || Object.values(parsed.profiles).some((profile) => !profile || typeof profile !== "object" || Array.isArray(profile))) {
        throw new Error("ملف JSON لا يحتوي على مجموعة profiles صالحة.");
      }
      setProfilesData(parsed);
      setProfileId(Object.keys(parsed.profiles)[0] || "");
      setMessage("نجح تحميل " + Object.keys(parsed.profiles).length + " حركة. انتقل إلى الخطوة التالية.");
    } catch (error) {
      setProfilesFile(null);
      setMessage(error.message || "تعذر قراءة ملف الحركات.");
    }
  }

  async function saveProfile() {
    if (busy) return;
    if (!sourceProfile) return setMessage("أكمل الخطوتين الأولى والثانية واختر حركة صالحة.");
    if (!selectedPart) return setMessage("اختر صورة الجزء في الخطوة الثالثة.");
    if (hasExistingRig && !replaceConfirmed) return setMessage("أكد استبدال الهيكل الحالي قبل الحفظ.");
    if (projectilePlant && (!Number.isFinite(Number(muzzleX)) || !Number.isFinite(Number(muzzleY)))) return setMessage("حدد نقطة إطلاق المقذوف.");
    setBusy(true);
    setMessage("");
    try {
      if (!preview.rig) throw new Error(preview.error || "أكمل الإعدادات قبل الحفظ.");
      const form = new FormData();
      form.set("id", asset.id);
      form.set("type", asset.type);
      form.set("name", asset.name || asset.id);
      form.set("rows", String(asset.rows || 1));
      form.set("columns", String(asset.columns || 1));
      form.set("frameCount", String(asset.frameCount || (asset.rows || 1) * (asset.columns || 1)));
      form.set("replace", "true");
      form.set("flipX", String(Boolean(asset.flipX)));
      form.set("rigProfile", JSON.stringify(preview.rig));
      const response = await fetch("/api/studio/assets", { method: "POST", body: form, credentials: "same-origin" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حفظ ملف الحركة.");
      onSaved?.(data.asset);
      setReplaceConfirmed(false);
      setMessage("تم الحفظ كمسودة في Studio. اختبر الحركة قبل نشر الأصل.");
    } catch (error) {
      setMessage(error.message || "تعذر حفظ الحركة.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="studio-detail-panel fx-kit-importer" data-testid="fx-kit-profile-importer" dir="rtl">
    <header className="fx-kit-intro">
      <div>
        <span className="fx-kit-eyebrow">أداة إعداد الحركة</span>
        <h2>استيراد حركة من FX Studio</h2>
        <p>اتبع الخطوات بالترتيب. في النهاية ستشاهد حركة الجزء داخل محرك اللعبة، ثم تحفظها كمسودة على هذا الأصل.</p>
      </div>
      <span className="fx-kit-target">{asset.name || asset.id}</span>
    </header>

    <ol className="fx-kit-steps">
      <li className={profilesFile ? "is-complete" : "is-current"}>
        <span className="fx-kit-step-number">1</span>
        <div className="fx-kit-step-content">
          <h3>ارفع ملف الحركات</h3>
          <p>اختر ملف <code>fx_profiles.json</code> الذي صدرته من FX Studio. يحتوي هذا الملف على إعدادات الحركات.</p>
          <label className="fx-kit-file-control">ملف FX Studio
            <input type="file" accept=".json,application/json" onChange={(event) => loadProfiles(event.target.files?.[0])} />
          </label>
          {profilesFile && <small className="fx-kit-success">تم اختيار: {profilesFile.name}</small>}
        </div>
      </li>

      <li className={sourceProfile ? "is-complete" : profilesFile ? "is-current" : ""}>
        <span className="fx-kit-step-number">2</span>
        <div className="fx-kit-step-content">
          <h3>اختر الحركة التي تريد استيرادها</h3>
          <p>قد يحتوي الملف على عدة إعدادات. اختر المجموعة المناسبة لهذا الوحش أو النبات.</p>
          <label>مجموعة الحركة
            <select value={profileId} onChange={(event) => setProfileId(event.target.value)} disabled={!profileIds.length}>
              {!profileIds.length && <option value="">ارفع الملف أولاً</option>}
              {profileIds.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
        </div>
      </li>

      <li className={selectedPart ? "is-complete" : sourceProfile ? "is-current" : ""}>
        <span className="fx-kit-step-number">3</span>
        <div className="fx-kit-step-content">
          <h3>اربط صورة الجزء المتحرك</h3>
          <p>اختر صورة مسجلة مسبقاً في مكتبة Studio. هذه هي الصورة التي سيحرّكها الهيكل المستورد.</p>
          <label>صورة الجزء
            <select value={partAssetId} onChange={(event) => setPartAssetId(event.target.value)}>
              <option value="">اختر صورة من مكتبة Studio</option>
              {candidates.map((item) => <option key={item.id} value={item.id}>{item.name || item.id} · {item.id}</option>)}
            </select>
          </label>
          {!candidates.length && <small>لا توجد صور أخرى متاحة. أضف صورة جزء مستقلة إلى مكتبة Studio أولاً.</small>}
        </div>
      </li>
    </ol>

    <details className="fx-kit-advanced">
      <summary><span>إعدادات إضافية</span><small>افتحها فقط إذا احتجت إلى ضبط أبعاد الصورة أو تفاصيل الهجوم</small></summary>
      <div className="fx-kit-advanced-grid">
        <label>عرض إطار الصورة (px)<input type="number" min="1" max="4096" value={width} onChange={(event) => setWidth(event.target.value)} /></label>
        <label>ارتفاع إطار الصورة (px)<input type="number" min="1" max="4096" value={height} onChange={(event) => setHeight(event.target.value)} /></label>
        <label>رقم الإطار داخل الصورة<input type="number" min="0" max={Math.max(0, Number(selectedPart?.frameCount || 1) - 1)} value={frame} onChange={(event) => setFrame(event.target.value)} /></label>
        <label>أسلوب حركة الهجوم<select value={attackPreset} onChange={(event) => setAttackPreset(event.target.value)}>{ATTACK_OPTIONS.map((preset) => <option key={preset} value={preset}>{preset}</option>)}</select></label>
        {projectilePlant && <>
          <label>موضع إطلاق المقذوف أفقي (X)<input type="number" min="0" max={Number(width) || 4096} value={muzzleX} onChange={(event) => setMuzzleX(event.target.value)} /></label>
          <label>موضع إطلاق المقذوف عمودي (Y)<input type="number" min="0" max={Number(height) || 4096} value={muzzleY} onChange={(event) => setMuzzleY(event.target.value)} /></label>
        </>}
      </div>
      <p>اترك القيم الافتراضية إذا لم تكن متأكداً منها. هذه الإعدادات متقدمة ولا تحتاج إلى تغيير في الاستخدام المعتاد.</p>
    </details>

    <section className="fx-kit-preview-section" aria-live="polite">
      <div className="fx-kit-section-heading">
        <span className="fx-kit-step-number">4</span>
        <div><h3>عاين الحركة قبل الحفظ</h3><p>هذه هي المعاينة الوحيدة. اختر الحركة وشغّلها أو أوقفها وتأكد من النتيجة.</p></div>
      </div>
      {preview.error && <p className="studio-message" role="alert">{preview.error}</p>}
      {readyToPreview ? <>
        <div className="fx-kit-rig-summary">
          <span>{preview.rig.bones.length} عظام</span>
          <span>{preview.rig.attachments.length} نقاط تثبيت</span>
          <span>{preview.rig.clips.length} حركات جاهزة</span>
        </div>
        <FxKitLivePreview rig={preview.rig} asset={selectedPart} />
      </> : <div className="fx-kit-preview-empty"><b>المعاينة ستظهر هنا</b><span>أكمل الخطوات 1 و2 و3 لاشتقاق الهيكل وتشغيل الحركة.</span></div>}
    </section>

    <section className="fx-kit-save-section">
      <div className="fx-kit-section-heading">
        <span className="fx-kit-step-number">5</span>
        <div><h3>احفظ الحركة على الأصل</h3><p>الحفظ ينشئ مسودة في Studio ولا ينشر الأصل تلقائياً.</p></div>
      </div>
      {hasExistingRig && <label className="fx-kit-replace-confirm"><input type="checkbox" checked={replaceConfirmed} onChange={(event) => setReplaceConfirmed(event.target.checked)} /> أفهم أن الحفظ سيستبدل الهيكل المحفوظ حالياً لهذا الأصل.</label>}
      <button className="fx-kit-save-button" type="button" disabled={busy || !readyToPreview || (hasExistingRig && !replaceConfirmed)} onClick={saveProfile}>
        {busy ? "جارٍ الحفظ…" : "حفظ الحركة كمسودة"}
      </button>
      {message && <p className="studio-message" role="status">{message}</p>}
    </section>
  </section>;
}
