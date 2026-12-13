"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { buildAssetDependencyReport } from "../../../../game/studio/assetDependencies.mjs";
import { auditStudioAssetRegistry } from "../../../../game/studio/assetReadiness.mjs";
import "../../studio.css";
import EffectBadges from "../../EffectBadges.jsx";
import SpriteThumbnail from "../../../components/SpriteThumbnail.jsx";
import StudioAssetThumbnail from "../../../components/StudioAssetThumbnail.jsx";
import CharacterStateWorkbench from "../../CharacterStateWorkbench.jsx";
import CharacterAnimationStates from "../../CharacterAnimationStates.jsx";
import "./animation-states.css";
import InteractionWorkbench from "../../InteractionWorkbench.jsx";

const TYPE_LABELS = { plant: "نبات", monster: "وحش", background: "خلفية مرحلة", plantProjectile: "قذيفة نبات", monsterProjectile: "قذيفة وحش", effect: "مؤثر", item: "عنصر", audio: "صوت" };
const STATUS_LABELS = { draft: "مسودة", testing: "جاهز للاختبار", approved: "بانتظار المراجعة", published: "منشور", archived: "مؤرشف" };
const BEHAVIOR_LABELS = { projectile: "إطلاق مقذوفات", melee: "هجوم قريب", contact: "ضرر تلامسي", blocker: "حاجز دفاعي", energy: "منتج طاقة" };
function DetailRow({ label, value }) {
  if (value === undefined || value === null || value === "") return null;
  return <div className="studio-detail-row"><span>{label}</span><b>{String(value)}</b></div>;
}
export default function StudioAssetDetailsPage() {
  const { id } = useParams();
  const [assets, setAssets] = useState([]);
  const [asset, setAsset] = useState(null);
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحميل تفاصيل الأصل.");
        if (!active) return;
        const list = Array.isArray(data.assets) ? data.assets : [];
        const selected = list.find((item) => item.id === id);
        setAssets(list); setAsset(selected || null); setState(selected ? "ready" : "missing");
      } catch (loadError) {
        if (!active) return;
        setError(loadError.message); setState("error");
      }
    })();
    return () => { active = false; };
  }, [id]);
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  async function runAssetAction(operation) {
    setBusy(true);
    setActionMessage("");
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: asset.id, operation })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تنفيذ الإجراء.");
      const refreshed = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
      const refreshedData = await refreshed.json();
      if (!refreshed.ok) throw new Error(refreshedData.error || "تم تنفيذ الإجراء، لكن تعذر تحديث تفاصيل الأصل.");
      const nextAssets = Array.isArray(refreshedData.assets) ? refreshedData.assets : [];
      const nextAsset = nextAssets.find((item) => item.id === asset.id);
      setAssets(nextAssets);
      if (nextAsset) setAsset(nextAsset);
      setActionMessage(operation === "prepare-test" ? "أصبح الأصل جاهزاً للاختبار داخل اللعبة." : operation === "request-publish" ? "تم تسجيل طلب الاعتماد. لم يتم النشر للاعبين." : operation === "archive" ? "تمت أرشفة الأصل مع الاحتفاظ بملفاته." : "تمت استعادة الأصل.");
    } catch (actionError) {
      setActionMessage(actionError.message || "فشل تنفيذ الإجراء.");
    } finally {
      setBusy(false);
    }
  }
  const report = useMemo(() => asset ? buildAssetDependencyReport(assets, asset.id) : null, [assets, asset]);
  const readiness = useMemo(() => asset ? auditStudioAssetRegistry(assets).assets.find((entry) => entry.id === asset.id) : null, [assets, asset]);
  if (state === "loading") return <main className="studio-shell" dir="rtl"><section className="studio-detail-panel">جارٍ تحميل تفاصيل الأصل…</section></main>;
  if (state === "error") return <main className="studio-shell" dir="rtl"><section className="studio-detail-panel"><h1>تعذر فتح صفحة الأصل</h1><p>{error}</p><Link href="/studio">العودة إلى Studio</Link>{error.toLowerCase().includes("unauthorized") && <p>سجّل الدخول إلى Studio أولاً ثم افتح صفحة التفاصيل.</p>}</section></main>;
  if (state === "missing" || !asset) return <main className="studio-shell" dir="rtl"><section className="studio-detail-panel"><h1>الأصل غير موجود</h1><p>قد يكون قد نُقل أو أُزيل من سجل Studio.</p><Link href="/studio">العودة إلى مكتبة الأصول</Link></section></main>;
  const awaitingArtwork = asset.assetAvailability === "awaiting-upload";
  const mediaUrl = asset.previewUrl || asset.path;
  const mediaFrameCount = Math.max(1, Number(asset.frameCount) || ((Number(asset.rows) || 1) * (Number(asset.columns) || 1)));
  const mediaIsSpriteSheet = asset.type !== "audio" && asset.spriteSheet !== false && mediaFrameCount > 1;
  const combat = asset.combat || {};
  return <main className="studio-shell" dir="rtl">
    <header className="studio-head"><div><small>STUDIO · ASSET DETAILS</small><h1>{asset.name || asset.id}</h1><p>{asset.id} · {TYPE_LABELS[asset.type] || asset.type} · v{asset.revision || 1}</p></div><Link href="/studio">العودة إلى مكتبة الأصول</Link></header>
    <section className="studio-detail-hero">
      <div className="studio-detail-media">{awaitingArtwork ? <div className="studio-thumb-pending studio-detail-pending" role="img" aria-label="أيقونة التنين بانتظار رفع الرسومات"><img src="/assets/icons/dragon-boss-placeholder.svg" alt="" /><b>بانتظار رفع الرسومات</b></div> : asset.type === "audio" ? <><span className="studio-detail-audio-icon">🔊</span><audio controls preload="metadata" src={mediaUrl} /></> : (asset.atlasFormat && Array.isArray(asset.atlasFrames) && asset.atlasFrames.length > 0 ? <StudioAssetThumbnail asset={asset} src={mediaUrl} fallbackSrc={asset.previewUrl && asset.previewUrl !== asset.path ? asset.path : ""} alt={asset.name || asset.id} className="studio-detail-art" /> : <SpriteThumbnail src={mediaUrl} rows={mediaIsSpriteSheet ? asset.rows : 1} columns={mediaIsSpriteSheet ? asset.columns : 1} frameCount={mediaIsSpriteSheet ? mediaFrameCount : 1} alt={asset.name || asset.id} className="studio-detail-art" />)}</div>
      <div className="studio-detail-summary"><span className="studio-detail-status">{awaitingArtwork ? "بانتظار رفع الرسومات" : STATUS_LABELS[asset.status] || asset.status || "غير محدد"}</span><h2>معلومات الأصل</h2>
        <DetailRow label="المعرّف" value={asset.id} /><DetailRow label="النوع" value={TYPE_LABELS[asset.type] || asset.type} /><DetailRow label="اسم الملف" value={asset.filename} /><DetailRow label="مسار الملف" value={asset.path} /><DetailRow label="معاينة الصورة" value="تُعرض من الإطار الأول للملف الأصلي دون إنشاء نسخة منفصلة" /><DetailRow label="تاريخ الإنشاء" value={asset.createdAt} /><DetailRow label="آخر تعديل" value={asset.updatedAt} /><DetailRow label="تم نسخه من" value={asset.clonedFrom} />
      </div>
    </section>
    <nav className="studio-production-nav" aria-label="خطوات ورشة إنتاج الشخصية">
      {[["identity","1 · الهوية والرسومات"],["animations","2 · الحركات"],["combat","3 · القتال"],["projectiles","4 · المقذوفات والأسلحة"],["effects","5 · المؤثرات والصوت"],["anchors","6 · نقاط التثبيت"],["testing","7 · الاختبار"],["publish","8 · الحفظ والنشر"]].map(([id,label])=>(
        <a key={id} href={"#studio-"+id}>{label}</a>
      ))}
    </nav>
    {readiness && <section id="studio-testing" className="studio-detail-panel studio-readiness-panel">
      <h2>جاهزية الأصل</h2>
      <div className="studio-readiness-summary" data-readiness={readiness.readiness}>
        <b>{readiness.readiness==="ready"?"جاهز":readiness.readiness==="warning"?"يتطلب اختباراً":"غير مكتمل"}</b>
        <span>{readiness.errors.length?readiness.errors.join(" · "):readiness.warnings.length?readiness.warnings.join(" · "):"جميع متطلبات السجل مكتملة."}</span>
      </div>
    </section>}
    <section id="studio-publish" className="studio-detail-panel studio-detail-actions-panel">
      <h2>إجراءات الأصل</h2>
      <div className="studio-asset-actions">
        <Link className="studio-asset-details-link" href={"/studio?edit=" + encodeURIComponent(asset.id)}>تعديل الأصل</Link>
        {(asset.type === "plant" || asset.type === "monster") && <Link className="studio-asset-details-link" href={"/fx-studio?asset=" + encodeURIComponent(asset.id)}>فتح FX Studio الكامل لهذا الأصل</Link>}
        {awaitingArtwork && <p className="studio-detail-muted">هذا سجل إداري فقط؛ لا يوجد ملف صورة مرتبط به حتى الآن. ارفع الرسومات من شاشة تعديل الأصل قبل الاختبار أو النشر.</p>}
        {!awaitingArtwork && asset.status === "draft" && (asset.type === "plant" || asset.type === "monster" || asset.type === "background") && <button type="button" disabled={busy} onClick={() => runAssetAction("prepare-test")}>{asset.type === "monster" ? "اختبار الوحش داخل اللعبة" : asset.type === "background" ? "اختبار الخلفية في المرحلة" : "اختبار داخل اللعبة"}</button>}
        {!awaitingArtwork && asset.status === "testing" && (asset.type === "plant" || asset.type === "monster" || asset.type === "background") && <button type="button" disabled={busy} onClick={() => runAssetAction("request-publish")}>{asset.type === "monster" ? "طلب اعتماد الوحش" : asset.type === "background" ? "طلب اعتماد الخلفية" : "طلب الاعتماد للنشر"}</button>}
        {!awaitingArtwork && (asset.status === "draft" || asset.status === "testing") && <button type="button" disabled={busy} onClick={() => window.confirm("أرشفة هذا الأصل؟ ستبقى ملفاته محفوظة ويمكن استعادته.") && runAssetAction("archive")}>أرشفة</button>}
        {asset.status === "archived" && <button type="button" disabled={busy} onClick={() => runAssetAction("restore")}>استعادة</button>}
        {(asset.type === "monster" || asset.type === "plant") && <Link className="studio-asset-details-link" href={asset.type === "monster" ? "/studio/stages/monsters" : "/studio/stages/plants"}>{asset.type === "monster" ? "إدارة وحوش المراحل" : "إدارة نباتات المراحل"}</Link>}
      </div>
      {actionMessage && <p className="studio-message" role="status" aria-live="polite">{actionMessage}</p>}
    </section>
    {(asset.type === "plant" || asset.type === "monster") && <div id="studio-animations"><CharacterAnimationStates key={"animation-states-" + asset.id} asset={asset} onSaved={(updated) => updated && setAsset((current) => ({ ...current, ...updated }))} /></div>}
    {(asset.type === "plant" || asset.type === "monster") && <div id="studio-combat"><InteractionWorkbench key={"interaction-lab-" + asset.id} asset={asset} assets={assets} onAssetUpdated={(updated) => { if (!updated) return; setAssets((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item)); if (updated.id === asset.id) setAsset((current) => ({ ...current, ...updated })); }} /></div>}
    {(asset.type === "plant" || asset.type === "monster") && <div id="studio-effects"><CharacterStateWorkbench key={"character-workbench-" + asset.id} asset={asset} onSaved={(updated) => updated && setAsset((current) => ({ ...current, ...updated }))} /></div>}
    {asset.type === "monster" && asset.monsterProfile && <section id="studio-combat" className="studio-detail-panel"><h2>خصائص الوحش في المعركة</h2><div className="studio-detail-grid"><DetailRow label="نموذج السلوك" value={asset.monsterProfile.baseArchetype}/><DetailRow label="مضاعف الصحة" value={asset.monsterProfile.hpMultiplier}/><DetailRow label="مضاعف السرعة" value={asset.monsterProfile.speedMultiplier}/><DetailRow label="مضاعف الضرر" value={asset.monsterProfile.damageMultiplier}/><DetailRow label="مضاعف زمن الهجوم" value={asset.monsterProfile.attackIntervalMultiplier}/><DetailRow label="مقياس العرض" value={asset.monsterProfile.widthScale}/><DetailRow label="مقياس الارتفاع" value={asset.monsterProfile.heightScale}/><DetailRow label="وزن الظهور" value={asset.monsterProfile.spawnWeight}/><DetailRow label="أول موجة" value={asset.monsterProfile.firstWave}/></div><p className="studio-detail-muted">وزن الظهور صفر يعني أن الوحش غير مضاف إلى جدول الموجات.</p></section>}
    {asset.type === "plant" && <section id="studio-combat" className="studio-detail-panel"><h2>إعدادات النبتة داخل اللعبة</h2><div className="studio-detail-grid">
      <DetailRow label="نظام السلوك" value={BEHAVIOR_LABELS[combat.mode] || combat.mode} /><DetailRow label="حجم النبتة" value={(combat.sizePercent ?? 100) + "%"} /><DetailRow label="تكلفة الزراعة" value={combat.energyCost} /><DetailRow label="نقاط الصحة" value={combat.hp} /><DetailRow label="الضرر" value={combat.damage} /><DetailRow label="المدى" value={combat.range} /><DetailRow label="فترة التهدئة" value={combat.cooldownMs && combat.cooldownMs + " ms"} /><DetailRow label="سرعة المقذوف" value={combat.projectileSpeed} /><DetailRow label="حجم القذيفة" value={(combat.projectileSizePercent ?? 100) + "%"} /><DetailRow label="ارتفاع مسار المقذوف" value={combat.projectileHeight} /><DetailRow label="لون تأثير المقذوف" value={combat.projectileEffectColor} /><DetailRow label="دوران المقذوف" value={combat.projectileRotation && combat.projectileRotation + "°"} /><DetailRow label="صفوف Sprite Sheet" value={asset.rows} /><DetailRow label="أعمدة Sprite Sheet" value={asset.columns} />
    </div>{combat.projectile && <div className="studio-detail-related"><h3>القذيفة المرتبطة</h3><DetailRow label="معرّف القذيفة" value={combat.projectile.id} /><DetailRow label="مصدر القذيفة" value={combat.projectile.managed ? "أصل مستقل من مكتبة Studio" : "ملف مضمّن مع النبتة"} /><DetailRow label="اسم الملف" value={combat.projectile.filename} /><DetailRow label="مسار القذيفة" value={combat.projectile.path} /></div>}</section>}
    {(asset.type === "plant" || asset.type === "monster") && asset.spriteSheet && asset.animationProfile && <section className="studio-detail-panel"><h2>ملف الأنيميشن المحفوظ</h2><div className="studio-detail-grid"><div><b>الخمول</b><p>{asset.animationProfile.idle?.startFrame ?? 0}–{asset.animationProfile.idle?.endFrame ?? 0}</p><small>{asset.animationProfile.idle?.fps ?? 6} FPS · تكرار مستمر</small></div>{asset.type === "monster" && <div><b>التنقل</b><p>{asset.animationProfile.move?.startFrame ?? 0}–{asset.animationProfile.move?.endFrame ?? 0}</p><small>{asset.animationProfile.move?.fps ?? 10} FPS · تكرار مستمر</small></div>}<div><b>الهجوم</b><p>{asset.animationProfile.attack?.startFrame ?? 0}–{asset.animationProfile.attack?.endFrame ?? 0}</p><small>{asset.animationProfile.attack?.fps ?? 12} FPS · تشغيل مرة واحدة</small></div></div></section>}
    <section className="studio-detail-panel"><h2>العلاقات والتبعيات</h2>
      {report?.warnings?.length > 0 && <ul className="studio-detail-warnings">{report.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
      <div className="studio-detail-grid"><div><b>التبعيات التي يستخدمها هذا الأصل</b><p>{report?.dependencies.length || 0}</p></div><div><b>الأصول التي تعتمد عليه</b><p>{report?.dependents.length || 0}</p></div><div><b>الملفات المشتركة</b><p>{report?.sharedFiles.length || 0}</p></div><div><b>يمكن استبداله؟</b><p>{report?.canReplace ? "نعم" : "لا"}</p></div></div>
      <h3>التبعيات</h3>{report?.dependencies.length ? <ul className="studio-detail-list">{report.dependencies.map((dependency, index) => <li key={index}><b>{dependency.targetName}</b><span>{dependency.relation} · {dependency.path || "لا يوجد مسار"}</span><em>{dependency.resolved ? "تم التحقق" : "غير مكتملة"}</em></li>)}</ul> : <p className="studio-detail-muted">لا توجد تبعيات مسجلة لهذا الأصل.</p>}
      <h3>الأصول المعتمدة عليه</h3>{report?.dependents.length ? <ul className="studio-detail-list">{report.dependents.map((dependent) => <li key={dependent.assetId + ":" + dependent.relation}><b>{dependent.assetName}</b><span>{dependent.assetId} · {TYPE_LABELS[dependent.assetType] || dependent.assetType}</span><em>يعتمد على هذا الأصل</em></li>)}</ul> : <p className="studio-detail-muted">لا توجد أصول أخرى تشير إليه بمعرّف مباشر.</p>}
      {report?.sharedFiles.length > 0 && <><h3>ملفات مشتركة مع نسخ أخرى</h3><ul className="studio-detail-list">{report.sharedFiles.map((shared) => <li key={shared.path}><b>{shared.path}</b><span>{shared.usedBy.map((use) => use.assetName).join("، ")}</span><em>ملف immutable مشترك</em></li>)}</ul></>}
      <p className="studio-detail-muted">{report?.canArchive ? "لا توجد مراجع مباشرة تمنع الأرشفة، مع بقاء ضوابط حالة النشر." : "توجد مراجع أو حالة نشر تستلزم مراجعة قبل الأرشفة."}</p>
    </section>
    <section className="studio-detail-panel"><h2>سجل الإصدارات</h2>{Array.isArray(asset.versions) && asset.versions.length ? <ul className="studio-detail-list">{asset.versions.map((version) => <li key={version.versionNumber}><b>الإصدار {version.versionNumber}</b><span>{version.savedAt || "تاريخ غير متاح"} · {version.filename || version.path}</span><em>محفوظ</em></li>)}</ul> : <p className="studio-detail-muted">لا توجد إصدارات سابقة محفوظة لهذا الأصل.</p>}</section>
  </main>;
}
