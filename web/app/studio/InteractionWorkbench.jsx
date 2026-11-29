"use client";
import { useMemo, useState } from "react";
import EffectPicker from "./EffectPicker.jsx";

/** Lightweight, asset-driven interaction preview shell for Studio asset details. */
export default function InteractionWorkbench({ asset, assets, onAssetUpdated }) {
  const oppositeType = asset.type === "plant" ? "monster" : "plant";
  const candidates = useMemo(() => (assets || []).filter((item) => item.type === oppositeType && item.id !== asset.id && item.status !== "archived" && item.assetAvailability !== "awaiting-upload" && item.path), [assets, oppositeType, asset.id]);
  const [selectedId, setSelectedId] = useState(candidates[0]?.id || "");
  const [direction, setDirection] = useState(asset.type === "plant" ? "plant-attacks" : "monster-attacks");
  const [playing, setPlaying] = useState(false);
  const selected = candidates.find((item) => item.id === selectedId) || candidates[0] || null;
  const attacker = direction === "plant-attacks" ? (asset.type === "plant" ? asset : selected) : (asset.type === "monster" ? asset : selected);
  const defender = direction === "plant-attacks" ? (asset.type === "monster" ? asset : selected) : (asset.type === "plant" ? asset : selected);
  const attackLabel = direction === "plant-attacks" ? "النبتة تضرب الوحش" : "الوحش يضرب النبتة";
  return <section className="studio-detail-panel studio-interaction-workbench" data-testid="interaction-workbench">
    <div className="studio-workbench-heading"><div><small>INTERACTION LAB</small><h2>مختبر التفاعلات المصغر</h2></div><span>معاينة أصلين من مكتبة Studio</span></div>
    <p className="studio-detail-muted">اختر الطرف المقابل ثم اعرض اتجاه التفاعل. هذه معاينة تركيبية للأصول وليست تشغيل معركة Phaser كاملًا بعد.</p>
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
    </div>
    <div className={"studio-interaction-stage "+(playing?"playing":"")} data-direction={direction}>
      <div className={"studio-interaction-character attacker "+(playing?"pulse":"")}><img src={attacker?.previewUrl||attacker?.path||""} alt={attacker?.name||attacker?.id||"المهاجم"}/><b>{attacker?.name||attacker?.id||"—"}</b></div>
      <span className="studio-interaction-hit" aria-label="نقطة تصادم تجريبية">✦</span>
      <div className={"studio-interaction-character defender "+(playing?"shake":"")}><img src={defender?.previewUrl||defender?.path||""} alt={defender?.name||defender?.id||"الهدف"}/><b>{defender?.name||defender?.id||"—"}</b></div>
    </div>
    <p className="studio-interaction-status" role="status">{selected?attackLabel:"اختر أصلًا مقابلاً لبدء المعاينة."}</p>
    {selected && <div className="studio-interaction-effects"><h3>تأثيرات الطرف المقابل ونقطة ظهورها</h3><p className="studio-detail-muted">اضبط التأثيرات ومواضع ظهورها على جسم الشخصية المختارة دون مغادرة المختبر.</p><EffectPicker key={"opponent-effects-" + selected.id} asset={selected} onSaved={onAssetUpdated} /></div>}
  </section>;
}
