"use client";
import { useMemo, useState } from "react";
import EffectPicker from "./EffectPicker.jsx";
import PhaserInteractionPreview from "./PhaserInteractionPreview.jsx";
import { DEFAULT_PROJECTILE_IMPACT_ANCHOR } from "../../game/studio/projectileImpactAnchor.mjs";
import { DEFAULT_EFFECT_ANCHOR } from "../../game/vfx/effects/effectAnchors.mjs";
import { getEffect } from "../../game/vfx/effects/effectLibrary.mjs";

function ImpactAnchorEditor({ attacker, target, projectile, direction, playing, resetToken, isProjectileAttack, scaleAssetId, scaleValue, scaleStatus, onAssetUpdated }) {
  const availableEffects = useMemo(() => {
    const ids = [...(attacker?.effects || []).filter((id) => getEffect(id)?.trigger === "hit"), ...(target?.effects || []).filter((id) => getEffect(id)?.trigger === "damaged")];
    return [...new Set(ids)].map((id) => getEffect(id)).filter(Boolean);
  }, [attacker?.effects, target?.effects]);
  const [activeEffectId, setActiveEffectId] = useState(() => availableEffects[0]?.id || "electric-shock");
  const effectId = availableEffects.some((effect) => effect.id === activeEffectId) ? activeEffectId : availableEffects[0]?.id || "electric-shock";
  const [effectAnchors, setEffectAnchors] = useState(() => ({ ...(target?.effectAnchors || {}) }));
  const effectAnchor = effectAnchors[effectId] || { ...DEFAULT_EFFECT_ANCHOR };
  const [projectileAnchor, setProjectileAnchor] = useState(() => target?.projectileImpactAnchor || { ...DEFAULT_PROJECTILE_IMPACT_ANCHOR });
  const [anchorMode, setAnchorMode] = useState(isProjectileAttack ? "projectile" : "effect");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const initialScale = Math.max(1, Math.min(10, Number(scaleValue) || 1));
  const [previewScale, setPreviewScale] = useState(initialScale);
  const [savedScale, setSavedScale] = useState(initialScale);
  const [scaleSaving, setScaleSaving] = useState(false);
  const [scaleMessage, setScaleMessage] = useState("");

  async function saveCharacterScale(value = previewScale) {
    const nextScale = Math.round(Math.max(1, Math.min(10, Number(value) || 1)) * 10) / 10;
    if (Math.abs(nextScale - savedScale) < 0.001) return;
    setScaleSaving(true); setScaleMessage("");
    try {
      const response = await fetch("/api/studio/assets", { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ id: scaleAssetId, operation: "set-character-scale", scale: nextScale }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حفظ حجم الشخصية.");
      setSavedScale(nextScale);
      onAssetUpdated?.(data.asset);
      setScaleMessage(data.message || `تم حفظ حجم الشخصية ${nextScale.toFixed(1)}×.`);
    } catch (error) { setScaleMessage(error.message || "تعذر حفظ حجم الشخصية."); }
    finally { setScaleSaving(false); }
  }

  async function saveAnchor() {
    setSaving(true); setMessage("");
    try {
      const body = anchorMode === "projectile"
        ? { id: target.id, operation: "set-projectile-impact-anchor", projectileImpactAnchor: projectileAnchor }
        : { id: target.id, operation: "set-effect-anchors", effectAnchors: { ...(target.effectAnchors || {}), ...effectAnchors, [effectId]: effectAnchor } };
      const response = await fetch("/api/studio/assets", { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حفظ موضع الارتكاز.");
      onAssetUpdated?.(data.asset);
      setMessage(data.message || (anchorMode === "projectile" ? "تم حفظ نقطة وصول المقذوف على " + (target.name || target.id) : "تم حفظ موضع ظهور التأثير على " + (target.name || target.id)));
    } catch (error) { setMessage(error.message || "تعذر الحفظ."); }
    finally { setSaving(false); }
  }

  return <div className="studio-phaser-interaction-card">
    <div className="studio-anchor-mode-controls">
      {isProjectileAttack && <button type="button" className={anchorMode === "projectile" ? "active" : ""} onClick={() => setAnchorMode("projectile")}>نقطة وصول المقذوف</button>}
      <button type="button" className={anchorMode === "effect" ? "active" : ""} onClick={() => setAnchorMode("effect")}>موضع ظهور التأثير</button>
      {anchorMode === "effect" && <label>التأثير
        <select value={effectId} onChange={(event) => setActiveEffectId(event.target.value)}>
          {(availableEffects.length ? availableEffects : [{ id: "electric-shock", name: "صدمة كهربائية" }]).map((effect) => <option key={effect.id} value={effect.id}>{effect.name || effect.id}</option>)}
        </select>
      </label>}
    </div>
    <PhaserInteractionPreview attacker={attacker} defender={target} projectile={projectile} direction={direction} playing={playing} resetToken={resetToken} anchorMode={anchorMode} projectileImpactAnchor={projectileAnchor} effectAnchorId={effectId} effectAnchor={effectAnchor} scaleAssetId={scaleAssetId} previewScale={previewScale} onProjectileImpactAnchorChange={setProjectileAnchor} onEffectAnchorChange={(anchor) => setEffectAnchors((current) => ({ ...current, [effectId]: anchor }))} showImpactAnchor={anchorMode === "projectile" && isProjectileAttack} showEffectAnchor={anchorMode === "effect"} />
    <div className="studio-character-scale-control" dir="rtl">
      <div className="studio-character-scale-heading"><label htmlFor="studio-character-preview-scale">تكبير الشخصية المحددة داخل المعاينة</label><output htmlFor="studio-character-preview-scale">{Number.isInteger(previewScale) ? `${previewScale}×` : `${previewScale.toFixed(1)}×`}</output></div>
      <input id="studio-character-preview-scale" type="range" min="1" max="10" step="0.1" value={previewScale} list="studio-character-scale-ticks" aria-label="حجم الشخصية من الحجم الطبيعي حتى عشرة أضعاف" disabled={scaleSaving || scaleStatus === "archived"} onChange={(event) => setPreviewScale(Number(event.target.value))} onPointerUp={() => saveCharacterScale(previewScale)} onKeyUp={() => saveCharacterScale(previewScale)} onBlur={() => saveCharacterScale(previewScale)} />
      <datalist id="studio-character-scale-ticks">{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1} label={String(index + 1)} />)}</datalist>
      <div className="studio-character-scale-ticks" aria-hidden="true">{Array.from({ length: 10 }, (_, index) => <span key={index + 1}>{index + 1}</span>)}</div>
      <small>1× الحجم الطبيعي · 10× عشرة أضعاف. تُحفظ القيمة في بيانات الأصل وتُطبّق على حجمه الفعلي في المعركة بعد نشره.</small>
      {scaleMessage && <small role="status">{scaleMessage}</small>}
    </div>
    <div className="studio-hit-anchor-controls"><p>{anchorMode === "projectile" ? "اسحب العلامة على جسم الهدف لتحديد موضع وصول المقذوف؛ هذه النقطة مستقلة عن مؤثرات الإصابة." : "اسحب العلامة لتحديد موضع ظهور التأثير المحدد. لكل تأثير موضع مستقل عن نقطة وصول المقذوف."}</p><button type="button" disabled={saving || target.status === "archived"} onClick={saveAnchor}>{saving ? "جارٍ الحفظ…" : anchorMode === "projectile" ? "حفظ نقطة وصول المقذوف" : "حفظ موضع ظهور التأثير"}</button>{message && <small role="status">{message}</small>}</div>
  </div>;
}

/** Lightweight, asset-driven interaction preview shell for Studio asset details. */
export default function InteractionWorkbench({ asset, assets, onAssetUpdated }) {
  const oppositeType = asset.type === "plant" ? "monster" : "plant";
  const candidates = useMemo(() => (assets || []).filter((item) => item.type === oppositeType && item.id !== asset.id && item.status !== "archived" && item.assetAvailability !== "awaiting-upload" && item.path), [assets, oppositeType, asset.id]);
  const [selectedId, setSelectedId] = useState(candidates[0]?.id || "");
  const [direction, setDirection] = useState(asset.type === "plant" ? "plant-attacks" : "monster-attacks");
  const [playing, setPlaying] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const selected = candidates.find((item) => item.id === selectedId) || candidates[0] || null;
  const attacker = direction === "plant-attacks" ? (asset.type === "plant" ? asset : selected) : (asset.type === "monster" ? asset : selected);
  const defender = direction === "plant-attacks" ? (asset.type === "monster" ? asset : selected) : (asset.type === "plant" ? asset : selected);
  const projectile = attacker?.type === "plant" ? attacker.combat?.projectile : null;
  const managedProjectile = projectile?.id ? (assets || []).find((item) => item.id === projectile.id) : null;
  const projectileSrc = managedProjectile?.previewUrl || managedProjectile?.path || projectile?.path || "";
  const isProjectileAttack = direction === "plant-attacks" && attacker?.type === "plant" && attacker?.combat?.mode === "projectile";
  const showProjectile = isProjectileAttack && Boolean(projectileSrc);
  const attackLabel = direction === "plant-attacks" ? "النبتة تضرب الوحش" : "الوحش يضرب النبتة";
  return <section className="studio-detail-panel studio-interaction-workbench" data-testid="interaction-workbench">
    <div className="studio-workbench-heading"><div><small>INTERACTION LAB</small><h2>مختبر التفاعلات المصغر</h2></div><span>معاينة أصلين من مكتبة Studio</span></div>
    <p className="studio-detail-muted">معاينة Phaser مصغّرة تستخدم ملفات الشخصية ومؤثرات اللعبة ومسار المقذوف المشترك مع المعركة. لا تغيّر نقاط الصحة أو تقدم الموجات.</p>
    <label className="studio-interaction-select">الطرف المقابل
      <select value={selected?.id || ""} onChange={(event) => {setSelectedId(event.target.value);setPlaying(false);}} disabled={!candidates.length}>
        {candidates.map((item) => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}
      </select>
    </label>
    <div className="studio-opponent-library" aria-label="اختيار الطرف المقابل">
      {candidates.map((item) => <button type="button" key={item.id} className={selected?.id===item.id?"selected":""} onClick={()=>{setSelectedId(item.id);setPlaying(false);}} title={item.name||item.id}>
        <span className="studio-opponent-thumb" role="img" aria-label={item.name||item.id} style={{backgroundImage:`url("${item.previewUrl||item.path}")`,backgroundSize:`${Math.max(1,Number(item.columns)||1)*100}% ${Math.max(1,Number(item.rows)||1)*100}%`}}/><span>{item.name||item.id}</span>
      </button>)}
      {!candidates.length && <p className="studio-detail-muted">لا توجد أصول {oppositeType==="monster"?"وحوش":"نباتات"} متاحة للاختيار في المكتبة.</p>}
    </div>
    <div className="studio-interaction-controls">
      <button type="button" className={direction==="plant-attacks"?"active":""} onClick={()=>{setDirection("plant-attacks");setPlaying(false);}}>النبتة تضرب الوحش</button>
      <button type="button" className={direction==="monster-attacks"?"active":""} onClick={()=>{setDirection("monster-attacks");setPlaying(false);}}>الوحش يضرب النبتة</button>
      <button type="button" disabled={!selected} onClick={()=>setPlaying((v)=>!v)}>{playing?"إيقاف الحركة":"تشغيل حركة الاختبار"}</button>
      <button type="button" disabled={!selected} onClick={()=>{setPlaying(false);setResetToken((value)=>value+1);}}>إعادة الضبط</button>
    </div>
    <div className={"studio-interaction-stage "+(playing?"playing":"")} data-direction={direction}>
      {attacker && defender ? <ImpactAnchorEditor key={defender.id} attacker={attacker} target={defender} projectile={showProjectile ? (managedProjectile || projectile) : null} direction={direction} playing={playing} resetToken={resetToken} isProjectileAttack={isProjectileAttack} scaleAssetId={asset.id} scaleValue={Number(asset.combat?.sizePercent ?? 100) / 100} scaleStatus={asset.status} onAssetUpdated={onAssetUpdated} /> : <p className="studio-detail-muted">اختر الطرف المقابل لإظهار معاينة Phaser.</p>}
    </div>
    <p className="studio-interaction-status" role="status">{selected?attackLabel:"اختر أصلًا مقابلاً لبدء المعاينة."}</p>
    {selected && attacker && defender && <div className="studio-interaction-effects"><h3>تأثيرات الهجوم والإصابة</h3><p className="studio-detail-muted">تأثيرات المهاجم التي تظهر عند إصابة الخصم، وتأثيرات الهدف عند تلقي الضرر، كلاهما من مكتبة اللعبة نفسها.</p><div className="studio-interaction-effect-editors"><section><h4>تأثيرات المهاجم: الإطلاق والإصابة</h4><EffectPicker key={"attacker-effects-" + attacker.id} asset={attacker} onSaved={onAssetUpdated} showAnchorEditor anchorTriggerFilter="fire" /></section><section><h4>تأثيرات الهدف: عند تلقي الضرر</h4><EffectPicker key={"target-effects-" + defender.id} asset={defender} onSaved={onAssetUpdated} showAnchorEditor={false} triggerFilter="damaged" /></section></div></div>}
  </section>;
}
