"use client";
import {useState} from "react";
import {createMonsterStatusEffectProfile,MONSTER_STATUS_EFFECT_DEFINITIONS} from "../../../game/studio/monsterStatusEffects.mjs";

export default function MonsterStatusEffectsEditor({value,stateDefinitions=[],stateAnimationIds=[],onChange,disabled=false}) {
  const profile=createMonsterStatusEffectProfile(value);
  const [selectedId,setSelectedId]=useState(MONSTER_STATUS_EFFECT_DEFINITIONS[0].id);
  const selected=MONSTER_STATUS_EFFECT_DEFINITIONS.find((item)=>item.id===selectedId)||MONSTER_STATUS_EFFECT_DEFINITIONS[0];
  const config=profile.effects[selected.id];
  const stateOptions=[...new Map([...MONSTER_STATUS_EFFECT_DEFINITIONS.map((item)=>({id:item.stateId,label:item.label})),...stateDefinitions].map((item)=>[item.id,item])).values()];
  const sheetIds=new Set(stateAnimationIds);
  const update=(field,next)=>{
    onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:{...config,[field]:next}}}));
  };
  return <section className="single-card monster-status-effects">
    <div className="single-section-head"><div><small>STEP 04 · SHARED STATUS EFFECTS</small><h3>حالات التأثير التي يستقبلها الوحش</h3></div><span>23 معرّفاً موحّداً للنبات والوحش</span></div>
    <p className="single-note">هذه إعدادات استقبال الحالات التي يرسلها النبات. إذا وُجد Sprite Sheet للحالة فسيُستخدم تلقائياً؛ وإذا لم يوجد فستبقى صورة الوحش الأساسية مع المؤثر البصري وتطبيق خصائص الحالة. المعرّفات والخصائص الأساسية مأخوذة من ملف monsters-effects.js.</p>
    <div className="monster-status-effect-list" role="list" aria-label="قائمة التأثيرات">
      {MONSTER_STATUS_EFFECT_DEFINITIONS.map((item)=>{
        const setting=profile.effects[item.id];
        return <button type="button" role="listitem" key={item.id} className={selected.id===item.id?"active":""} aria-pressed={selected.id===item.id} onClick={()=>setSelectedId(item.id)}>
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
          {stateOptions.map((state)=><option key={state.id} value={state.id}>{state.label} ({state.id}) — {sheetIds.has(state.id)?"Sprite Sheet موجود":"لا يوجد Sprite Sheet · الحركة الأساسية"}</option>)}
        </select>
      </label>
      <div className="single-grid">
        <label>المدة / زمن التلاشي (ms)<b>{config.durationMs===0?"دائم":config.durationMs}</b><input type="range" min="0" max="30000" step="50" value={Math.min(30000,config.durationMs)} disabled={disabled} onChange={(event)=>update("durationMs",Number(event.target.value))}/></label>
        <label>الضرر الفوري<b>{config.instantDamage}</b><input type="range" min="0" max="250" step="1" value={Math.min(250,config.instantDamage)} disabled={disabled} onChange={(event)=>update("instantDamage",Number(event.target.value))}/></label>
        <label>الضرر المستمر / ثانية<b>{config.damagePerSecond}</b><input type="range" min="0" max="100" step="1" value={Math.min(100,config.damagePerSecond)} disabled={disabled} onChange={(event)=>update("damagePerSecond",Number(event.target.value))}/></label>
        <label>مضاعف سرعة الحركة<b>{config.movementMultiplier.toFixed(2)}</b><input type="range" min="0" max="2" step=".05" value={config.movementMultiplier} disabled={disabled} onChange={(event)=>update("movementMultiplier",Number(event.target.value))}/></label>
        <label>مضاعف سرعة الهجوم<b>{config.attackMultiplier.toFixed(2)}</b><input type="range" min="0" max="2" step=".05" value={config.attackMultiplier} disabled={disabled} onChange={(event)=>update("attackMultiplier",Number(event.target.value))}/></label>
        <label>مضاعف حجم الوحش<b>{config.scaleMultiplier.toFixed(2)}</b><input type="range" min=".1" max="2" step=".05" value={config.scaleMultiplier} disabled={disabled} onChange={(event)=>update("scaleMultiplier",Number(event.target.value))}/></label>
        <label>مسافة الدفع للخلف<b>{config.knockbackDistance}</b><input type="range" min="0" max="700" step="5" value={config.knockbackDistance} disabled={disabled} onChange={(event)=>update("knockbackDistance",Number(event.target.value))}/></label>
        <label>اتجاه الدفع<select value={config.knockbackDirection} disabled={disabled} onChange={(event)=>update("knockbackDirection",Number(event.target.value))}><option value="1">بعيداً عن النبات</option><option value="-1">نحو النبات</option></select></label>
        <label>قوة السحب المغناطيسي<b>{config.pullStrength}</b><input type="range" min="0" max="30" step="1" value={config.pullStrength} disabled={disabled} onChange={(event)=>update("pullStrength",Number(event.target.value))}/></label>
        <label>ارتفاع الارتداد الآمن<b>{config.verticalImpulse}</b><input type="range" min="0" max="220" step="5" value={config.verticalImpulse} disabled={disabled} onChange={(event)=>update("verticalImpulse",Number(event.target.value))}/></label>
        <label>مسافة الغرق البصري<b>{config.sinkDistance}</b><input type="range" min="0" max="70" step="1" value={config.sinkDistance} disabled={disabled} onChange={(event)=>update("sinkDistance",Number(event.target.value))}/></label>
        <label>الأولوية عند تداخل الحالات<b>{config.priority}</b><input type="range" min="0" max="200" step="5" value={config.priority} disabled={disabled} onChange={(event)=>update("priority",Number(event.target.value))}/></label>
      </div>
      {selected.id === "freeze" && <div className="single-grid">
        <label>عدد الضربات اللازمة للتجمّد الكامل<b>{config.cumulativeHits}</b><input type="range" min="1" max="10" step="1" value={config.cumulativeHits} disabled={disabled} onChange={(event)=>update("cumulativeHits",Number(event.target.value))}/></label>
        <label>مدة التجمّد الكامل (ms)<b>{config.fullHoldMs}</b><input type="range" min="0" max="10000" step="100" value={config.fullHoldMs} disabled={disabled} onChange={(event)=>update("fullHoldMs",Number(event.target.value))}/></label>
        <label>سرعة عودة الحركة (ms)<b>{config.recoveryIntervalMs}</b><input type="range" min="100" max="2000" step="50" value={config.recoveryIntervalMs} disabled={disabled} onChange={(event)=>update("recoveryIntervalMs",Number(event.target.value))}/></label>
      </div>}
      <div className="monster-status-flags">
        <label><input type="checkbox" checked={config.stunned} disabled={disabled} onChange={(event)=>update("stunned",event.target.checked)}/> شلل كامل للحركة والهجوم</label>
        <label><input type="checkbox" checked={config.charmed} disabled={disabled} onChange={(event)=>update("charmed",event.target.checked)}/> تنويم وتحويل الوحش إلى مهاجمة الوحوش الأخرى</label>
        <label><input type="checkbox" checked={config.ignoreArmor} disabled={disabled} onChange={(event)=>update("ignoreArmor",event.target.checked)}/> تجاهل الدرع</label>
      </div>
      <small>المدة صفر تعني استمرار الحالة حتى موت الوحش أو نهاية المعركة. الدفع والسحب والارتداد العمودي مقيّدة بحدود مسار الوحش حتى لا يخرج من ساحة اللعب. عند تزامن عدة تأثيرات تُضرب مضاعفات الحركة والهجوم، وتُعرض الحالة ذات الأولوية الأعلى.</small>
    </div>
  </section>;
}
