"use client";
import {useState} from "react";
import {createMonsterStatusEffectProfile,MONSTER_STATUS_EFFECT_DEFINITIONS} from "../../../game/studio/monsterStatusEffects.mjs";

export default function MonsterStatusEffectsEditor({value,stateDefinitions=[],onChange,disabled=false}) {
  const profile=createMonsterStatusEffectProfile(value);
  const [selectedId,setSelectedId]=useState(MONSTER_STATUS_EFFECT_DEFINITIONS[0].id);
  const selected=MONSTER_STATUS_EFFECT_DEFINITIONS.find((item)=>item.id===selectedId)||MONSTER_STATUS_EFFECT_DEFINITIONS[0];
  const config=profile.effects[selected.id];
  const stateOptions=[...new Map([...MONSTER_STATUS_EFFECT_DEFINITIONS.map((item)=>({id:item.stateId,label:item.label})),...stateDefinitions].map((item)=>[item.id,item])).values()];
  const update=(field,next)=>{
    onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:{...config,[field]:next}}}));
  };
  return <section className="single-card monster-status-effects">
    <div className="single-section-head"><div><small>STEP 04 · SHARED STATUS EFFECTS</small><h3>حالات التأثير التي يستقبلها الوحش</h3></div><span>معرّف موحّد + حركة + Sprite Sheet</span></div>
    <p className="single-note">اختر التأثير الذي قد تصيبه به النباتات. يُستخدم معرّف التأثير نفسه لقراءة إعداداته، ثم يشغّل الوحش حالة الحركة المحددة. إذا كانت صورة الحالة محفوظة في قسم «صور الحالات الخاصة» فستظهر تلقائياً؛ وإلا يستخدم المحرك الحركة البرمجية والمؤثر البصري المتاح.</p>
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
          {stateOptions.map((state)=><option key={state.id} value={state.id}>{state.label} ({state.id})</option>)}
        </select>
      </label>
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
