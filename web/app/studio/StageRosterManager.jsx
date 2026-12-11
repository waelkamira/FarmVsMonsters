"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";
import { useRouter } from "next/navigation";
import "./stage-roster.css";
import { resolveSpriteThumbnailGrid, resolveThumbnailSources } from "../../game/studio/spriteSheetGrid.mjs";
import { maxWaveForStage, normalizeStageNumber, normalizeWaveNumber } from "../../game/studio/stageRosterInput.mjs";
import { mergePlantLibraryEntries } from "../../game/studio/plantIdentity.mjs";
import { addStagePlantOnce, hasStagePlant } from "../../game/studio/stagePlantRoster.mjs";
import { getStageDraftAssetsToPrepare } from "../../game/studio/stageDraftAssets.mjs";
import { reconcileUnverifiedStageSave, requestStageEncounterSave, STUDIO_WRITE_UNVERIFIED } from "../../game/studio/stageEncounterSave.mjs";

const EMPTY={version:1,stages:{"1":{monsters:[],plants:[],background:"/assets/backgrounds/farm-battlefield-clean.svg",published:false}}};
const BUILTIN_BACKGROUNDS=[{id:"farm-clean",name:"مزرعة نظيفة (SVG)",path:"/assets/backgrounds/farm-battlefield-clean.svg",builtin:true},{id:"farm",name:"المزرعة (JPEG)",path:"/assets/backgrounds/farm-battlefield.jpeg",builtin:true}];
const createDefaultStageSettings=()=>({monsters:[],plants:[],background:BUILTIN_BACKGROUNDS[0].path,published:false});
const makeKey=()=> "entry-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7);
function assetImage(asset){return asset?.previewUrl||asset?.path||"";}
function AssetImage({asset,kind,large=false}) {
 const {primarySrc,fallbackSrc}=resolveThumbnailSources({...asset,path:assetImage(asset)});
 const [imageState,setImageState]=useState({source:primarySrc,src:primarySrc,failed:false});
 const currentState=imageState.source===primarySrc?imageState:{source:primarySrc,src:primarySrc,failed:false};
 const src=currentState.src;
 const failed=currentState.failed;
 const frameCount=Math.max(1,Number(asset?.frameCount)||((Number(asset?.rows)||1)*(Number(asset?.columns)||1)));
 // Any multi-frame plant/monster artwork is a sprite sheet for thumbnail purposes,
 // even when older registry entries are missing the explicit spriteSheet flag.
 const spriteSheet=frameCount>1;
 const fallbackGrid={rows:1,columns:1};
 const {rows,columns}=resolveSpriteThumbnailGrid(
  frameCount,
  Number(asset?.rows)||fallbackGrid.rows,
  Number(asset?.columns)||fallbackGrid.columns
 );
 function handleImageError(){
  if(fallbackSrc && src!==fallbackSrc){setImageState({source:primarySrc,src:fallbackSrc,failed:false});return;}
  setImageState({source:primarySrc,src,failed:true});
 }
 const showImage=Boolean(src&&!failed);
 return <div className={"stage-roster-image"+(large?" is-large":"")}>
  {showImage?(asset?.atlasFormat&&Array.isArray(asset.atlasFrames)&&asset.atlasFrames.length>0?<StudioAssetThumbnail asset={asset} src={src} fallbackSrc={fallbackSrc} alt={asset?.name||asset?.id||"صورة الأصل"} className="stage-roster-atlas-first-frame"/>:spriteSheet?<><img className="stage-roster-image-probe" src={src} alt="" aria-hidden="true" onError={handleImageError}/><div role="img" aria-label={asset?.name||asset?.id||"صورة الأصل"} className="stage-roster-first-frame" style={{backgroundImage:"url("+JSON.stringify(src)+")",backgroundSize:(columns*100)+"% "+(rows*100)+"%",backgroundPosition:"left top"}}/></>:<img src={src} alt={asset?.name||asset?.id||"صورة الأصل"} loading="lazy" onError={handleImageError}/>):<span aria-hidden="true">{kind==="monster"?"👾":"🌱"}</span>}
 </div>;
}
export default function StageRosterManager({kind}){
 const router=useRouter();
 const isMonster=kind==="monster";
 const [stage,setStage]=useState(1),[assets,setAssets]=useState([]),[config,setConfig]=useState(EMPTY),[sha,setSha]=useState(null);
 const [selectedId,setSelectedId]=useState(""),[quantity,setQuantity]=useState(1),[wave,setWave]=useState(1);
 const [interval,setInterval]=useState(5000),[delay,setDelay]=useState(0);
 const [hp,setHp]=useState(1),[speed,setSpeed]=useState(1),[damage,setDamage]=useState(1),[attack,setAttack]=useState(1);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[message,setMessage]=useState(""),[storage,setStorage]=useState("local"),[saveState,setSaveState]=useState("saved"),[needsRemoteVerification,setNeedsRemoteVerification]=useState(false);
 const unverifiedDraft=useRef(null);
 const stageSettings=config.stages?.[String(stage)]||{};
 const entries=stageSettings[isMonster?"monsters":"plants"]||[];
 const selectedPlantAlreadyAdded=!isMonster&&hasStagePlant(entries,selectedId);
 const displayedEntries=entries.map((entry,index)=>({entry,index})).filter(({entry})=>!isMonster||Number(entry.wave||1)===wave);
 const waveEntries=entries.filter(entry=>Number(entry.wave||1)===wave);
 const waveMonsterCount=waveEntries.filter(entry=>entry.enabled!==false).reduce((sum,entry)=>sum+(Number(entry.count)||0),0);
 const selectable=useMemo(()=>{
  const available=assets.filter(a=>a.type===kind&&a.status!=="archived"&&(a.status==="published"||a.status==="testing"||(storage==="local"&&a.status==="draft")));
  if(kind==="plant")return mergePlantLibraryEntries([],available);
  return available;
 },[assets,kind,storage]);
 const assetById=useMemo(()=>new Map(selectable.map(asset=>[asset.id,asset])),[selectable]);

 const backgroundChoices=useMemo(()=>[...BUILTIN_BACKGROUNDS,...assets.filter(asset=>asset.type==="background"&&asset.status!=="archived"&&(asset.status==="published"||asset.status==="testing"||(storage==="local"&&asset.status==="draft"))).map(asset=>({id:asset.id,name:asset.name||asset.id,path:asset.path,previewUrl:asset.previewUrl,status:asset.status,asset}))],[assets,storage]);
 const selectedBackground=backgroundChoices.find(item=>item.path===(stageSettings.background||BUILTIN_BACKGROUNDS[0].path))||null;
 const load=useCallback(async()=>{
  try{
   const [a,c]=await Promise.all([
    fetch("/api/studio/assets",{cache:"no-store",credentials:"same-origin"}),
    fetch("/api/studio/stage-encounters",{cache:"no-store",credentials:"same-origin"})
   ]);
   const ad=await a.json(),cd=await c.json();
   if(!a.ok)throw Error(ad.error||"تعذر تحميل مكتبة الأصول");
   if(!c.ok)throw Error(cd.error||"تعذر تحميل إعدادات المراحل");
   const nextAssets=Array.isArray(ad.assets)?ad.assets:[];
   setAssets(nextAssets);
   setSelectedId(current=>current&&nextAssets.some(asset=>asset.type===kind&&asset.id===current)?current:(nextAssets.find(asset=>asset.type===kind&&asset.status!=="archived")?.id||""));
   const draft=unverifiedDraft.current;
   if(draft){
    const reconciled=reconcileUnverifiedStageSave(cd,draft);
    setConfig(reconciled.config);setSha(reconciled.sha);setStorage(cd.storage||ad.storage||"local");
    unverifiedDraft.current=null;setNeedsRemoteVerification(false);
    if(reconciled.matches){
     setSaveState("synced");setMessage("The remote stage settings match your submitted draft; the save is confirmed.");
    }else{
     setSaveState("pending");setMessage("Remote settings were reloaded and differ from your draft. Your draft is preserved and any retry will use the refreshed remote version.");
    }
   }else{
    setConfig(cd);setSha(cd.sha||null);setStorage(cd.storage||ad.storage||"local");setSaveState(cd.storage==="github"?"synced":"saved");setMessage("");
   }
  }catch(error){setMessage(error.message);}finally{setLoading(false);}
 },[kind]);
 useEffect(()=>{let active=true;Promise.resolve().then(()=>{if(active)load();});return()=>{active=false;};},[load]);
 function markPending(){
  setSaveState(current=>unverifiedDraft.current?"verificationRequired":"pending");
 }
 function updateDraft(update){
  setConfig(current=>{
   const next=update(current);
   if(unverifiedDraft.current)unverifiedDraft.current=next;
   return next;
  });
 }
 function updateEntries(next){
  markPending();
  updateDraft(current=>({...current,stages:{...current.stages,[String(stage)]:{...(current.stages?.[String(stage)]||createDefaultStageSettings()),[isMonster?"monsters":"plants"]:next,[isMonster?"monstersConfigured":"plantsConfigured"]:true,published:false}}}));
 }
 function add(){
  if(!selectedId)return;
  const newEntry={...(isMonster?{key:makeKey(),wave,spawnIntervalMs:interval,firstSpawnDelayMs:delay,hpMultiplier:hp,speedMultiplier:speed,damageMultiplier:damage,attackIntervalMultiplier:attack}:{visible:true,unlocked:true}),id:selectedId,count:quantity,enabled:true};
  if(!isMonster){
   markPending();
   updateDraft(current=>{
    const currentStage=current.stages?.[String(stage)]||createDefaultStageSettings();
    const currentPlants=currentStage.plants||[];
    const nextPlants=addStagePlantOnce(currentPlants,newEntry);
    if(nextPlants===currentPlants)return current;
    return {...current,stages:{...current.stages,[String(stage)]:{...currentStage,plants:nextPlants,plantsConfigured:true,published:false}}};
   });
   setMessage(selectedPlantAlreadyAdded?"هذه النبتة مضافة بالفعل إلى هذه المرحلة.":"أُضيفت النبتة مرة واحدة إلى إعدادات المرحلة "+stage+". احفظ التغييرات لتطبيقها.");
   return;
  }
  updateEntries([...entries,newEntry]);setMessage("أُضيفت مجموعة مستقلة من "+selectedId+" إلى الموجة "+wave+".");
 }
 function duplicate(index){
  const source=entries[index];if(!source)return;
  const copy={...source,...(isMonster?{key:makeKey()}:{}),count:source.count};
  updateEntries([...entries.slice(0,index+1),copy,...entries.slice(index+1)]);
  setMessage("تم نسخ المجموعة كمجموعة مستقلة.");
 }
 function patch(index,changes){updateEntries(entries.map((entry,i)=>i===index?{...entry,...changes}:entry));}
 function updateStageSettings(changes){markPending();updateDraft(current=>({...current,stages:{...current.stages,[String(stage)]:{...(current.stages?.[String(stage)]||createDefaultStageSettings()),...changes,published:false}}}));}
 function remove(index){updateEntries(entries.filter((_,i)=>i!==index));}
 async function persistConfig(){
  if(needsRemoteVerification)throw Object.assign(new Error("Reload remote stage settings before retrying this save."),{code:STUDIO_WRITE_UNVERIFIED});
  setSaveState(storage==="github"?"syncing":"pending");
  try{
   // Older UI drafts may contain the plant-only visibility flags accidentally added to monster groups.
   // Strip only these two known UI artifacts before validation; all other unknown fields remain rejected.
   // GET includes transport metadata (sha, storage, sourceBranch, localPlaytest) at the root.
   // Rebuild the persisted document explicitly so only schema fields reach the strict API validator.
   const configToSave={version:config.version,stages:Object.fromEntries(Object.entries(config.stages||{}).map(([stageId,stageConfig])=>[stageId,{
    ...stageConfig,
    monsters:(stageConfig.monsters||[]).map(({visible,unlocked,...monster})=>monster)
   }]))};
   if(configToSave!==config)setConfig(configToSave);
   const data=await requestStageEncounterSave(configToSave,sha);
   setConfig(data.config);setSha(data.sha||null);setSaveState(data.storage==="github"?"synced":"saved");
   unverifiedDraft.current=null;setNeedsRemoteVerification(false);
   return true;
  }catch(error){
   if(error.code===STUDIO_WRITE_UNVERIFIED){
    unverifiedDraft.current=config;setNeedsRemoteVerification(true);setSaveState("verificationRequired");
   }else if(error.code==="STUDIO_WRITE_CONFLICT"){
    setSaveState("failed");await load();
   }else{
    setSaveState("failed");
   }
   throw error;
  }
 }
 async function save(){
  setBusy(true);setMessage("");
  try{
   await persistConfig();
    if(storage==="github"){
     setSaveState("synced");
     setMessage("تم حفظ إعدادات المرحلة ومزامنتها بنجاح إلى فرع studio/assets. النشر للإنتاج يحتاج مراجعة منفصلة.");
     return;
    }
   const stageReferences={plants:(stageSettings.plants||[]).map(entry=>({...entry,enabled:true,visible:true})),monsters:(stageSettings.monsters||[]).map(entry=>({...entry,enabled:true}))};
   const pendingAssets=getStageDraftAssetsToPrepare(stageReferences,assets);
   const pendingBackground=assets.find(asset=>asset.type==="background"&&asset.path===(stageSettings.background||"")&&asset.status==="draft");
   if(pendingAssets.length||pendingBackground){
    setSaveState("saved");
    const names=[...pendingAssets,...(pendingBackground?[pendingBackground]:[])].map(asset=>asset.name||asset.id).join("، ");
    setMessage("حُفظت المسودة محلياً. لم تتم المزامنة بعد لأن هذه الأصول ما زالت مسودات: "+names+". جهّزها للاختبار ثم احفظ مجدداً.");
    return;
   }
   setSaveState("syncing");
   try{
    const response=await fetch("/api/studio/source-sync",{method:"POST",credentials:"same-origin"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok){
     setSaveState("saved");
     setMessage("حُفظت إعدادات المرحلة محلياً، لكن تعذرت مزامنتها إلى studio/assets: "+(data.error||"فشلت المزامنة. يمكنك إعادة المحاولة."));
     return;
    }
    setSaveState("synced");
    setMessage("تم حفظ إعدادات المرحلة "+stage+" ومزامنتها بنجاح إلى studio/assets.");
   }catch(error){
    setSaveState("saved");
    setMessage("حُفظت إعدادات المرحلة محلياً، لكن تعذرت المزامنة إلى studio/assets: "+error.message);
   }
  }catch(error){setMessage(error.message);}finally{setBusy(false);}
 }
 async function prepareStageDraftAssets(){
  if(storage!=="local")return;
  const pending=getStageDraftAssetsToPrepare(stageSettings,assets);
  for(const asset of pending){
   const response=await fetch("/api/studio/assets",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({id:asset.id,operation:"prepare-test"})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error("تعذر تجهيز «"+(asset.name||asset.id)+"» للاختبار: "+(data.error||"فشل تجهيز الأصل."));
   setAssets(current=>current.map(item=>item.id===asset.id?data.asset:item));
  }
 }
 async function testStage(){
  setBusy(true);setMessage("");
  try{
   if(isMonster&&!entries.some(entry=>entry.enabled!==false)){
    throw Error("لا يمكن اختبار المرحلة قبل إضافة مجموعة وحوش واحدة مفعّلة على الأقل.");
   }
   await persistConfig();
   await prepareStageDraftAssets();
   router.push("/stage/1/select?stage="+stage+"&studioPlaytest=1");
  }catch(error){
   setMessage("تعذر بدء الاختبار. "+error.message);
  }finally{setBusy(false);}
 }
 return <main className="stage-roster-shell" dir="rtl">
  <header className="stage-roster-head"><div><small>FARM VS MONSTERS · STUDIO</small><h1>{isMonster?"إدارة وحوش المراحل":"إدارة نباتات المراحل"}</h1><p>{isMonster?"كوّن موجات الوحوش، شاهد صورها، واضبط العدد والقوة وتوقيت الظهور لكل مرحلة.":"اختر النباتات التي ستتاح للاعب في كل مرحلة، مع معاينة صورها وإدارة عددها."}</p></div><div className="stage-roster-head-actions"><button type="button" onClick={testStage} disabled={busy||loading||needsRemoteVerification}>{busy?"جارٍ تجهيز الاختبار…":"اختبار هذه المرحلة في المعركة"}</button><Link href="/studio">العودة إلى الاستديو</Link></div></header>
  <section className="stage-roster-toolbar">
   <label>رقم المرحلة<input type="number" min="1" max="100" value={stage} onChange={e=>{const nextStage=normalizeStageNumber(e.target.value);setStage(nextStage);setWave(current=>normalizeWaveNumber(current,nextStage));}}/></label>
   {!isMonster&&<label>خلفية المرحلة<select value={stageSettings.background||BUILTIN_BACKGROUNDS[0].path} onChange={e=>updateStageSettings({background:e.target.value})}>{backgroundChoices.map(item=><option key={item.id} value={item.path}>{item.name}{item.status==="draft"?" · مسودة محلية":item.status==="testing"?" · للاختبار":""}</option>)}</select>{selectedBackground?.asset&&<small>من مكتبة Studio · {selectedBackground.status==="draft"?"مسودة محلية":selectedBackground.status==="testing"?"جاهزة للاختبار":"منشورة"}</small>}<small>يمكنك إضافة خلفيات جديدة من مكتبة الأصول في Studio، ثم اختبارها هنا.</small>{selectedBackground&&<span className="stage-roster-background-preview"><img src={selectedBackground.previewUrl||selectedBackground.path} alt={"معاينة "+selectedBackground.name} loading="lazy"/><b>{selectedBackground.name}</b></span>}</label>}
   <label>اختر {isMonster?"الوحش":"النبتة"}<select value={selectedId} onChange={e=>setSelectedId(e.target.value)}><option value="">اختر من المكتبة</option>{selectable.map(a=><option key={a.id} value={a.id} disabled={!isMonster&&hasStagePlant(entries,a.id)}>{a.name||a.id} · {a.id}{!isMonster&&hasStagePlant(entries,a.id)?" · مضافة بالفعل":""}</option>)}</select></label>
   <label>العدد<input type="number" min="1" max="500" value={quantity} onChange={e=>setQuantity(Math.max(1,Math.min(500,Math.round(Number(e.target.value)||1))))}/><small>من 1 إلى 500</small></label>
   {isMonster&&<><label>رقم الموجة<input type="number" min="1" max={stage===1?5:10} value={wave} onChange={e=>setWave(normalizeWaveNumber(e.target.value,stage))}/></label><label>الفاصل بين الوحوش (ثانية)<input type="number" min=".1" max="60" step=".1" value={interval/1000} onChange={e=>setInterval(Math.max(100,Math.round((Number(e.target.value)||.1)*1000)))}/></label><label>بدء المجموعة بعد (ثانية)<input type="number" min="0" max="120" step=".1" value={delay/1000} onChange={e=>setDelay(Math.max(0,Math.round((Number(e.target.value)||0)*1000)))}/></label></>}
   <button type="button" onClick={add} disabled={!selectedId||!selectable.some(a=>a.id===selectedId)||selectedPlantAlreadyAdded}>＋ {selectedPlantAlreadyAdded?"النبتة مضافة بالفعل":"إضافة "+(isMonster?"الوحش":"النبتة")}</button>
  </section>
  <section className="stage-roster-picker">
   <div className="stage-roster-section-title"><h2>مكتبة {isMonster?"الوحوش":"النباتات"}</h2><span>{selectable.length} أصل متاح</span></div>
   {loading?<p className="stage-roster-empty">جارٍ تحميل مكتبة الأصول…</p>:<div className="stage-roster-asset-grid">{selectable.map(asset=>{const alreadyAdded=!isMonster&&hasStagePlant(entries,asset.id);return <button type="button" key={asset.id} disabled={alreadyAdded} className={"stage-roster-asset-card"+(selectedId===asset.id?" is-selected":"")+(alreadyAdded?" is-added":"")} onClick={()=>setSelectedId(asset.id)} aria-pressed={selectedId===asset.id}><AssetImage asset={asset} kind={kind}/><b>{asset.name||asset.id}</b><small>{asset.id}</small><span>{alreadyAdded?"مضافة بالفعل لهذه المرحلة":asset.builtin?"أصل أساسي":asset.status==="published"?"منشور":asset.status==="testing"?"قيد الاختبار":"مسودة محلية"}</span></button>})}</div>}
  </section>
  {isMonster && (
   <details className="stage-roster-defaults">
    <summary>القيم الافتراضية للمجموعات الجديدة · القوة</summary>
    <section className="stage-roster-strength">
     <label>الصحة ×<input type="number" min=".1" max="10" step=".1" value={hp} onChange={e=>setHp(Number(e.target.value)||1)} /></label>
     <label>السرعة ×<input type="number" min=".1" max="5" step=".1" value={speed} onChange={e=>setSpeed(Number(e.target.value)||1)} /></label>
     <label>الضرر ×<input type="number" min=".1" max="10" step=".1" value={damage} onChange={e=>setDamage(Number(e.target.value)||1)} /></label>
     <label>فاصل الهجوم ×<input type="number" min=".1" max="10" step=".1" value={attack} onChange={e=>setAttack(Number(e.target.value)||1)} /></label>
    </section>
   </details>
  )}
  <section className="stage-roster-list">
   <div className="stage-roster-list-head"><h2>{isMonster?"مجموعات وحوش الموجة "+wave:"نباتات المرحلة "+stage}</h2><span>{isMonster?waveEntries.length+" مجموعة · "+waveMonsterCount+" وحش مفعّل":entries.length+" نوع · "+entries.reduce((sum,x)=>sum+x.count,0)+" إجمالي"}</span></div>
   {isMonster&&<div className="stage-roster-wave-tabs" role="group" aria-label="اختيار الموجة">{Array.from({length:maxWaveForStage(stage)},(_,i)=>i+1).map(number=><button type="button" key={number} className={wave===number?"is-active":""} onClick={()=>setWave(number)}>الموجة {number}<small>{entries.filter(entry=>Number(entry.wave||1)===number).length} مجموعة</small></button>)}</div>}
   {displayedEntries.length===0?<p className="stage-roster-empty">لا توجد {isMonster?"مجموعات في هذه الموجة":"نباتات"} بعد. اختر أصلاً من المكتبة وأضفه.</p>:displayedEntries.map(({entry,index})=>{const asset=assetById.get(entry.id);return <article className={!entry.enabled?"is-hidden":""} key={entry.key||entry.id+"-"+index}>
    <div className="stage-roster-asset"><AssetImage asset={asset} kind={kind}/><div><b>{asset?.name||entry.id}</b><small>{isMonster?"مجموعة مستقلة · ":""}{entry.id} · {entry.enabled===false?"معطّل":entry.visible===false?"مخفي عن اللاعب":entry.unlocked===false?"ظاهر لكنه مقفول":"مفعّل"}</small></div></div>
    <label>
     عدد الوحوش
     <input
      type="number"
      min="1"
      max="500"
      value={entry.count}
      onChange={(event) => {
       const count = Math.max(1, Math.min(500, Math.round(Number(event.target.value) || 1)));
       patch(index, { count });
      }}
     />
    </label>
    {isMonster&&<>
     <label>تبدأ بعد (ثانية)<input type="number" min="0" max="120" step=".1" value={(Number(entry.firstSpawnDelayMs)||0)/1000} onChange={e=>patch(index,{firstSpawnDelayMs:Math.max(0,Math.round((Number(e.target.value)||0)*1000))})}/></label>
     <label>الفاصل (ثانية)<input type="number" min=".1" max="60" step=".1" value={(Number(entry.spawnIntervalMs)||5000)/1000} onChange={e=>patch(index,{spawnIntervalMs:Math.max(100,Math.round((Number(e.target.value)||.1)*1000))})}/></label>
     <details className="stage-roster-advanced"><summary>إعدادات القوة المتقدمة</summary><div>
      <label>الصحة ×<input type="number" min=".1" max="10" step=".1" value={entry.hpMultiplier??1} onChange={e=>patch(index,{hpMultiplier:Number(e.target.value)||1})}/></label>
      <label>السرعة ×<input type="number" min=".1" max="5" step=".1" value={entry.speedMultiplier??1} onChange={e=>patch(index,{speedMultiplier:Number(e.target.value)||1})}/></label>
      <label>الضرر ×<input type="number" min=".1" max="10" step=".1" value={entry.damageMultiplier??1} onChange={e=>patch(index,{damageMultiplier:Number(e.target.value)||1})}/></label>
      <label>فاصل الهجوم ×<input type="number" min=".1" max="10" step=".1" value={entry.attackIntervalMultiplier??1} onChange={e=>patch(index,{attackIntervalMultiplier:Number(e.target.value)||1})}/></label>
     </div></details>
    </>}
    <div className="stage-roster-actions">
     {!isMonster&&<><button type="button" onClick={()=>patch(index,{visible:!(entry.visible!==false&&entry.enabled!==false),enabled:!(entry.visible!==false&&entry.enabled!==false)})}>{entry.visible===false||entry.enabled===false?"إظهار للاعب":"إخفاء عن اللاعب"}</button><button type="button" onClick={()=>patch(index,{unlocked:entry.unlocked===false})}>{entry.unlocked===false?"فتح النبتة للاعب":"إبقاء النبتة مقفولة"}</button></>}
     {isMonster&&<><button type="button" onClick={()=>duplicate(index)}>نسخ المجموعة</button><button type="button" onClick={()=>patch(index,{enabled:entry.enabled===false})}>{entry.enabled===false?"تفعيل المجموعة":"تعطيل المجموعة"}</button></>}
     <button type="button" className="danger" onClick={()=>remove(index)}>إزالة من إعداد المرحلة</button>
    </div>
   </article>})}
  </section>
   <footer className="stage-roster-footer"><span role="status">{({pending:"Pending local save · Not yet persisted",syncing:storage==="github"?"Syncing with Studio source branch":"Syncing to studio/assets…",saved:"Saved locally · Remote sync not confirmed",synced:storage==="github"?"Synced remotely · Pending production publication":"Synced to studio/assets",failed:"Save failed · Local draft preserved",verificationRequired:"Remote save result unverified · Reload remote settings before retrying"}[saveState]||"Save state unknown")}{message&&" · "+message}</span><div><button type="button" className="secondary" onClick={()=>{setLoading(true);load();}} disabled={busy||loading}>{needsRemoteVerification?"تحقق من الحالة البعيدة":"إعادة تحميل"}</button><button type="button" onClick={save} disabled={busy||loading||needsRemoteVerification}>{busy?"جارٍ الحفظ والمزامنة…":storage==="github"?"حفظ ومزامنة الإعدادات":"حفظ ومزامنة المسودة"}</button><Link className="stage-review-link" href={"/studio/stages/review?stage="+stage+"&kind="+kind}>مراجعة ونشر المرحلة</Link></div></footer>
   <p className="stage-roster-note">التحكم هنا خاص بالمرحلة المحددة: للنباتات يمكنك الإظهار والإخفاء والفتح والإغلاق، وللوحوش يمكنك التفعيل والتعطيل أو إزالتها من موجات المرحلة. «إزالة من إعداد المرحلة» لا تحذف الأصل من مكتبة اللعبة؛ الحذف النهائي للأصل يتم من مكتبة الأصول. إعداد المرحلة المنشور هو المرجع الحاسم، ولا تتدخل مكافآت الحملة في فتح نباتاتها.</p>
   <p className="stage-roster-note">«حفظ ومزامنة المسودة» يحفظ التعديلات محلياً ثم يزامنها تلقائياً إلى فرع studio/assets؛ إذا كانت أصول المرحلة ما تزال مسودات فستحتاج إلى تجهيزها للاختبار أولاً. «مراجعة ونشر المرحلة» تعرض مقارنة المسودة بنسخة اللاعبين. بعد تجربة المرحلة ومراجعة التقرير، ينشر زر «نشر المرحلة الآن» التعديلات مباشرة إلى main دون إنشاء طلب إصدار أو Pull Request. استخدم Studio المحلي للنشر؛ نسخة Vercel مخصصة للقراءة فقط.</p>
 </main>;
}
