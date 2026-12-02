"use client";
import {useState} from "react";
import {createMonsterStatusEffectProfile,MONSTER_STATUS_EFFECT_DEFINITIONS} from "../../../game/studio/monsterStatusEffects.mjs";
const BASIC_STATES=[{id:"idle",label:"الخمول"},{id:"walk",label:"المشي"},{id:"run",label:"الركض"},{id:"jump",label:"القفز"},{id:"attack",label:"الهجوم"},{id:"hit",label:"الإصابة"},{id:"death",label:"الموت"}];
export default function MonsterStatusEffectsEditor({value,onChange,onPreview,disabled=false,previewMode="state",selectedState="idle",onSelectState,stateControls}) {
 const profile=createMonsterStatusEffectProfile(value),[selectedId,setSelectedId]=useState(MONSTER_STATUS_EFFECT_DEFINITIONS[0].id),selected=MONSTER_STATUS_EFFECT_DEFINITIONS.find(item=>item.id===selectedId)||MONSTER_STATUS_EFFECT_DEFINITIONS[0],config=profile.effects[selected.id],visual=config.visual;
 const update=(field,next)=>{const item={...config,[field]:next};onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:item}}));onPreview?.(selected.id,item);};
 const updateVisual=(field,next)=>{const item={...config,visual:{...visual,[field]:next}};onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:item}}));onPreview?.(selected.id,item);};
 return <section className="single-card monster-status-effects">
  <div className="single-section-head"><div><small>30 LIVE PREVIEW CONTROLS</small><h3>معاينة حالات الوحش وتأثيراته</h3></div><span>23 تأثيراً + 7 حالات أساسية</span></div>
  <p className="single-note">اضغط أي زر لتشغيل الحركة أو التأثير فوراً على صورة الوحش. تظهر إعدادات العنصر المحدد وحده، وتنعكس تعديلات أشرطة السحب مباشرة على المعاينة.</p>
  <div className="monster-status-effect-list" role="group" aria-label="30 حالة وتأثيراً">
   {MONSTER_STATUS_EFFECT_DEFINITIONS.map(item=><button type="button" key={item.id} className={previewMode==="effect"&&selected.id===item.id?"active":""} aria-pressed={previewMode==="effect"&&selected.id===item.id} onClick={()=>{setSelectedId(item.id);onPreview?.(item.id,profile.effects[item.id]);}}><span><b>{item.label}</b><small><code>{item.id}</code></small></span><em>تجربة</em></button>)}
   {BASIC_STATES.map(state=><button type="button" key={state.id} className={previewMode==="state"&&selectedState===state.id?"active":""} aria-pressed={previewMode==="state"&&selectedState===state.id} onClick={()=>onSelectState?.(state.id)}><span><b>{state.label}</b><small><code>{state.id}</code></small></span><em>حركة</em></button>)}
  </div>
  {previewMode==="effect"?<div className="monster-status-effect-config">
   <div className="single-section-head"><div><small>SELECTED EFFECT · LIVE SETTINGS</small><h4>إعدادات: {selected.label}</h4></div><code>{selected.id}</code></div>
   <div className="single-grid">
    <label>قوة التأثير <b>{visual.intensity.toFixed(2)}×</b><input type="range" min="0" max="3" step=".05" value={visual.intensity} disabled={disabled} onChange={e=>updateVisual("intensity",Number(e.target.value))}/></label>
    <label>حجم التأثير <b>{visual.scale.toFixed(2)}×</b><input type="range" min=".25" max="3" step=".05" value={visual.scale} disabled={disabled} onChange={e=>updateVisual("scale",Number(e.target.value))}/></label>
    <label>سرعة التأثير <b>{visual.speed.toFixed(2)}×</b><input type="range" min=".25" max="3" step=".05" value={visual.speed} disabled={disabled} onChange={e=>updateVisual("speed",Number(e.target.value))}/></label>
    <label>مدة الرسم (ms) <b>{visual.durationMs||"افتراضي"}</b><input type="range" min="0" max="5000" step="50" value={visual.durationMs} disabled={disabled} onChange={e=>updateVisual("durationMs",Number(e.target.value))}/></label>
    <label>شفافية التأثير <b>{Math.round(visual.alpha*100)}%</b><input type="range" min="0" max="1" step=".05" value={visual.alpha} disabled={disabled} onChange={e=>updateVisual("alpha",Number(e.target.value))}/></label>
    <label>الموقع الأفقي <b>{visual.offsetX}px</b><input type="range" min="-100" max="100" step="1" value={visual.offsetX} disabled={disabled} onChange={e=>updateVisual("offsetX",Number(e.target.value))}/></label>
    <label>الموقع العمودي <b>{visual.offsetY}px</b><input type="range" min="-100" max="100" step="1" value={visual.offsetY} disabled={disabled} onChange={e=>updateVisual("offsetY",Number(e.target.value))}/></label>
    <label>زاوية التأثير <b>{visual.rotation}°</b><input type="range" min="-180" max="180" step="1" value={visual.rotation} disabled={disabled} onChange={e=>updateVisual("rotation",Number(e.target.value))}/></label>
   </div>
   <div className="single-grid">
    <label>مدة التأثير (ms)<b>{config.durationMs}</b><input type="range" min="0" max="30000" step="50" value={Math.min(30000,config.durationMs)} disabled={disabled} onChange={e=>update("durationMs",Number(e.target.value))}/></label>
    <label>الضرر المستمر / ثانية<b>{config.damagePerSecond}</b><input type="range" min="0" max="100" step="1" value={Math.min(100,config.damagePerSecond)} disabled={disabled} onChange={e=>update("damagePerSecond",Number(e.target.value))}/></label>
    <label>مضاعف سرعة الحركة<b>{config.movementMultiplier.toFixed(2)}</b><input type="range" min="0" max="2" step=".05" value={config.movementMultiplier} disabled={disabled} onChange={e=>update("movementMultiplier",Number(e.target.value))}/></label>
    <label>مضاعف سرعة الهجوم<b>{config.attackMultiplier.toFixed(2)}</b><input type="range" min="0" max="2" step=".05" value={config.attackMultiplier} disabled={disabled} onChange={e=>update("attackMultiplier",Number(e.target.value))}/></label>
    <label>أولوية العرض عند تداخل الحالات<b>{config.priority}</b><input type="range" min="0" max="200" step="5" value={config.priority} disabled={disabled} onChange={e=>update("priority",Number(e.target.value))}/></label>
   </div>
   <small>التأثيرات مفعّلة افتراضياً وتُستدعى عند إصابة الوحش برمز التأثير المطابق لقذيفة النبات. الأزرار هنا للمعاينة وضبط القيم فقط.</small>
  </div>:stateControls}
 </section>;
}
