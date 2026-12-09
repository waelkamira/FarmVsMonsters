"use client";
import {createMonsterStatusEffectProfile,MONSTER_STATUS_EFFECT_DEFINITIONS} from "../../../game/studio/monsterStatusEffects.mjs";
const BASIC_STATES=[{id:"idle",label:"الخمول"},{id:"walk",label:"المشي"},{id:"run",label:"الركض"},{id:"jump",label:"القفز"},{id:"attack",label:"الهجوم"},{id:"hit",label:"الإصابة"},{id:"death",label:"الموت"}];
export function MonsterStatusEffectButtons({previewMode,selectedId,selectedState,animationNames=[],onSelectEffect,onSelectState}) {
 const labels={idle:"الخمول",walk:"المشي",run:"الركض",attack:"الهجوم",hurt:"الإصابة",hit:"الإصابة",death:"الموت",spawn:"الظهور",victory:"النصر"};
 const states=animationNames.length?animationNames.map(id=>({id,label:labels[id]||id})):BASIC_STATES;
 return <div className="single-preview-control-groups">
  <div className="monster-status-effect-list sim-preview-controls" role="group" aria-label="حركات الوحش">
   {states.map(state=><button type="button" key={state.id} className={previewMode==="state"&&selectedState===state.id?"active":""} aria-pressed={previewMode==="state"&&selectedState===state.id} onClick={()=>onSelectState(state.id)} title={state.label}><span>{state.label}</span></button>)}
  </div>
  <details className="single-settings-details single-preview-effects">
   <summary>معاينة التأثيرات</summary>
   <div className="monster-status-effect-list sim-preview-controls" role="group" aria-label="تأثيرات الوحش">
    {MONSTER_STATUS_EFFECT_DEFINITIONS.map(item=><button type="button" key={item.id} className={previewMode==="effect"&&selectedId===item.id?"active":""} aria-pressed={previewMode==="effect"&&selectedId===item.id} onClick={()=>onSelectEffect(item.id)} title={item.label}><span>{item.label}</span></button>)}
   </div>
  </details>
 </div>;
}
export default function MonsterStatusEffectsEditor({value,selectedId,onChange,onPreview,disabled=false,previewMode="state",stateControls}) {
 const profile=createMonsterStatusEffectProfile(value),selected=MONSTER_STATUS_EFFECT_DEFINITIONS.find(item=>item.id===selectedId)||MONSTER_STATUS_EFFECT_DEFINITIONS[0],config=profile.effects[selected.id],visual=config.visual;
 const update=(field,next)=>{const item={...config,[field]:next};onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:item}}));onPreview?.(selected.id,item);};
 const updateVisual=(field,next)=>{const item={...config,visual:{...visual,[field]:next}};onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:item}}));onPreview?.(selected.id,item);};
 return <details className="single-settings-details single-status-settings">
  <summary>إعدادات حالات وتأثيرات الوحش</summary>
  <section className="single-card monster-status-effects">
  <div className="single-section-head"><div><small>LIVE PREVIEW SETTINGS</small><h3>إعدادات العنصر المحدد</h3></div><span>30 خياراً في أسفل المعاينة</span></div>
  <p className="single-note">اضغط أي زر لتشغيل الحركة أو التأثير فوراً على صورة الوحش. تظهر إعدادات العنصر المحدد وحده، وتنعكس تعديلات أشرطة السحب مباشرة على المعاينة.</p>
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
    <label>مدة التأثير (ms)<b>{config.durationMs===0?"دائم":config.durationMs}</b><input type="range" min="0" max="30000" step="50" value={Math.min(30000,config.durationMs)} disabled={disabled} onChange={e=>update("durationMs",Number(e.target.value))}/></label>
    <label>الضرر الفوري<b>{config.instantDamage}</b><input type="range" min="0" max="250" step="1" value={Math.min(250,config.instantDamage)} disabled={disabled} onChange={e=>update("instantDamage",Number(e.target.value))}/></label>
    <label>الضرر المستمر / ثانية<b>{config.damagePerSecond}</b><input type="range" min="0" max="100" step="1" value={Math.min(100,config.damagePerSecond)} disabled={disabled} onChange={e=>update("damagePerSecond",Number(e.target.value))}/></label>
    <label>الحد الأقصى لتراكم التأثير<b>{config.maxStacks}</b><input type="range" min="1" max="5" step="1" value={config.maxStacks} disabled={disabled} onChange={e=>update("maxStacks",Number(e.target.value))}/></label>
    <label>مضاعف سرعة الحركة<b>{config.movementMultiplier.toFixed(2)}</b><input type="range" min="0" max="2" step=".05" value={config.movementMultiplier} disabled={disabled} onChange={e=>update("movementMultiplier",Number(e.target.value))}/></label>
    <label>مضاعف سرعة الهجوم<b>{config.attackMultiplier.toFixed(2)}</b><input type="range" min="0" max="2" step=".05" value={config.attackMultiplier} disabled={disabled} onChange={e=>update("attackMultiplier",Number(e.target.value))}/></label>
    <label>مضاعف حجم الوحش<b>{config.scaleMultiplier.toFixed(2)}</b><input type="range" min=".1" max="2" step=".05" value={config.scaleMultiplier} disabled={disabled} onChange={e=>update("scaleMultiplier",Number(e.target.value))}/></label>
    <label>مسافة الدفع للخلف<b>{config.knockbackDistance}</b><input type="range" min="0" max="700" step="5" value={config.knockbackDistance} disabled={disabled} onChange={e=>update("knockbackDistance",Number(e.target.value))}/></label>
    <label>اتجاه الدفع<select value={config.knockbackDirection} disabled={disabled} onChange={e=>update("knockbackDirection",Number(e.target.value))}><option value="1">بعيداً عن النبات</option><option value="-1">نحو النبات</option></select></label>
    <label>قوة السحب المغناطيسي<b>{config.pullStrength}</b><input type="range" min="0" max="30" step="1" value={config.pullStrength} disabled={disabled} onChange={e=>update("pullStrength",Number(e.target.value))}/></label>
    <label>ارتفاع الارتداد<b>{config.verticalImpulse}</b><input type="range" min="0" max="220" step="5" value={config.verticalImpulse} disabled={disabled} onChange={e=>update("verticalImpulse",Number(e.target.value))}/></label>
    <label>مسافة الغرق البصري<b>{config.sinkDistance}</b><input type="range" min="0" max="70" step="1" value={config.sinkDistance} disabled={disabled} onChange={e=>update("sinkDistance",Number(e.target.value))}/></label>
    <label>أولوية العرض عند تداخل الحالات<b>{config.priority}</b><input type="range" min="0" max="200" step="5" value={config.priority} disabled={disabled} onChange={e=>update("priority",Number(e.target.value))}/></label>
   </div>
   {selected.id==="freeze"&&<div className="single-grid">
    <label>عدد الضربات اللازمة للتجمّد الكامل<b>{config.cumulativeHits}</b><input type="range" min="1" max="10" step="1" value={config.cumulativeHits} disabled={disabled} onChange={e=>update("cumulativeHits",Number(e.target.value))}/></label>
    <label>مدة التجمّد الكامل (ms)<b>{config.fullHoldMs}</b><input type="range" min="0" max="10000" step="100" value={config.fullHoldMs} disabled={disabled} onChange={e=>update("fullHoldMs",Number(e.target.value))}/></label>
    <label>فاصل استعادة الحركة (ms)<b>{config.recoveryIntervalMs}</b><input type="range" min="100" max="2000" step="50" value={config.recoveryIntervalMs} disabled={disabled} onChange={e=>update("recoveryIntervalMs",Number(e.target.value))}/></label>
   </div>}
   <div className="monster-status-flags">
    <label><input type="checkbox" checked={config.stunned} disabled={disabled} onChange={e=>update("stunned",e.target.checked)}/> شلل الحركة والهجوم</label>
    <label><input type="checkbox" checked={config.charmed} disabled={disabled} onChange={e=>update("charmed",e.target.checked)}/> تنويم وتحويل الوحش لمهاجمة الوحوش الأخرى</label>
    <label><input type="checkbox" checked={config.ignoreArmor} disabled={disabled} onChange={e=>update("ignoreArmor",e.target.checked)}/> تجاهل الدرع</label>
   </div>
   <small>المدة صفر تعني استمرار الحالة حتى موت الوحش أو نهاية المعركة. تكرار التأثير يزيد الضرر المستمر حتى حد التراكم المحدد. التأثيرات الافتراضية تُطبق تلقائياً على الوحش عند إصابته؛ أزرار التأثيرات في المعاينة لا تحفظ حالة لعب جديدة.</small>
  </div>:stateControls}
  </section>
 </details>;
}
