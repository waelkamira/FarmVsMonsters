"use client";
import {useEffect,useRef,useState} from "react";
import * as Phaser from "phaser";
import {PVZStatusEffects} from "../../../game/vfx/effects/PVZStatusEffects.mjs";
import {createMonsterStatusEffectProfile,MONSTER_STATUS_EFFECT_DEFINITIONS} from "../../../game/studio/monsterStatusEffects.mjs";

export default function MonsterStatusEffectsEditor({value,stateDefinitions=[],onChange,disabled=false,previewSrc=""}) {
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
  useEffect(()=>{
    const host=previewHostRef.current;
    if(!host)return;
    let active=true;
    class StatusPreviewScene extends Phaser.Scene {
      constructor(){super({key:"monster-status-effect-preview"});}
      preload(){if(previewSrc)this.load.image("monster-status-preview-monster",previewSrc);}
      create(){
        PVZStatusEffects.init(this);
        this.cameras.main.setBackgroundColor("#243322");
        this.add.rectangle(160,202,320,36,0x354c2a).setDepth(0);
        let sprite;
        if(this.textures.exists("monster-status-preview-monster")){
          sprite=this.add.image(160,184,"monster-status-preview-monster").setOrigin(.5,1).setDepth(2);
        }else{
          const g=this.add.graphics();g.fillStyle(0x79bd55,1);g.fillRoundedRect(112,60,96,124,28);g.fillStyle(0x243322,1);g.fillCircle(142,108,5);g.fillCircle(178,108,5);g.generateTexture("monster-status-preview-placeholder",96,124);g.destroy();
          sprite=this.add.image(160,184,"monster-status-preview-placeholder").setOrigin(.5,1).setDepth(2);
        }
        const frame=sprite.frame;
        const scale=Math.min(152/Math.max(1,frame.realWidth),164/Math.max(1,frame.realHeight));
        sprite.setScale(scale);
        previewFxRef.current=PVZStatusEffects.attach(this,sprite);
        if(active)setPreviewReady(value=>value+1);
      }
    }
    const game=new Phaser.Game({
      type:Phaser.CANVAS,width:320,height:220,parent:host,
      backgroundColor:"#243322",banner:false,
      audio:{noAudio:true},
      scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH},
      scene:[StatusPreviewScene]
    });
    previewGameRef.current=game;
    return()=>{
      active=false;
      previewFxRef.current?.destroy?.();
      previewFxRef.current=null;
      previewGameRef.current?.destroy(true);
      previewGameRef.current=null;
    };
  },[previewSrc]);
  useEffect(()=>{
    const fx=previewFxRef.current;
    if(!fx||!previewToken)return;
    fx.clear();
    fx.add(selected.id,{statusDurationMs:config.durationMs,visual});
  },[selected.id,previewToken,previewReady,visual.intensity,visual.scale,visual.speed,visual.durationMs,visual.alpha,visual.offsetX,visual.offsetY,visual.rotation,config.durationMs]);
  const playSelected=()=>setPreviewToken(value=>value+1);
  const update=(field,next)=>{
    onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:{...config,[field]:next}}}));
  };
  const updateVisual=(field,next)=>{
    onChange(createMonsterStatusEffectProfile({...profile,effects:{...profile.effects,[selected.id]:{...config,visual:{...visual,[field]:next}}}}));
  };
  return <section className="single-card monster-status-effects">
    <div className="single-section-head"><div><small>STEP 04 · SHARED STATUS EFFECTS</small><h3>حالات التأثير التي يستقبلها الوحش</h3></div><span>معرّف موحّد + حركة + Sprite Sheet</span></div>
    <p className="single-note">اختر التأثير الذي قد تصيبه به النباتات. يُستخدم معرّف التأثير نفسه لقراءة إعداداته، ثم يشغّل الوحش حالة الحركة المحددة. إذا كانت صورة الحالة محفوظة في قسم «صور الحالات الخاصة» فستظهر تلقائياً؛ وإلا يستخدم المحرك الحركة البرمجية والمؤثر البصري المتاح.</p>
    <div className="monster-status-effect-list" role="list" aria-label="قائمة التأثيرات">
      {MONSTER_STATUS_EFFECT_DEFINITIONS.map((item)=>{
        const setting=profile.effects[item.id];
        return <button type="button" role="listitem" key={item.id} className={selected.id===item.id?"active":""} aria-pressed={selected.id===item.id} onClick={()=>{setSelectedId(item.id);setPreviewToken(value=>value+1);}}>
          <span><b>{item.label}</b><small><code>{item.id}</code></small></span>
          <em data-enabled={setting.enabled}>{setting.enabled?"مفعّل":"متوقف"}</em>
        </button>;
      })}
    </div>
    <div className="monster-status-effect-live-preview">
      <div className="single-section-head"><div><small>LIVE EFFECT PREVIEW</small><h4>جرّب التأثير على صورة الوحش</h4></div><code>{selected.id}</code></div>
      <div ref={previewHostRef} className="monster-status-effect-preview-canvas" role="img" aria-label={"معاينة تأثير "+selected.label+" على الوحش} />
      <button type="button" className="monster-status-effect-preview-play" onClick={playSelected} disabled={!PVZStatusEffects.FX[selected.id]}>▶ تجربة التأثير مرة أخرى</button>
      <small>اضغط على أي تأثير في القائمة لتشغيله مباشرة فوق صورة الوحش. المعاينة تشغّل ملف تأثيرات الوحوش الأصلي نفسه المستخدم في المعركة.</small>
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
