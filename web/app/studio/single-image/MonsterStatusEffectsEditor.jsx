"use client";
import {useState} from "react";
import {createMonsterStatusEffectProfile,MONSTER_STATUS_EFFECT_DEFINITIONS} from "../../../game/studio/monsterStatusEffects.mjs";

export default function MonsterStatusEffectsEditor({value,stateDefinitions=[],onChange,onPreview,disabled=false}) {
  const profile=createMonsterStatusEffectProfile(value);
  const [selectedId,setSelectedId]=useState(MONSTER_STATUS_EFFECT_DEFINITIONS[0].id);
  const [previewToken,setPreviewToken]=useState(0);
  const previewHostRef=useRef(null);
  const previewGameRef=useRef(null);
  const previewFxRef=useRef(null);
  const [previewReady,setPreviewReady]=useState(0);
  const selected=MONSTER_STATUS_EFFECT_DEFINITIONS.find((item)=>item.id===selectedId)||MONSTER_STATUS_EFFECT_DEFINITIONS[0];
  const config=profile.effects[selected.id];
  const visual=config.visual;
  const stateOptions=[...new Map([...MONSTER_STATUS_EFFECT_DEFINITIONS.map((item)=>({id:item.stateId,label:item.label})),...stateDefinitions].map((item)=>[item.id,item])).values()];
  const playSelected=()=>onPreview?.(selected.id,config);
  const update=(field,next)=>{
    const nextEffect={...config,[field]:next};
    onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:nextEffect}}));
    onPreview?.(selected.id,nextEffect);
  };
  const updateVisual=(field,next)=>{
    const nextEffect={...config,visual:{...visual,[field]:next}};
    onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:nextEffect}}));
    onPreview?.(selected.id,nextEffect);
  };
  return <section className="single-card monster-status-effects">
    <div className="single-section-head"><div><small>STEP 04 · SHARED STATUS EFFECTS</small><h3>حالات التأثير التي يستقبلها الوحش</h3></div><span>معرّف موحّد + حركة + Sprite Sheet</span></div>
    <p className="single-note">اختر التأثير الذي قد تصيبه به النباتات. يُستخدم معرّف التأثير نفسه لقراءة إعداداته، ثم يشغّل الوحش حالة الحركة المحددة. إذا كانت صورة الحالة محفوظة في قسم «صور الحالات الخاصة» فستظهر تلقائياً؛ وإلا يستخدم المحرك الحركة البرمجية والمؤثر البصري المتاح.</p>
    <div className="monster-status-effect-list" role="list" aria-label="قائمة التأثيرات">
      {MONSTER_STATUS_EFFECT_DEFINITIONS.map((item)=>{
        const setting=profile.effects[item.id];
        return <button type="button" role="listitem" key={item.id} className={selected.id===item.id?"active":""} aria-pressed={selected.id===item.id} onClick={()=>{setSelectedId(item.id);onPreview?.(item.id,setting);}}>
          <span><b>{item.label}</b><small><code>{item.id}</code></small></span>
          <em data-enabled={setting.enabled}>{setting.enabled?"مفعّل":"متوقف"}</em>
        </button>;
      })}
    </div>
    <div className="monster-status-effect-config">
      <div className="single-section-head"><div><small>SELECTED EFFECT</small><h4>{selected.label}</h4></div><code>{selected.id}</code></div>
      <label className="single-state-enable"><input type="checkbox" checked={config.enabled} disabled={disabled} onChange={(event)=>update("enabled",event.target.checked)}/> تفعيل استقبال هذا التأثير على الوحش</label>
      <label>حالة الوحش المرتبطة بالتأثير
        <select value={config.stateId||""} disabled={disabled} onChange={(event)=>update("stateId",event.target.value||null)}>
          <option value="">بدون تبديل حالة الحركة</option>
          {stateOptions.map((state)=><option key={state.id} value={state.id}>{state.label} ({state.id})</option>)}
        </select>
      </label>
      <div className="single-section-head"><div><small>VISUAL TUNING</small><h4>ضبط شكل التأثير على الوحش</h4></div><code>LIVE</code></div>
      <div className="single-grid">
        <label>قوة التأثير <b>{visual.intensity.toFixed(2)}×</b><input type="range" min="0" max="3" step=".05" value={visual.intensity} disabled={disabled} onChange={(event)=>updateVisual("intensity",Number(event.target.value))}/></label>
        <label>حجم التأثير <b>{visual.scale.toFixed(2)}×</b><input type="range" min=".25" max="3" step=".05" value={visual.scale} disabled={disabled} onChange={(event)=>updateVisual("scale",Number(event.target.value))}/></label>
        <label>سرعة التأثير <b>{visual.speed.toFixed(2)}×</b><input type="range" min=".25" max="3" step=".05" value={visual.speed} disabled={disabled} onChange={(event)=>updateVisual("speed",Number(event.target.value))}/></label>
        <label>مدة الرسم (ms) <b>{visual.durationMs||"افتراضي"}</b><input type="range" min="0" max="5000" step="50" value={visual.durationMs} disabled={disabled} onChange={(event)=>updateVisual("durationMs",Number(event.target.value))}/></label>
        <label>شفافية التأثير <b>{Math.round(visual.alpha*100)}%</b><input type="range" min="0" max="1" step=".05" value={visual.alpha} disabled={disabled} onChange={(event)=>updateVisual("alpha",Number(event.target.value))}/></label>
        <label>الموقع الأفقي <b>{visual.offsetX}px</b><input type="range" min="-100" max="100" step="1" value={visual.offsetX} disabled={disabled} onChange={(event)=>updateVisual("offsetX",Number(event.target.value))}/></label>
        <label>الموقع العمودي <b>{visual.offsetY}px</b><input type="range" min="-100" max="100" step="1" value={visual.offsetY} disabled={disabled} onChange={(event)=>updateVisual("offsetY",Number(event.target.value))}/></label>
        <label>زاوية التأثير <b>{visual.rotation}°</b><input type="range" min="-180" max="180" step="1" value={visual.rotation} disabled={disabled} onChange={(event)=>updateVisual("rotation",Number(event.target.value))}/></label>
      </div>
      <div className="single-grid">
        <label>مدة التأثير (ms)<b>{config.durationMs}</b><input type="range" min="0" max="30000" step="50" value={Math.min(30000,config.durationMs)} disabled={disabled} onChange={(event)=>update("durationMs",Number(event.target.value))}/></label>
        <label>الضرر المستمر / ثانية<b>{config.damagePerSecond}</b><input type="range" min="0" max="100" step="1" value={Math.min(100,config.damagePerSecond)} disabled={disabled} onChange={(event)=>update("damagePerSecond",Number(event.target.value))}/></label>
        <label>مضاعف سرعة الحركة<b>{config.movementMultiplier.toFixed(2)}</b><input type="range" min="0" max="2" step=".05" value={config.movementMultiplier} disabled={disabled} onChange={(event)=>update("movementMultiplier",Number(event.target.value))}/></label>
        <label>مضاعف سرعة الهجوم<b>{config.attackMultiplier.toFixed(2)}</b><input type="range" min="0" max="2" step=".05" value={config.attackMultiplier} disabled={disabled} onChange={(event)=>update("attackMultiplier",Number(event.target.value))}/></label>
        <label>أولوية العرض عند تداخل الحالات<b>{config.priority}</b><input type="range" min="0" max="200" step="5" value={config.priority} disabled={disabled} onChange={(event)=>update("priority",Number(event.target.value))}/></label>
      </div>
      <small>عند تزامن عدة تأثيرات تُضرب مضاعفات الحركة والهجوم معاً، وتُعرض الحالة ذات الأولوية الأعلى. انتهاء تأثير واحد لا يلغي التأثيرات الأخرى.</small>
    </div>
  </section>;
}
