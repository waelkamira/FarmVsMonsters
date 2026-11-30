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
      return { rig: null, error: error.message || "تعذر إنشاء معاينة الحركة." };
    }
  }, [sourceProfile, partAssetId, width, height, frame, attackPreset, projectilePlant, muzzleX, muzzleY]);
  const hasExistingRig = Boolean(asset.rigProfile);

  async function loadProfiles(file) {
    setProfilesFile(file || null);
    setProfilesData(null);
    setProfileId("");
    setMessage("");
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed.profiles !== "object" || Array.isArray(parsed.profiles) || !Object.keys(parsed.profiles).length || Object.values(parsed.profiles).some((profile) => !profile || typeof profile !== "object" || Array.isArray(profile))) {
        throw new Error("ملف JSON لا يحتوي على profiles صالح.");
      }
      setProfilesData(parsed);
      setProfileId(Object.keys(parsed.profiles)[0] || "");
      setMessage("تم تحميل " + Object.keys(parsed.profiles).length + " ملف حركة.");
    } catch (error) {
      setMessage(error.message || "تعذر قراءة ملف ملفات الحركة.");
    }
  }

  async function saveProfile() {
    if (busy) return;
    const source = profilesData?.profiles?.[profileId];
    if (!source) return setMessage("اختر ملف حركة صالحاً أولاً.");
    if (!candidates.some((item) => item.id === partAssetId)) return setMessage("اختر صورة مسجلة في مكتبة Studio لتكون جزء الهيكل.");
    if (hasExistingRig && !replaceConfirmed) return setMessage("أكد استبدال الهيكل الحالي قبل المتابعة.");
    if (projectilePlant && (!Number.isFinite(Number(muzzleX)) || !Number.isFinite(Number(muzzleY)))) return setMessage("حدد نقطة إطلاق المقذوف.");
    setBusy(true);
    setMessage("");
    try {
      if (!preview.rig) throw new Error(preview.error || "لا توجد معاينة صالحة للحفظ.");
      const rigProfile = preview.rig;
      const form = new FormData();
      form.set("id", asset.id);
      form.set("type", asset.type);
      form.set("name", asset.name || asset.id);
      form.set("rows", String(asset.rows || 1));
      form.set("columns", String(asset.columns || 1));
      form.set("frameCount", String(asset.frameCount || (asset.rows || 1) * (asset.columns || 1)));
      form.set("replace", "true");
      form.set("flipX", String(Boolean(asset.flipX)));
      form.set("rigProfile", JSON.stringify(rigProfile));
      const response = await fetch("/api/studio/assets", {
        method: "POST", body: form, credentials: "same-origin"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حفظ ملف الحركة.");
      onSaved?.(data.asset);
      setReplaceConfirmed(false);
      setMessage("تم حفظ ملف الحركة في Studio. أصبحت المراجعة مسودة جديدة وتحتاج إلى اختبار قبل النشر.");
    } catch (error) {
      setMessage(error.message || "تعذر تحويل ملف الحركة.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="studio-detail-panel fx-kit-importer" data-testid="fx-kit-profile-importer">
    <h2>استيراد الحركة من FX Studio</h2>
    <p className="studio-detail-muted">حوّل ملف fx_profiles.json إلى هيكل متوافق مع محرّك اللعبة الحالي. لا يتم استيراد Phaser 4 أو استبدال نظام المؤثرات.</p>
    <div className="studio-detail-grid">
      <label>ملف fx_profiles.json<input type="file" accept=".json,application/json" onChange={(event) => loadProfiles(event.target.files?.[0])} /></label>
      <label>ملف الحركة<select value={profileId} onChange={(event) => setProfileId(event.target.value)} disabled={!profileIds.length}>
        {profileIds.map((id) => <option key={id} value={id}>{id}</option>)}
      </select></label>
      <label>صورة جزء الهيكل<select value={partAssetId} onChange={(event) => setPartAssetId(event.target.value)}>
        <option value="">اختر أصلاً مستقلاً</option>
        {candidates.map((item) => <option key={item.id} value={item.id}>{item.name || item.id} · {item.id}</option>)}
      </select></label>
      <label>إطار الصورة<input type="number" min="0" max={Math.max(0, Number(selectedPart?.frameCount || 1) - 1)} value={frame} onChange={(event) => setFrame(event.target.value)} /></label>
      <label>عرض لوحة الحركة<input type="number" min="1" max="4096" value={width} onChange={(event) => setWidth(event.target.value)} /></label>
      <label>ارتفاع لوحة الحركة<input type="number" min="1" max="4096" value={height} onChange={(event) => setHeight(event.target.value)} /></label>
      <label>نمط الهجوم<select value={attackPreset} onChange={(event) => setAttackPreset(event.target.value)}>
        {ATTACK_OPTIONS.map((preset) => <option key={preset} value={preset}>{preset}</option>)}
      </select></label>
      {projectilePlant && <>
        <label>نقطة إطلاق المقذوف X<input type="number" min="0" max={Number(width) || 4096} value={muzzleX} onChange={(event) => setMuzzleX(event.target.value)} /></label>
        <label>نقطة إطلاق المقذوف Y<input type="number" min="0" max={Number(height) || 4096} value={muzzleY} onChange={(event) => setMuzzleY(event.target.value)} /></label>
      </>}
    </div>
    {preview.error && <p className="studio-message" role="alert">{preview.error}</p>}
    {preview.rig && selectedPart && <FxKitLivePreview key={partAssetId + ":" + JSON.stringify(preview.rig)} rig={preview.rig} asset={selectedPart} />}
    {preview.rig && <div className="studio-detail-panel" aria-live="polite">
      <h3>معاينة التحويل</h3>
      <p className="studio-detail-muted">تم إنشاء {preview.rig.bones.length} عظم و{preview.rig.attachments.length} نقطة تثبيت.</p>
      <div className="studio-detail-grid">
        {preview.rig.clips.map((clip) => <div key={clip.id}><b>{clip.name}</b><span> · {clip.durationMs} ms · {clip.tracks[0]?.keyframes.length || 0} مفاتيح</span></div>)}
      </div>
      {projectilePlant && <p className="studio-detail-muted">نقطة إطلاق المقذوف: X {muzzleX} / Y {muzzleY}</p>}
    </div>}
    {hasExistingRig && <label className="studio-detail-muted"><input type="checkbox" checked={replaceConfirmed} onChange={(event) => setReplaceConfirmed(event.target.checked)} /> استبدال الهيكل المحفوظ حالياً لهذا الأصل.</label>}
    {!candidates.length && <p className="studio-detail-muted">لا توجد صور أخرى مسجلة يمكن ربطها بهذا الهيكل. أضف صورة جزء مستقلة أولاً.</p>}
    <button type="button" disabled={busy || !profilesFile || !profileIds.length || !partAssetId || !preview.rig || (hasExistingRig && !replaceConfirmed)} onClick={saveProfile}>
      {busy ? "جارٍ التحويل والحفظ…" : "تحويل وحفظ ملف الحركة"}
    </button>
    {message && <p className="studio-detail-muted" role="status">{message}</p>}
  </section>;
}
