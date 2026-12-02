"use client";
import {useEffect,useRef,useState} from "react";
import {getEffect} from "../../../game/vfx/effects/effectLibrary.mjs";
import {createEffectPreview} from "../../../game/vfx/effects/effectPreview.mjs";
import {applyEffectContextModifiers} from "../../../game/vfx/effects/EffectDirector.mjs";
import {createMonsterStatusEffectProfile,MONSTER_STATUS_EFFECT_DEFINITIONS} from "../../../game/studio/monsterStatusEffects.mjs";

export default function MonsterStatusEffectsEditor({value,stateDefinitions=[],onChange,disabled=false,previewSrc=""}) {
  const profile=createMonsterStatusEffectProfile(value);
  const [selectedId,setSelectedId]=useState(MONSTER_STATUS_EFFECT_DEFINITIONS[0].id);
  const [previewToken,setPreviewToken]=useState(0);
  const canvasRef=useRef(null);
  const previewRef=useRef(null);
  const selected=MONSTER_STATUS_EFFECT_DEFINITIONS.find((item)=>item.id===selectedId)||MONSTER_STATUS_EFFECT_DEFINITIONS[0];
  const selectedEffect=getEffect(selected.visualEffectId)||getEffect(selected.stateId)||getEffect(selected.id);
  const config=profile.effects[selected.id];
  const visual=config.visual;
  const stateOptions=[...new Map([...MONSTER_STATUS_EFFECT_DEFINITIONS.map((item)=>({id:item.stateId,label:item.label})),...stateDefinitions].map((item)=>[item.id,item])).values()];
  useEffect(()=>()=>previewRef.current?.stop(),[]);
  useEffect(()=>{
    const canvas=canvasRef.current;
    if(!canvas||!selectedEffect||!previewToken)return;
    let active=true;
    const image=new Image();
    const start=()=>{
      if(!active)return;
      const targetRenderer=(ctx,cx,cy,effect,elapsed)=>{
        const naturalW=image.naturalWidth||96,naturalH=image.naturalHeight||120;
        const scale=Math.min(150/naturalW,158/naturalH,1.35);
        const width=naturalW*scale,height=naturalH*scale;
        let sx=1,sy=1,rotation=0,offsetY=0,offsetX=0,tint=null,tintAlpha=0,shake=0;
        for(const layer of effect.layers){
          const progress=(elapsed-(layer.delay||0))/(layer.life||1);
          if(layer.type==="squash"&&progress>=0&&progress<=1){const amount=layer.from?1-progress:Math.sin(Math.PI*progress);sx=1+((layer.sx||1)-1)*amount;sy=layer.from ? .2+.8*progress : 1+((layer.sy||1)-1)*amount;}
          if(layer.type==="wobble"&&progress>=0&&progress<=1)rotation=layer.amp*Math.sin(progress*Math.PI*2*layer.cycles)*(1-progress);
          if(layer.type==="hop"&&progress>=0&&progress<=1)offsetY=-layer.height*Math.sin(Math.PI*progress);
          if(layer.type==="jitter"&&progress>=0&&progress<=1)offsetX+=(Math.floor(elapsed/40)%2===0?1:-1)*layer.px*(1-progress*.5);
          if(layer.type==="shake"&&elapsed<layer.ms)shake=Math.max(shake,layer.intensity*900*(1-elapsed/layer.ms));
          if(layer.type==="tint"&&progress>=0&&progress<=1){tint=Array.isArray(layer.flickerColors)&&layer.flickerColors.length?layer.flickerColors[Math.floor(elapsed/45)%layer.flickerColors.length]:layer.color;tintAlpha=layer.fill?1:layer.flicker?(Math.floor(elapsed/45)%2?.2:.72):.75*(1-progress*.5);}
        }
        const jitter=Math.sin(elapsed*.071)*shake;
        ctx.save();ctx.translate(cx+offsetX+jitter,cy+offsetY);ctx.rotate(rotation*Math.PI/180);ctx.scale(sx,sy);
        ctx.fillStyle="rgba(0,0,0,.28)";ctx.beginPath();ctx.ellipse(0,height*.43,width*.34,5,0,0,Math.PI*2);ctx.fill();
        if(image.complete&&image.naturalWidth)ctx.drawImage(image,-width/2,-height/2,width,height);
        if(tint!==null){ctx.globalCompositeOperation="source-atop";ctx.globalAlpha=tintAlpha;ctx.fillStyle="#"+(tint>>>0).toString(16).padStart(6,"0").slice(-6);ctx.fillRect(-width/2,-height/2,width,height);}
        ctx.restore();
      };
      const previewEffect=applyEffectContextModifiers(selectedEffect,{intensity:visual.intensity,scale:visual.scale,speed:visual.speed,durationMs:visual.durationMs,alpha:visual.alpha,rotation:visual.rotation});
      const preview=createEffectPreview(canvas,previewEffect,{loop:false,targetRenderer,effectOrigin:(target)=>({x:target.width/2+visual.offsetX,y:target.height*.58+visual.offsetY})});
      previewRef.current=preview;preview.start();
    };
    if(previewSrc){image.onload=start;image.onerror=start;image.src=previewSrc;}else start();
    return()=>{active=false;previewRef.current?.stop();previewRef.current=null;image.onload=null;image.onerror=null;};
  },[selectedEffect,previewToken,previewSrc,visual.intensity,visual.scale,visual.speed,visual.durationMs,visual.alpha,visual.offsetX,visual.offsetY,visual.rotation]);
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
      <canvas ref={canvasRef} width="320" height="220" aria-label={"معاينة تأثير "+selected.label+" على الوحش"} />
      <button type="button" className="monster-status-effect-preview-play" onClick={playSelected} disabled={!selectedEffect}>▶ تجربة التأثير مرة أخرى</button>
      <small>اضغط على أي تأثير في القائمة لتشغيله مباشرة فوق صورة الوحش. المعاينة تستخدم بيانات مكتبة VFX نفسها.</small>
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
