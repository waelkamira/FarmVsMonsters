"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import StudioAssetThumbnail from "../../components/StudioAssetThumbnail.jsx";
import {MONSTER_EVENT_IDS,getFirstEnabledProjectileAttackId} from "../../../game/studio/monsterEventRuntime.mjs";
import {createMonsterBattleEvents} from "../../../game/studio/monsterBattleEvents.mjs";
import {listEffects} from "../../../game/vfx/effects/effectLibrary.mjs";
import soundAssets from "../../../game/data/sound-assets.json" with { type: "json" };
import effectSoundAssets from "../../../game/data/effect-sound-assets.json" with { type: "json" };

const EVENT_LABELS={
 spawn:"الظهور",idle:"الخمول",walk:"المشي",run:"الركض",jump:"القفز",land:"الهبوط",
 attack:"الهجوم", "projectile-impact":"اصطدام القذيفة",hurt:"الإصابة","hurt-heavy":"إصابة قوية",
 death:"الموت",explosion:"الانفجار","status-burn":"الحرق","status-freeze":"التجمّد",
 "status-poison":"التسمّم","status-electric-shock":"الصعق الكهربائي","status-stun-stars":"الذهول"
};
const MOTION_STATES=["idle","walk","run","jump","attack","hurt","hit","death","spawn","land","burn","freeze","poison","electric-shock","stun-stars","explosion"];
const EFFECTS=listEffects({appliesTo:"monster"});
const BUILTIN_SOUNDS=[
 ...soundAssets.assets.map(item=>({...item,label:item.sourceName||item.key})),
 ...effectSoundAssets.assets.map(item=>({...item,label:item.label||item.key}))
];
const emptyEvent=()=>({enabled:true,steps:[]});
const newStep=(kind,eventId)=>({
 id:"step-"+Math.random().toString(36).slice(2,9),atMs:0,kind,
 ...(kind==="motion"?{state:eventId.startsWith("status-")?eventId.slice(7):eventId==="hurt-heavy"?"hurt":MOTION_STATES.includes(eventId)?eventId:"idle"}:{}),
 ...(kind==="fx"?{effectId:"burn",scale:1,alpha:1,rotation:0,intensity:1,speed:1,durationMs:650,offset:{x:0,y:0}}:{}),
 ...(kind==="sound"?{sounds:[{key:"sfx-monster-hit",weight:1,probability:1,volume:.8,rate:1}],cooldownMs:300,priority:5,loop:false}:{}),
 ...(kind==="projectile"?{attackId:"primary"}:{})
});
const slug=value=>String(value||"").toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48);

export default function MonsterBehaviorEditor({value,onChange,audioAssets=[],projectileAssets=[],customMotionStates=[],onAudioUploaded,onProjectileUploaded,onAttackModeChange,previewSrc="",busy=false,unifiedAttacks=null,showAttackConfig=true,showProjectileUpload=true}){
 const [eventId,setEventId]=useState("attack");
 const [uploadId,setUploadId]=useState("");
 const [uploadName,setUploadName]=useState("");
 const [uploadFile,setUploadFile]=useState(null);
 const [message,setMessage]=useState("");
 const [uploading,setUploading]=useState(false);
 const [uploadProjectileId,setUploadProjectileId]=useState("");
 const [uploadProjectileName,setUploadProjectileName]=useState("");
 const [uploadProjectileFile,setUploadProjectileFile]=useState(null);
 const [uploadingProjectile,setUploadingProjectile]=useState(false);
 const [soundSearch,setSoundSearch]=useState("");
 const [soundCategory,setSoundCategory]=useState("all");
 const [effectSearch,setEffectSearch]=useState("");
 const [effectCategory,setEffectCategory]=useState("all");
 const audioRef=useRef(null);
 const previewAdapterRef=useRef(null);
 const previewMonsterRef=useRef({alive:true});
 const previewAudioRef=useRef(null);
 const [previewRunKey,setPreviewRunKey]=useState(0);
 const [previewMotion,setPreviewMotion]=useState("idle");
 const [previewEffects,setPreviewEffects]=useState([]);
 const [previewProjectile,setPreviewProjectile]=useState(false);
 const [previewPlaying,setPreviewPlaying]=useState(false);
 useEffect(()=>()=>{audioRef.current?.pause();audioRef.current=null;previewAudioRef.current?.pause();previewAudioRef.current=null;previewAdapterRef.current?.dispose();},[]);
 const behavior=value&&typeof value==="object"?value:{version:2,attacks:[],events:{}};
 const events=behavior.events||{};
 const motionStateOptions=useMemo(()=>[...new Set([...MOTION_STATES,...customMotionStates.map(state=>state.id)])],[customMotionStates]);
 const motionStateLabels=useMemo(()=>Object.fromEntries(customMotionStates.map(state=>[state.id,state.label])),[customMotionStates]);
 const current=events[eventId]||emptyEvent();
 const attacks=Array.isArray(behavior.attacks)?behavior.attacks:[];
 const soundOptions=useMemo(()=>[
  ...BUILTIN_SOUNDS,
  ...audioAssets.filter(asset=>asset?.type==="audio"&&asset.status!=="archived").map(asset=>({
   key:"studio-monster-sound-"+asset.id,
   path:asset.previewUrl||asset.path,
   assetId:asset.id,
   sourcePack:asset.category||"أصوات مرفوعة",
   label:asset.name||asset.id
  }))
 ],[audioAssets]);
 const soundCategories=useMemo(()=>[...new Set(soundOptions.map(item=>item.sourcePack||item.category||"أصوات أخرى"))],[soundOptions]);
 const filteredSoundOptions=useMemo(()=>soundOptions.filter(item=>(soundCategory==="all"||(item.sourcePack||item.category||"أصوات أخرى")===soundCategory)&&(item.label+" "+item.key).toLowerCase().includes(soundSearch.toLowerCase())),[soundOptions,soundSearch,soundCategory]);
 const effectCategories=useMemo(()=>[...new Set(EFFECTS.map(item=>item.category).filter(Boolean))],[]);
 const filteredEffects=useMemo(()=>EFFECTS.filter(item=>(effectCategory==="all"||item.category===effectCategory)&&(item.nameAr+" "+item.id+" "+item.category).toLowerCase().includes(effectSearch.toLowerCase())),[effectCategory,effectSearch]);
 useEffect(()=>{
  if(!previewRunKey)return undefined;
  const monster=previewMonsterRef.current;
  monster.alive=true;
  setPreviewMotion("idle");setPreviewEffects([]);setPreviewProjectile(false);setPreviewPlaying(true);
  const adapter=createMonsterBattleEvents({host:{
   setMotion:(_monster,action)=>{setPreviewMotion(action.state);return true;},
   playEffect:(action)=>{setPreviewEffects(items=>[...items.slice(-5),{id:action.id,effectId:action.effectId||action.channel,channel:action.channel,scale:action.scale||1,alpha:action.alpha??1,rotation:action.rotation||0}]);return true;},
   playSound:(key,options={})=>{
    const asset=soundOptions.find(item=>item.key===key);
    const path=options.path||asset?.path;
    if(!path)return false;
    try{previewAudioRef.current?.pause();const audio=new Audio(path);audio.volume=Math.max(0,Math.min(1,Number(options.volume)||0));audio.playbackRate=Math.max(.5,Math.min(2,Number(options.rate)||1));audio.loop=Boolean(options.loop);previewAudioRef.current=audio;audio.play().catch(()=>setMessage("تعذر تشغيل صوت المعاينة."));return true;}catch{return false;}
   },
   spawnProjectile:()=>{setPreviewProjectile(true);return true;}
  }});
  previewAdapterRef.current=adapter;
  adapter.attach(monster,behavior);
  adapter.emit(monster,eventId);
  let frame=0,last=0,stopTimer=0;
  const tick=now=>{if(!last)last=now;adapter.update(Math.min(50,now-last));last=now;frame=requestAnimationFrame(tick);};
  frame=requestAnimationFrame(tick);
  const duration=Math.max(500,...(current.steps||[]).map(step=>Number(step.atMs)||0))+500;
  stopTimer=window.setTimeout(()=>{setPreviewPlaying(false);cancelAnimationFrame(frame);adapter.dispose();previewAdapterRef.current=null;previewAudioRef.current?.pause();previewAudioRef.current=null;setPreviewProjectile(false);setPreviewEffects([]);setPreviewMotion("idle");},duration);
  return()=>{cancelAnimationFrame(frame);window.clearTimeout(stopTimer);adapter.dispose();previewAdapterRef.current=null;previewAudioRef.current?.pause();previewAudioRef.current=null;};
 },[previewRunKey,behavior,eventId,current.steps,soundOptions]);
 function update(next){onChange({...behavior,version:2,...next});}
 function updateEvent(patch){update({events:{...events,[eventId]:{...current,...patch}}});}
 function updateStep(index,patch){const steps=current.steps.map((step,i)=>i===index?{...step,...patch}:step);updateEvent({steps});}function updateFxSource(index,source){const steps=current.steps.map((step,i)=>{if(i!==index)return step;const next={...step};if(source==="channel"){delete next.effectId;next.channel="hit";}else{delete next.channel;next.effectId="burn";}return next;});updateEvent({steps});}
 function removeStep(index){updateEvent({steps:current.steps.filter((_,i)=>i!==index)});}
 function createStep(kind){
  const step=newStep(kind,eventId);
  if(kind==="projectile"){
   const attackId=getFirstEnabledProjectileAttackId(attacks);
   if(!attackId){setMessage("أنشئ هجوماً مقذوفاً مفعّلاً أولاً.");return null;}
   step.attackId=attackId;
  }
  return step;
 }
 function addStep(kind){const step=createStep(kind);if(!step)return;updateEvent({steps:[...current.steps,step].sort((a,b)=>a.atMs-b.atMs)});}
 function addAttack(){const id="attack-"+(attacks.length+1);update({attacks:[...attacks,{id,label:"هجوم جديد",kind:"melee",enabled:true,cooldownMs:1800,damageMultiplier:1,projectile:null}]});}
 function updateAttack(index,patch){
  const previous=attacks[index],nextAttacks=attacks.map((attack,i)=>i===index?{...attack,...patch}:attack);
  if(patch.id&&previous?.id&&patch.id!==previous.id){
   const nextEvents=Object.fromEntries(Object.entries(events).map(([key,event])=>[key,{...event,steps:(event.steps||[]).map(step=>step.attackId===previous.id?{...step,attackId:patch.id}:step)}]));
   update({attacks:nextAttacks,events:nextEvents});
  }else update({attacks:nextAttacks});
  if(patch.kind==="projectile")onAttackModeChange?.("projectile");
  if(patch.kind==="melee"&&!nextAttacks.some(item=>item.kind==="projectile"&&item.enabled!==false))onAttackModeChange?.("melee");
 }
 function removeAttack(index){
  const removed=attacks[index]?.id;
  const nextEvents=Object.fromEntries(Object.entries(events).map(([key,event])=>[key,{...event,steps:(event.steps||[]).filter(step=>step.kind!=="projectile"||step.attackId!==removed)}]));
  update({attacks:attacks.filter((_,i)=>i!==index),events:nextEvents});
 }
 function chooseProjectile(index,assetId){
  const attack=attacks[index],projectile={...(attack.projectile||{})};
  if(!assetId){delete projectile.assetId;delete projectile.path;delete projectile.key;updateAttack(index,{projectile});return;}
  const asset=projectileAssets.find(item=>item.id===assetId);
  if(!asset)return;
  updateAttack(index,{kind:"projectile",projectile:{...projectile,assetId:asset.id,path:asset.path,key:"studio-monster-projectile-"+asset.id}});
  onAttackModeChange?.("projectile");
 }
 function updateSound(index,soundIndex,patch){
  const step=current.steps[index],sounds=[...(step.sounds||[])];
  sounds[soundIndex]={...sounds[soundIndex],...patch};
  updateStep(index,{sounds});
 }
 function chooseSound(index,soundIndex,key){
  const option=soundOptions.find(item=>item.key===key);
  if(!option)return;
  updateSound(index,soundIndex,{key:option.key,path:option.path,assetId:option.assetId||null});
 }
 function previewSound(path){
  if(!path)return;
  try{audioRef.current?.pause();const audio=new Audio(path);audio.volume=.85;audioRef.current=audio;audio.play().catch(()=>setMessage("تعذر تشغيل معاينة الصوت في المتصفح."));}
  catch{setMessage("تعذر تشغيل معاينة الصوت.");}
 }
 async function uploadProjectile(){
  if(!uploadProjectileFile){setMessage("اختر صورة قذيفة أولاً.");return;}
  const id=slug(uploadProjectileId||uploadProjectileFile.name.replace(/\\.[^.]+$/,""));
  if(!id){setMessage("أدخل معرّفاً صالحاً للقذيفة.");return;}
  if(!["image/png","image/webp"].includes(uploadProjectileFile.type)){setMessage("القذيفة يجب أن تكون PNG أو WebP ثابتة.");return;}
  const form=new FormData();form.set("type","monsterProjectile");form.set("id",id);form.set("name",uploadProjectileName||uploadProjectileFile.name);form.set("rows","1");form.set("columns","1");form.set("frameCount","1");form.set("replace","false");form.set("file",uploadProjectileFile);
  setUploadingProjectile(true);setMessage("جارٍ رفع القذيفة إلى المكتبة…");
  try{
   const response=await fetch("/api/studio/assets",{method:"POST",credentials:"same-origin",body:form});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر رفع القذيفة.");
   setMessage("تمت إضافة القذيفة إلى مكتبة القذائف.");
   setUploadProjectileFile(null);setUploadProjectileId("");setUploadProjectileName("");onProjectileUploaded?.(id);
  }catch(error){setMessage(error.message||"تعذر رفع القذيفة.");}
  finally{setUploadingProjectile(false);}
 }
 async function uploadAudio(){
  if(!uploadFile){setMessage("اختر ملفاً صوتياً أولاً.");return;}
  const id=slug(uploadId||uploadFile.name.replace(/\.[^.]+$/,""));
  if(!id){setMessage("أدخل معرّفاً صالحاً للصوت.");return;}
  if(!["audio/mpeg","audio/wav","audio/ogg","audio/mp4"].includes(uploadFile.type)){setMessage("الصيغ المدعومة: MP3 وWAV وOGG وM4A.");return;}
  const form=new FormData();form.set("type","audio");form.set("id",id);form.set("name",uploadName||uploadFile.name);form.set("rows","1");form.set("columns","1");form.set("frameCount","1");form.set("replace","false");form.set("file",uploadFile);
  setUploading(true);setMessage("جارٍ رفع الصوت إلى مكتبة الاستديو…");
  try{
   const response=await fetch("/api/studio/assets",{method:"POST",credentials:"same-origin",body:form});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر رفع الصوت.");
   setMessage("تمت إضافة الصوت إلى المكتبة. يمكنك اختياره في أي حدث.");
   setUploadFile(null);setUploadId("");setUploadName("");onAudioUploaded?.(id);
  }catch(error){setMessage(error.message||"تعذر رفع الصوت.");}
  finally{setUploading(false);}
 }
 return <section className="single-card monster-behavior-editor">
  <div className="single-section-head"><div><small>MONSTER EVENT ENGINE · SCHEMA V2</small><h3>السلوك والأحداث المتزامنة</h3></div><span>نفس جدول الأحداث للمحاكاة والمعركة</span></div>
  <p className="single-note">كل خطوة مرتبطة بحدث فعلي في محرك الأحداث المشترك مع BattleScene. معاينة التوقيت تستخدم محرك الجدولة نفسه؛ النتيجة النهائية تحتاج اختباراً داخل ساحة المعركة.</p>
  <div className="monster-event-preview">
   <div className={"monster-event-preview-stage motion-"+previewMotion}>
    {previewSrc?<img src={previewSrc} alt="معاينة الوحش أثناء الحدث"/>:<span>ارفع الصورة الأساسية لعرض الوحش هنا</span>}
    {previewEffects.map(effect=><i key={effect.id} className="monster-preview-fx" style={{opacity:effect.alpha,transform:"scale("+effect.scale+") rotate("+effect.rotation+"deg)"}}>{EFFECTS.find(item=>item.id===effect.effectId)?.nameAr||({fire:"وميض الإطلاق",impact:"اصطدام",trail:"أثر القذيفة",hit:"إصابة",death:"الموت",dust:"الغبار",smoke:"الدخان"}[effect.channel]||"FX Studio")}</i>)}
    {previewProjectile&&<b className="monster-preview-projectile" aria-label="قذيفة"/>}
   </div>
   <div className="monster-event-preview-actions">
    <button type="button" onClick={()=>setPreviewRunKey(key=>key+1)} disabled={busy||!current.steps.length}>▶ تشغيل {EVENT_LABELS[eventId]||eventId}</button>
    <button type="button" onClick={()=>{setPreviewRunKey(0);setPreviewPlaying(false);previewAudioRef.current?.pause();setPreviewProjectile(false);setPreviewEffects([]);setPreviewMotion("idle");}}>إيقاف وإعادة ضبط</button>
    <span>{previewPlaying?"تعمل المعاينة…":"المعاينة متوقفة"}</span>
   </div>
  </div>
  {showAttackConfig&&(  <div className="monster-attack-list">
   <div className="monster-event-toolbar"><b>الهجمات المعرفة</b><button type="button" onClick={addAttack} disabled={attacks.length>=8}>＋ إضافة هجوم</button></div>
   {attacks.map((attack,index)=><div className="monster-attack-row" key={attack.id||index}>
    <label>المعرّف<input value={attack.id||""} onChange={e=>updateAttack(index,{id:slug(e.target.value)})}/></label>
    <label>الاسم<input value={attack.label||""} onChange={e=>updateAttack(index,{label:e.target.value})}/></label>
    <label>النوع<select value={attack.kind||"melee"} onChange={e=>updateAttack(index,{kind:e.target.value,projectile:e.target.value==="projectile"?(attack.projectile||{}):null})}><option value="melee">قريب</option><option value="projectile">قذيفة</option></select></label>
    <label>فترة التكرار ms<input type="number" min="250" max="30000" value={attack.cooldownMs||1800} onChange={e=>updateAttack(index,{cooldownMs:Number(e.target.value)})}/></label>
    <button type="button" className="monster-remove-step" onClick={()=>removeAttack(index)}>حذف</button>
    {attack.kind==="projectile"&&<div className="monster-attack-projectile">
     {["speed","range","sizePercent","collisionRadius","curveX","curveY","launchOffsetX","launchOffsetY","targetOffsetX","targetOffsetY"].map(field=><label key={field}>{field}<input type="number" value={attack.projectile?.[field]??({speed:460,range:500,sizePercent:100,collisionRadius:22,curveX:0,curveY:110,launchOffsetX:0,launchOffsetY:0,targetOffsetX:0,targetOffsetY:0}[field])} onChange={e=>updateAttack(index,{projectile:{...(attack.projectile||{}),[field]:Number(e.target.value)}})}/></label>)}
     <label>مسار القذيفة<select value={attack.projectile?.trajectoryType||"straight"} onChange={e=>updateAttack(index,{projectile:{...(attack.projectile||{}),trajectoryType:e.target.value}})}><option value="straight">مستقيم</option><option value="arc">قوسي</option><option value="sine">موجي</option><option value="bezier">Bezier</option></select></label>
     <label>قذيفة هذا الهجوم<select value={attack.projectile?.assetId||""} onChange={e=>chooseProjectile(index,e.target.value)}><option value="">استخدم القذيفة الأساسية</option>{projectileAssets.filter(item=>item.status!=="archived").map(item=><option key={item.id} value={item.id}>{item.name||item.id}</option>)}</select></label>
     {attack.projectile?.assetId&&<><small>القذيفة المختارة: {projectileAssets.find(item=>item.id===attack.projectile.assetId)?.name||attack.projectile.assetId}</small>{projectileAssets.find(item=>item.id===attack.projectile.assetId)?.previewUrl&&<StudioAssetThumbnail asset={projectileAssets.find(item=>item.id===attack.projectile.assetId)} src={projectileAssets.find(item=>item.id===attack.projectile.assetId).previewUrl} alt="معاينة قذيفة الهجوم" className="single-projectile-thumb"/>}</>}
    </div>}
   </div>)}
  </div>)}
  <div className="monster-event-toolbar"><label>الحدث<select value={eventId} onChange={e=>setEventId(e.target.value)}>{MONSTER_EVENT_IDS.map(id=><option key={id} value={id}>{EVENT_LABELS[id]||id}</option>)}</select></label><label className="monster-event-enabled"><input type="checkbox" checked={current.enabled!==false} onChange={e=>updateEvent({enabled:e.target.checked})}/> تفعيل الحدث</label></div>
  <div className="monster-timeline">
   <div className="monster-timeline-head"><b>خط زمني: {EVENT_LABELS[eventId]||eventId}</b><span>{current.steps.length} خطوة</span></div>
   {current.steps.length===0&&<p className="single-note">لا توجد خطوات لهذا الحدث. أضف حركة أو مؤثراً أو صوتاً أو إطلاق قذيفة.</p>}
   {[...current.steps].sort((a,b)=>a.atMs-b.atMs).map((step,index)=>{
    const originalIndex=current.steps.indexOf(step);
    return <article className="monster-timeline-step" key={step.id||originalIndex}>
     <div className="monster-step-heading"><b>{index+1}. {step.kind==="motion"?"حركة":step.kind==="fx"?"مؤثر بصري":step.kind==="sound"?"صوت":"قذيفة"}</b><button type="button" className="monster-remove-step" onClick={()=>removeStep(originalIndex)}>حذف الخطوة</button></div>
     <div className="monster-step-fields">
      <label>التوقيت (ms)<input type="number" min="0" max="10000" step="10" value={step.atMs||0} onChange={e=>updateStep(originalIndex,{atMs:Number(e.target.value)})}/></label>
      <label>نوع الإجراء<select value={step.kind} onChange={e=>{const base=createStep(e.target.value);if(!base)return;updateStep(originalIndex,{...base,id:step.id,atMs:step.atMs||0});}}><option value="motion">حركة</option><option value="fx">مؤثر بصري</option><option value="sound">صوت</option><option value="projectile">قذيفة</option></select></label>
      {step.kind==="motion"&&<><label>الحالة<select value={step.state||"idle"} onChange={e=>updateStep(originalIndex,{state:e.target.value})}>{motionStateOptions.map(state=><option key={state} value={state}>{motionStateLabels[state]||EVENT_LABELS[state]||state}</option>)}</select></label><label>المدة ms<input type="number" min="80" max="10000" value={step.durationMs||900} onChange={e=>updateStep(originalIndex,{durationMs:Number(e.target.value)})}/></label></>}
      {step.kind==="fx"&&<>
       <label>مصدر المؤثر<select value={step.channel?"channel":"library"} onChange={e=>updateFxSource(originalIndex,e.target.value)}><option value="library">مكتبة المؤثرات</option><option value="channel">ملف FX Studio المرتبط بالوحش</option></select></label>{step.channel?<label>قناة FX Studio<select value={step.channel} onChange={e=>updateStep(originalIndex,{channel:e.target.value})}><option value="fire">وميض الإطلاق</option><option value="impact">اصطدام القذيفة</option><option value="trail">أثر القذيفة</option><option value="hit">الإصابة</option><option value="death">الموت</option><option value="dust">الغبار</option><option value="smoke">الدخان</option></select></label>:<><label>بحث المؤثر<input value={effectSearch} onChange={e=>setEffectSearch(e.target.value)} placeholder="ابحث باسم المؤثر أو نوعه"/></label><label>تصنيف المؤثر<select value={effectCategory} onChange={e=>setEffectCategory(e.target.value)}><option value="all">كل التصنيفات</option>{effectCategories.map(category=><option key={category} value={category}>{category}</option>)}</select></label><label>المؤثر<select value={step.effectId||"burn"} onChange={e=>updateStep(originalIndex,{effectId:e.target.value})}>{filteredEffects.map(effect=><option key={effect.id} value={effect.id}>{effect.nameAr} · {effect.category}</option>)}</select></label></>}
       <label>الحجم<input type="number" min=".05" max="6" step=".05" value={step.scale??1} onChange={e=>updateStep(originalIndex,{scale:Number(e.target.value)})}/></label>
       <label>الشفافية<input type="number" min="0" max="1" step=".05" value={step.alpha??1} onChange={e=>updateStep(originalIndex,{alpha:Number(e.target.value)})}/></label>
       <label>الدوران<input type="number" min="-360" max="360" value={step.rotation||0} onChange={e=>updateStep(originalIndex,{rotation:Number(e.target.value)})}/></label>
       <label>الشدة<input type="number" min="0.1" max="3" step="0.1" value={step.intensity??1} onChange={e=>updateStep(originalIndex,{intensity:Number(e.target.value)})}/></label>
       <label>سرعة المؤثر<input type="number" min="0.1" max="5" step="0.1" value={step.speed??1} onChange={e=>updateStep(originalIndex,{speed:Number(e.target.value)})}/></label>
       <label>مدة المؤثر ms<input type="number" min="20" max="10000" value={step.durationMs||650} onChange={e=>updateStep(originalIndex,{durationMs:Number(e.target.value)})}/></label>
       <label>إزاحة X<input type="number" value={step.offset?.x||0} onChange={e=>updateStep(originalIndex,{offset:{...(step.offset||{}),x:Number(e.target.value)}})}/></label>
       <label>إزاحة Y<input type="number" value={step.offset?.y||0} onChange={e=>updateStep(originalIndex,{offset:{...(step.offset||{}),y:Number(e.target.value)}})}/></label>
      </>}
      {step.kind==="sound"&&<div className="monster-sound-steps">
       <label>بحث مكتبة الأصوات<input value={soundSearch} onChange={e=>setSoundSearch(e.target.value)} placeholder="ابحث باسم الصوت أو معرّفه"/></label>
       <label>تصنيف الصوت<select value={soundCategory} onChange={e=>setSoundCategory(e.target.value)}><option value="all">كل التصنيفات</option>{soundCategories.map(category=><option key={category} value={category}>{category}</option>)}</select></label>
       {(step.sounds||[]).map((sound,soundIndex)=>{const option=soundOptions.find(item=>item.key===sound.key);return <div className="monster-sound-row" key={soundIndex}>
        <label>الصوت<select value={sound.key} onChange={e=>chooseSound(originalIndex,soundIndex,e.target.value)}>{filteredSoundOptions.map(item=><option key={item.key} value={item.key}>{item.label} · {item.key}</option>)}</select></label>
        <button type="button" onClick={()=>previewSound(option?.path||sound.path)}>استماع</button>
        <label>الاحتمال<input type="number" min="0" max="1" step=".05" value={sound.probability??1} onChange={e=>updateSound(originalIndex,soundIndex,{probability:Number(e.target.value)})}/></label>
        <label>الوزن<input type="number" min=".01" max="100" step=".1" value={sound.weight??1} onChange={e=>updateSound(originalIndex,soundIndex,{weight:Number(e.target.value)})}/></label>
        <label>الصوت Volume<input type="number" min="0" max="1" step=".05" value={sound.volume??1} onChange={e=>updateSound(originalIndex,soundIndex,{volume:Number(e.target.value)})}/></label>
        <label>Pitch<input type="number" min=".5" max="2" step=".05" value={sound.rate??1} onChange={e=>updateSound(originalIndex,soundIndex,{rate:Number(e.target.value)})}/></label>
       </div>})}
       <button type="button" onClick={()=>updateStep(originalIndex,{sounds:[...(step.sounds||[]),{key:"sfx-monster-hit",weight:1,probability:1,volume:.8,rate:1}]})} disabled={(step.sounds||[]).length>=6}>＋ صوت بديل</button>
       <div className="monster-step-fields"><label>Cooldown ms<input type="number" min="0" max="10000" value={step.cooldownMs||0} onChange={e=>updateStep(originalIndex,{cooldownMs:Number(e.target.value)})}/></label><label>الأولوية<input type="number" min="0" max="10" value={step.priority??5} onChange={e=>updateStep(originalIndex,{priority:Number(e.target.value)})}/></label><label>مدة الصوت ms<input type="number" min="20" max="10000" value={step.durationMs||1000} onChange={e=>updateStep(originalIndex,{durationMs:Number(e.target.value)})}/></label><label className="monster-event-enabled"><input type="checkbox" checked={Boolean(step.loop)} onChange={e=>updateStep(originalIndex,{loop:e.target.checked})}/> تكرار Loop</label></div>
      </div>}
      {step.kind==="projectile"&&<label>الهجوم المرتبط<select value={step.attackId||""} onChange={e=>updateStep(originalIndex,{attackId:e.target.value})}>{attacks.filter(attack=>attack.kind==="projectile"&&attack.enabled!==false).map(attack=><option key={attack.id} value={attack.id}>{attack.label||attack.id}</option>)}{!attacks.some(attack=>attack.id===step.attackId&&attack.kind==="projectile"&&attack.enabled!==false)&&<option value={step.attackId||""} disabled>حدد هجوماً مقذوفاً مفعّلاً</option>}</select></label>}
     </div>
    </article>
   })}
  </div>
  <div className="monster-add-actions">{["motion","fx","sound","projectile"].map(kind=><button type="button" key={kind} onClick={()=>addStep(kind)} disabled={busy}>{kind==="motion"?"＋ حركة":kind==="fx"?"＋ مؤثر":kind==="sound"?"＋ صوت":"＋ قذيفة"}</button>)}</div>
  <div className="monster-audio-upload">
   <b>إضافة صوت إلى مكتبة الاستديو</b>
   <div className="monster-step-fields"><label>معرّف الصوت<input value={uploadId} onChange={e=>setUploadId(e.target.value)} placeholder="ogre-growl"/></label><label>اسم الصوت<input value={uploadName} onChange={e=>setUploadName(e.target.value)} placeholder="زئير الغول"/></label><label>ملف صوتي<input type="file" accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4" onChange={e=>setUploadFile(e.target.files?.[0]||null)}/></label></div>
   <button type="button" onClick={uploadAudio} disabled={uploading||!uploadFile||busy}>{uploading?"جارٍ الرفع…":"رفع الصوت إلى المكتبة"}</button>
   {showProjectileUpload&&<>
   <div className="monster-step-fields"><label>معرّف القذيفة<input value={uploadProjectileId} onChange={e=>setUploadProjectileId(e.target.value)} placeholder="fire-orb"/></label><label>اسم القذيفة<input value={uploadProjectileName} onChange={e=>setUploadProjectileName(e.target.value)} placeholder="كرة نارية"/></label><label>صورة القذيفة<input type="file" accept="image/png,image/webp" onChange={e=>setUploadProjectileFile(e.target.files?.[0]||null)}/></label></div>
   <button type="button" onClick={uploadProjectile} disabled={uploadingProjectile||!uploadProjectileFile||busy}>{uploadingProjectile?"جارٍ الرفع…":"رفع القذيفة إلى المكتبة"}</button>
   </>}
   {message&&<p className="single-note" role="status">{message}</p>}
  </div>
 </section>;
}
