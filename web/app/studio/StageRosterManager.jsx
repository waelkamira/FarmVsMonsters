"use client";
import {forwardRef,useCallback,useEffect,useImperativeHandle,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {useLocale} from "../LocaleProvider.jsx";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";
import "./stage-roster.css";
import { resolveThumbnailSources } from "../../game/studio/spriteSheetGrid.mjs";
import { maxWaveForStage, normalizeStageNumber, normalizeWaveNumber } from "../../game/studio/stageRosterInput.mjs";
import { getStageDifficultyRecipe } from "../../game/studio/stageDifficultyRecipes.mjs";
import { findStageRosterAsset } from "../../game/studio/stageRosterAssetLookup.mjs";
import { mergePlantLibraryEntries } from "../../game/studio/plantIdentity.mjs";
import { addStagePlantOnce, hasStagePlant } from "../../game/studio/stagePlantRoster.mjs";
import { getStageDraftAssetsToPrepare } from "../../game/studio/stageDraftAssets.mjs";
import { openStagePlaytestWindow } from "../../game/studio/stagePlaytestWindow.mjs";
import { reconcileUnverifiedStageSave, requestStageEncounterSave, STUDIO_WRITE_UNVERIFIED } from "../../game/studio/stageEncounterSave.mjs";

const EMPTY={version:1,schemaVersion:"1.0",stages:{"1":{monsters:[],plants:[],farmerId:null,published:false}}};
const EMPTY_ASSETS=[];
const createDefaultStageSettings=()=>({monsters:[],plants:[],farmerId:null,published:false});
const makeKey=()=> "entry-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7);
function AssetImage({asset,kind,large=false}) {
 const {primarySrc,fallbackSrc}=resolveThumbnailSources(asset);
 return <div className={"stage-roster-image"+(large?" is-large":"")}>
  {primarySrc?<StudioAssetThumbnail asset={asset} src={primarySrc} fallbackSrc={fallbackSrc}
   alt={asset?.name||asset?.id||"صورة الأصل"} className="stage-roster-unified-thumbnail"/>:<span aria-hidden="true">{kind==="monster"?"👾":kind==="farmer"?"🧑‍🌾":"🌱"}</span>}
 </div>;
}
const StageRosterManager=forwardRef(function StageRosterManager({kind,initialStage=1,embedded=false,readOnly=false,onDirtyChange,onDraftSaved,onTestMessage,initialAssets=EMPTY_ASSETS},ref){
 const {t,locale}=useLocale();
 const [activeKind,setActiveKind]=useState(kind==="both"?"plant":kind);
 const currentKind=kind==="both"?activeKind:kind;
 const activeKindRef=useRef(currentKind);
 useEffect(()=>{activeKindRef.current=currentKind;},[currentKind]);
 const isMonster=currentKind==="monster";
 const [stage,setStage]=useState(initialStage),[assets,setAssets]=useState(()=>Array.isArray(initialAssets)?initialAssets:[]),[config,setConfig]=useState(EMPTY),[sha,setSha]=useState(null);
 const [selectedId,setSelectedId]=useState(""),[entryDraft,setEntryDraft]=useState(null);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[stageConfigLoaded,setStageConfigLoaded]=useState(false),[message,setMessage]=useState(""),[storage,setStorage]=useState("local"),[saveState,setSaveState]=useState("saved"),[needsRemoteVerification,setNeedsRemoteVerification]=useState(false);
 const unverifiedDraft=useRef(null);
 const loadRequestId=useRef(0);
  const availableAssets=assets.length?assets:(Array.isArray(initialAssets)?initialAssets:[]);
 const stageSettings=config.stages?.[String(stage)]||{};
 const stageRecipe=getStageDifficultyRecipe(stage);
 const entryDraftKey=String(stage)+":"+currentKind;
 const defaultEntryDraft={
  key:entryDraftKey,
  quantity:isMonster?stageRecipe.monster.count:stageRecipe.plant.count,
  plantHp:stageRecipe.plant.hpMultiplier,
  plantDamage:stageRecipe.plant.damageMultiplier,
  plantAttackCount:stageRecipe.plant.attackCountMultiplier,
  plantAttack:stageRecipe.plant.attackIntervalMultiplier,
  plantCost:stageRecipe.plant.energyCostMultiplier,
  plantCooldown:stageRecipe.plant.cooldownMultiplier,
  plantRange:stageRecipe.plant.rangeMultiplier,
  plantRangeStageBonus:stageRecipe.plant.rangeStageBonus,
  plantProjectileSpeed:stageRecipe.plant.projectileSpeedMultiplier,
  plantEnergyAmount:stageRecipe.plant.energyAmountMultiplier,
  plantEnergyInterval:stageRecipe.plant.energyIntervalMultiplier,
  wave:stageRecipe.monster.wave,
  interval:stageRecipe.monster.spawnIntervalMs,
  delay:stageRecipe.monster.firstSpawnDelayMs,
  hp:stageRecipe.monster.hpMultiplier,
  speed:stageRecipe.monster.speedMultiplier,
  damage:stageRecipe.monster.damageMultiplier,
  attack:stageRecipe.monster.attackIntervalMultiplier
 };
 const activeEntryDraft=entryDraft?.key===entryDraftKey?entryDraft:defaultEntryDraft;
 const {quantity,wave,interval,delay,hp,speed,damage,attack,plantHp,plantDamage,plantAttackCount,plantAttack,plantCost,plantCooldown,plantRange,plantRangeStageBonus,plantProjectileSpeed,plantEnergyAmount,plantEnergyInterval}=activeEntryDraft;
 const setEntryDraftField=(field,value)=>setEntryDraft(current=>({
  ...(current?.key===entryDraftKey?current:defaultEntryDraft),
  key:entryDraftKey,
  [field]:value
 }));
 const setQuantity=value=>setEntryDraftField("quantity",value);
 const setWave=value=>setEntryDraftField("wave",value);
 const setInterval=value=>setEntryDraftField("interval",value);
 const setDelay=value=>setEntryDraftField("delay",value);
 const setHp=value=>setEntryDraftField("hp",value);
 const setSpeed=value=>setEntryDraftField("speed",value);
 const setDamage=value=>setEntryDraftField("damage",value);
 const setAttack=value=>setEntryDraftField("attack",value);
 const entries=stageSettings[isMonster?"monsters":"plants"]||[];
 const selectedPlantAlreadyAdded=!isMonster&&hasStagePlant(entries,selectedId);
 const displayedEntries=entries.map((entry,index)=>({entry,index})).filter(({entry})=>!isMonster||Number(entry.wave||1)===wave);
 const waveEntries=entries.filter(entry=>Number(entry.wave||1)===wave);
 const waveMonsterCount=waveEntries.filter(entry=>entry.enabled!==false).reduce((sum,entry)=>sum+(Number(entry.count)||0),0);
 const configuredWaveCount=entries.reduce((highest,entry)=>Math.max(highest,Number(entry.wave)||1),0);
 const visibleWaveCount=Math.max(stageRecipe.targetWaveCount||maxWaveForStage(stage),configuredWaveCount,wave);
 const selectable=useMemo(()=>{
  const available=availableAssets.filter(a=>a.type===currentKind&&a.status!=="archived"&&(a.status==="published"||a.status==="testing"||(storage==="local"&&a.status==="draft")));
  if(currentKind==="plant")return mergePlantLibraryEntries([],available);
  return available;
 },[availableAssets,currentKind,storage]);

 const farmerChoices=availableAssets.filter(asset=>asset.type==="farmer"&&asset.status!=="archived"&&(asset.atlasFormat==="split-spritesheet-manifest"&&asset.farmerAnimationSheets?.idle?.path||asset.atlasFormat==="sprite-sheet-json"&&Number(asset.atlasFrameConfig?.frameWidth)>0&&Number(asset.atlasFrameConfig?.frameHeight)>0||asset.atlasFormat==="custom-trimmed-atlas-json"&&Array.isArray(asset.atlasFrames)&&asset.atlasFrames.length>0&&asset.atlasAnimations&&typeof asset.atlasAnimations==="object")&&(asset.status==="published"||asset.status==="testing"||(storage==="local"&&asset.status==="draft")));
 const selectedFarmer=findStageRosterAsset(availableAssets,"farmer",stageSettings.farmerId);
 const load=useCallback(async()=>{
  const requestId=++loadRequestId.current;
  const errors=[];
  const hadUnverifiedDraft=Boolean(unverifiedDraft.current);
  try{
   const assetRequest=Array.isArray(initialAssets)&&initialAssets.length
    ?Promise.resolve({ok:true,json:async()=>({assets:initialAssets})})
    :fetch("/api/studio/assets",{cache:"no-store",credentials:"same-origin"});
   const [assetResult,stageResult]=await Promise.allSettled([
    assetRequest,
    fetch("/api/studio/stage-encounters",{cache:"no-store",credentials:"same-origin"})
   ]);
   if(requestId!==loadRequestId.current)return;
   let ad=null,cd=null;
   if(assetResult.status==="fulfilled"){
    try{
     ad=await assetResult.value.json();
     if(!assetResult.value.ok)throw Error(ad.error||"تعذر تحميل مكتبة الأصول");
     const nextAssets=Array.isArray(ad.assets)?ad.assets:[];
     // The campaign page already loaded this library. Reuse those records instead of
     // issuing a second request that could race and replace them with an empty response.
     const resolvedAssets=nextAssets.length?nextAssets:(Array.isArray(initialAssets)?initialAssets:[]);
     setAssets(resolvedAssets);
     setSelectedId(current=>current&&resolvedAssets.some(asset=>asset.type===activeKindRef.current&&asset.id===current)?current:(resolvedAssets.find(asset=>asset.type===activeKindRef.current&&asset.status!=="archived")?.id||""));
    }catch(error){errors.push(error.message||"تعذر تحميل مكتبة الأصول");}
   }else errors.push(assetResult.reason?.message||"تعذر الاتصال بمكتبة الأصول");
   if(stageResult.status==="fulfilled"){
    try{
     cd=await stageResult.value.json();
     if(!stageResult.value.ok)throw Error(cd.error||"تعذر تحميل إعدادات المراحل");
     const draft=unverifiedDraft.current;
     if(draft){
      const reconciled=reconcileUnverifiedStageSave(cd,draft);
      setConfig(reconciled.config);setSha(reconciled.sha);setStorage(cd.storage||ad?.storage||"local");
      unverifiedDraft.current=null;setNeedsRemoteVerification(false);
      if(reconciled.matches){
       setSaveState("saved");setMessage("تم التحقق من حفظ المسودة المحلية.");
      }else{
       setSaveState("pending");setMessage("Remote settings were reloaded and differ from your draft. Your draft is preserved and any retry will use the refreshed remote version.");
      }
     }else{
      setConfig(cd);setSha(cd.sha||null);setStorage(cd.storage||ad?.storage||"local");setSaveState("saved");
     }
     setStageConfigLoaded(true);
    }catch(error){errors.push(error.message||"تعذر تحميل إعدادات المراحل");}
   }else errors.push(stageResult.reason?.message||"تعذر الاتصال بإعدادات المراحل");
   if(ad?.storage||cd?.storage)setStorage(cd?.storage||ad?.storage||"local");
   if(errors.length)setMessage(errors.join(" · "));
   else if(!hadUnverifiedDraft)setMessage("");
  }finally{if(requestId===loadRequestId.current)setLoading(false);}
 },[kind,initialAssets]);
 useEffect(()=>{let active=true;Promise.resolve().then(()=>{if(active)load();});return()=>{active=false;loadRequestId.current+=1;};},[load]);
 function markPending(){
  setSaveState(current=>unverifiedDraft.current?"verificationRequired":"pending");
  onDirtyChange?.(true);
 }
 function updateDraft(update){
  setConfig(current=>{
   const next=update(current);
   if(unverifiedDraft.current)unverifiedDraft.current=next;
   return next;
  });
 }
 function updateEntries(next){
  if(!stageConfigLoaded){setMessage("لا يمكن تعديل المرحلة قبل تحميل إعداداتها بنجاح. المكتبات متاحة للعرض فقط حالياً.");return;}
  markPending();
  updateDraft(current=>({...current,stages:{...current.stages,[String(stage)]:{...(current.stages?.[String(stage)]||createDefaultStageSettings()),[isMonster?"monsters":"plants"]:next,[isMonster?"monstersConfigured":"plantsConfigured"]:true,published:false}}}));
 }
 function add(assetId=selectedId){
  // React passes a SyntheticEvent to bare onClick handlers; only asset IDs may enter stage data.
  if(typeof assetId!=="string"||!assetId.trim())return;
  if(!stageConfigLoaded){setMessage("لا يمكن إضافة الأصول قبل تحميل إعدادات المرحلة بنجاح.");return;}
  const alreadyAdded=!isMonster&&hasStagePlant(entries,assetId);
  const newEntry={...(isMonster?{key:makeKey(),wave,spawnIntervalMs:interval,firstSpawnDelayMs:delay,hpMultiplier:hp,speedMultiplier:speed,damageMultiplier:damage,attackIntervalMultiplier:attack}:{visible:true,unlocked:true,hpMultiplier:plantHp,damageMultiplier:plantDamage,attackCountMultiplier:plantAttackCount,attackIntervalMultiplier:plantAttack,energyCostMultiplier:plantCost,cooldownMultiplier:plantCooldown,rangeMultiplier:plantRange,rangeStageBonus:plantRangeStageBonus,projectileSpeedMultiplier:plantProjectileSpeed,energyAmountMultiplier:plantEnergyAmount,energyIntervalMultiplier:plantEnergyInterval}),id:assetId,count:quantity,enabled:true};
  if(!isMonster){
   markPending();
   updateDraft(current=>{
    const currentStage=current.stages?.[String(stage)]||createDefaultStageSettings();
    const currentPlants=currentStage.plants||[];
    const nextPlants=addStagePlantOnce(currentPlants,newEntry);
    if(nextPlants===currentPlants)return current;
    return {...current,stages:{...current.stages,[String(stage)]:{...currentStage,plants:nextPlants,plantsConfigured:true,published:false}}};
   });
   setMessage(alreadyAdded?"هذه النبتة مضافة بالفعل إلى هذه المرحلة.":"أُضيفت النبتة مرة واحدة إلى إعدادات المرحلة "+stage+". احفظ التغييرات لتطبيقها.");
   return;
  }
  updateEntries([...entries,newEntry]);setMessage("أُضيفت مجموعة مستقلة من "+assetId+" إلى الموجة "+wave+".");
 }
 function duplicate(index){
  const source=entries[index];if(!source)return;
  const copy={...source,...(isMonster?{key:makeKey()}:{}),count:source.count};
  updateEntries([...entries.slice(0,index+1),copy,...entries.slice(index+1)]);
  setMessage("تم نسخ المجموعة كمجموعة مستقلة.");
 }
 function patch(index,changes){updateEntries(entries.map((entry,i)=>i===index?{...entry,...changes}:entry));}
 function updateStageSettings(changes){if(!stageConfigLoaded){setMessage("لا يمكن تغيير تعيين المزارع قبل تحميل إعدادات المرحلة بنجاح.");return;}markPending();updateDraft(current=>({...current,stages:{...current.stages,[String(stage)]:{...(current.stages?.[String(stage)]||createDefaultStageSettings()),...changes,published:false}}}));}
 function remove(index){updateEntries(entries.filter((_,i)=>i!==index));}
 async function persistConfig(){
  if(!stageConfigLoaded)throw Error("لم تُحمّل إعدادات المرحلة بنجاح؛ أعد تحميلها قبل الحفظ لتجنب استبدال بيانات غير معروفة.");
  if(needsRemoteVerification)throw Object.assign(new Error("Reload remote stage settings before retrying this save."),{code:STUDIO_WRITE_UNVERIFIED});
  if(storage!=="local")throw Object.assign(new Error("الحفظ متاح من مساحة Studio المحلية فقط."),{code:"LOCAL_WORKSPACE_REQUIRED"});
   setSaveState("pending");
  try{
   // Older UI drafts may contain the plant-only visibility flags accidentally added to monster groups.
   // Strip only these two known UI artifacts before validation; all other unknown fields remain rejected.
   // GET includes transport metadata (sha, storage, sourceBranch, localPlaytest) at the root.
   // Rebuild the persisted document explicitly so only schema fields reach the strict API validator.
   const configToSave={version:config.version,schemaVersion:config.schemaVersion||"1.0",stages:Object.fromEntries(Object.entries(config.stages||{}).map(([stageId,stageConfig])=>[stageId,{
    ...stageConfig,
    monsters:(stageConfig.monsters||[]).map(({visible,unlocked,...monster})=>monster)
   }]))};
   if(configToSave!==config)setConfig(configToSave);
   const data=await requestStageEncounterSave(configToSave,sha);
   setConfig(data.config);setSha(data.sha||null);setSaveState("saved");
   unverifiedDraft.current=null;setNeedsRemoteVerification(false);
   onDirtyChange?.(false);
   onDraftSaved?.();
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
  if(!stageConfigLoaded){setMessage("الحفظ معطل حتى تُحمّل إعدادات المرحلة بنجاح.");return;}
  setBusy(true);setMessage("");
  try{
   await persistConfig();
   const stageReferences={farmerId:stageSettings.farmerId||null,plants:(stageSettings.plants||[]).map(entry=>({...entry,enabled:true,visible:true})),monsters:(stageSettings.monsters||[]).map(entry=>({...entry,enabled:true}))};
   const pendingAssets=getStageDraftAssetsToPrepare(stageReferences,availableAssets);
   if(pendingAssets.length){
    setSaveState("saved");
    const names=pendingAssets.map(asset=>asset.name||asset.id).join("، ");
    setMessage("حُفظت المسودة محلياً. لم تتم المزامنة بعد لأن هذه الأصول ما زالت مسودات: "+names+". جهّزها للاختبار ثم احفظ مجدداً.");
    return;
   }
   setSaveState("saved");
   setMessage("تم حفظ إعدادات المرحلة محلياً فقط. ستتم مزامنة المسودة عند النشر من مركز الإصدار.");
  }catch(error){setMessage(error.message);}finally{setBusy(false);}
 }
 async function prepareStageDraftAssets(){
  if(storage!=="local")return;
  const pending=getStageDraftAssetsToPrepare(stageSettings,availableAssets);
  for(const asset of pending){
   const response=await fetch("/api/studio/assets",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({id:asset.id,operation:"prepare-test"})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error("تعذر تجهيز «"+(asset.name||asset.id)+"» للاختبار: "+(data.error||"فشل تجهيز الأصل."));
   setAssets(current=>current.map(item=>item.id===asset.id?data.asset:item));
  }
 }
 async function testStage(){
  const reportTestMessage=value=>{setMessage(value);onTestMessage?.(value);};
  if(!stageConfigLoaded){reportTestMessage("الاختبار معطل حتى تُحمّل إعدادات المرحلة بنجاح.");return;}
  if((isMonster||kind==="both")&&!(stageSettings.monsters||[]).some(entry=>entry.enabled!==false)){
   reportTestMessage("تعذر بدء الاختبار. لا يمكن اختبار المرحلة قبل إضافة مجموعة وحوش واحدة مفعّلة على الأقل.");
   return;
  }
  let previewWindow=null;
  try{
   // Open synchronously during the click gesture so popup blockers do not reject the preview.
   previewWindow=openStagePlaytestWindow({stage,openWindow:(...args)=>window.open(...args)});
  }catch(error){
   reportTestMessage("تعذر فتح نافذة اختبار المرحلة. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة.");
   return;
  }
  setBusy(true);reportTestMessage("");
  try{
   await persistConfig();
   await prepareStageDraftAssets();
   previewWindow.navigate();
  }catch(error){
   previewWindow.close();
   reportTestMessage("تعذر بدء الاختبار. "+error.message);
  }finally{setBusy(false);}
 }
 useImperativeHandle(ref,()=>({testStage,get canTest(){return stageConfigLoaded&&!busy&&!loading&&!needsRemoteVerification;}}),[stageConfigLoaded,busy,loading,needsRemoteVerification]);
 const Shell=embedded?"div":"main";
 return <Shell className={"stage-roster-shell"+(embedded?" stage-roster-embedded":"")} dir={locale==="ar"?"rtl":"ltr"} inert={readOnly} aria-disabled={readOnly}>
  <header className="stage-roster-head"><div><small>FARM VS MONSTERS · STUDIO</small><h1>{kind==="both"?"محرر المراحل":isMonster?"إدارة وحوش المراحل":"إدارة نباتات المراحل"}</h1><p>{kind==="both"?"جهّز المرحلة كاملة من مكان واحد باستخدام أدوات إدارة النباتات والوحوش الحالية.":isMonster?"كوّن موجات الوحوش واضبط العدد والقوة والتوقيت.":"اختر النباتات المتاحة للاعب وحدد الظهور والفتح والعدد."}</p></div><div className="stage-roster-head-actions">{!embedded&&<button type="button" onClick={testStage} disabled={busy||loading||needsRemoteVerification||!stageConfigLoaded}>{busy?"جارٍ تجهيز الاختبار…":"اختبار هذه المرحلة في المعركة"}</button>}{kind==="both"&&<><Link href="/studio/stages/plants">إدارة النباتات منفردة</Link><Link href="/studio/stages/monsters">إدارة الوحوش منفردة</Link></>}{kind!=="both"&&<Link href="/studio/stages">محرر المراحل</Link>}<Link href="/studio">العودة إلى الاستديو</Link></div></header>
  {kind==="both"&&<nav className="stage-roster-kind-tabs" aria-label="نوع إعداد المرحلة"><button type="button" className={!isMonster?"is-active":""} aria-pressed={!isMonster} onClick={()=>{setEntryDraft(null);setActiveKind("plant");setSelectedId("");}}>النباتات ({stageSettings.plants?.length||0})</button><button type="button" className={isMonster?"is-active":""} aria-pressed={isMonster} onClick={()=>{setEntryDraft(null);setActiveKind("monster");setSelectedId("");}}>الوحوش والهجمات ({stageSettings.monsters?.length||0})</button></nav>}
  <section className="stage-roster-toolbar">
   {kind!=="both"&&<label>رقم المرحلة<input type="number" min="1" max="100" value={stage} onChange={e=>{const nextStage=normalizeStageNumber(e.target.value);setEntryDraft(null);setStage(nextStage);}}/></label>}
   {kind!=="monster"&&<section className="stage-roster-picker stage-roster-farmer-library" aria-label="مكتبة المزارعين"><div className="stage-roster-section-title"><h2>مكتبة المزارعين</h2><span>{farmerChoices.length} مزارع</span></div>{farmerChoices.length>0?<div className="stage-roster-asset-grid">{farmerChoices.map(asset=><button type="button" key={asset.id} className={"stage-roster-asset-card"+(stageSettings.farmerId===asset.id?" is-selected":"")} aria-pressed={stageSettings.farmerId===asset.id} onClick={()=>updateStageSettings({farmerId:stageSettings.farmerId===asset.id?null:asset.id})} disabled={!stageConfigLoaded}><AssetImage asset={asset} kind="farmer"/><b>{asset.name||asset.id}</b><small>{asset.id}</small><span>{asset.status==="published"?"منشور":asset.status==="testing"?"جاهز للاختبار":"مسودة"}</span></button>)}</div>:<p className="stage-roster-empty">لا يوجد مزارع موحّد جاهز للاختيار بعد. افتح <Link href="/studio">مكتبة الاستديو</Link> واستخدم «استيراد صريح من الفهرس المحلي» لتسجيل المزارع الأساسي من ملفات حركاته الحالية.</p>}<p className="stage-roster-note">{selectedFarmer?"المزارع المحدد: "+(selectedFarmer.name||selectedFarmer.id):"اختر مزارعاً واحداً لهذه المرحلة قبل نشرها."}</p>{selectedFarmer&&<button type="button" className="secondary" onClick={()=>updateStageSettings({farmerId:null})}>إلغاء تعيين المزارع</button>}<small><Link href="/studio">إدارة ملفات مكتبة المزارعين</Link></small></section>}
   
   <details className="stage-roster-advanced">
    <summary>تعديلات استثنائية اختيارية قبل الإضافة</summary>
    <div>
     <label>العدد<input type="number" min="1" max="500" value={quantity} onChange={e=>setQuantity(Math.max(1,Math.min(500,Math.round(Number(e.target.value)||1))))}/><small>القيمة الموروثة: {isMonster?stageRecipe.monster.count:stageRecipe.plant.count}</small></label>
     {!isMonster&&<details className="stage-roster-advanced"><summary>إعدادات قوة النباتات الموروثة (قابلة للتخصيص)</summary><div>
     <label>الصحة ×<input type="number" min=".1" max="10" step=".05" value={plantHp} onChange={e=>setEntryDraftField("plantHp",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>الضرر ×<input type="number" min=".1" max="10" step=".05" value={plantDamage} onChange={e=>setEntryDraftField("plantDamage",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>عدد الهجمات ×<input type="number" min=".1" max="10" step=".05" value={plantAttackCount} onChange={e=>setEntryDraftField("plantAttackCount",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>فاصل الهجوم ×<input type="number" min=".1" max="10" step=".05" value={plantAttack} onChange={e=>setEntryDraftField("plantAttack",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>تكلفة الطاقة ×<input type="number" min=".1" max="10" step=".05" value={plantCost} onChange={e=>setEntryDraftField("plantCost",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>إعادة شحن البطاقة ×<input type="number" min=".1" max="10" step=".05" value={plantCooldown} onChange={e=>setEntryDraftField("plantCooldown",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>مدى الخلايا الإضافي<input type="number" min="0" max="7" step="1" value={plantRangeStageBonus} onChange={e=>setEntryDraftField("plantRangeStageBonus",Math.max(0,Math.min(7,Math.round(Number(e.target.value)||0))))}/></label>
     <label>مدى الهجوم ×<input type="number" min=".1" max="10" step=".05" value={plantRange} onChange={e=>setEntryDraftField("plantRange",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>سرعة المقذوف ×<input type="number" min=".1" max="10" step=".05" value={plantProjectileSpeed} onChange={e=>setEntryDraftField("plantProjectileSpeed",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>كمية الطاقة ×<input type="number" min=".1" max="10" step=".05" value={plantEnergyAmount} onChange={e=>setEntryDraftField("plantEnergyAmount",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <label>فاصل إنتاج الطاقة ×<input type="number" min=".1" max="10" step=".05" value={plantEnergyInterval} onChange={e=>setEntryDraftField("plantEnergyInterval",Math.max(.1,Math.min(10,Number(e.target.value)||1)))}/></label>
    </div></details>}
    {isMonster&&<><label>رقم الموجة<input type="number" min="1" max={stage===1?5:10} value={wave} onChange={e=>setWave(normalizeWaveNumber(e.target.value,stage))}/></label><label>الفاصل بين الوحوش (ثانية)<input type="number" min=".1" max="60" step=".1" value={interval/1000} onChange={e=>setInterval(Math.max(100,Math.round((Number(e.target.value)||.1)*1000)))}/></label><label>بدء المجموعة بعد (ثانية)<input type="number" min="0" max="120" step=".1" value={delay/1000} onChange={e=>setDelay(Math.max(0,Math.round((Number(e.target.value)||0)*1000)))}/></label></>}
    </div>
   </details>
   
  </section>
  <section className="stage-roster-picker">
   <div className="stage-roster-section-title"><h2>مكتبة {isMonster?"الوحوش":"النباتات"}</h2><span>{selectable.length} أصل متاح</span></div>
   {loading?<p className="stage-roster-empty">جارٍ تحميل مكتبة الأصول…</p>:<div className="stage-roster-asset-grid">{selectable.map(asset=>{const alreadyAdded=!isMonster&&hasStagePlant(entries,asset.id);return <button type="button" key={asset.id} disabled={!stageConfigLoaded||alreadyAdded} className={"stage-roster-asset-card"+(selectedId===asset.id?" is-selected":"")+(alreadyAdded?" is-added":"")} onClick={()=>{setSelectedId(asset.id);add(asset.id);}} aria-pressed={selectedId===asset.id}><AssetImage asset={asset} kind={currentKind}/><b>{asset.name||asset.id}</b><small>{asset.id}</small><span>{alreadyAdded?"مضافة بالفعل لهذه المرحلة":asset.builtin?"أصل أساسي":asset.status==="published"?"منشور":asset.status==="testing"?"قيد الاختبار":"مسودة محلية"}</span></button>})}</div>}<button type="button" onClick={()=>add()} disabled={!selectedId||!selectable.some(a=>a.id===selectedId)||selectedPlantAlreadyAdded}>＋ {selectedPlantAlreadyAdded?"النبتة مضافة بالفعل":"إضافة "+(isMonster?"الوحش":"النبتة")}</button>
  </section>
  <details className="stage-roster-defaults" open>
   <summary>وصفة المرحلة {stage} · إعدادات موروثة تلقائياً عند الإضافة</summary>
   <div className="stage-roster-recipe-grid">
    <p><b>الوحوش:</b> {stageRecipe.monster.count} لكل مجموعة · الموجة {stageRecipe.monster.wave} · فاصل الظهور {stageRecipe.monster.spawnIntervalMs/1000} ثانية · تأخير البداية {stageRecipe.monster.firstSpawnDelayMs/1000} ثانية.</p>
    <p><b>الموازنة:</b> صحة ×{stageRecipe.monster.hpMultiplier} · سرعة ×{stageRecipe.monster.speedMultiplier} · ضرر ×{stageRecipe.monster.damageMultiplier} · فاصل الهجوم ×{stageRecipe.monster.attackIntervalMultiplier}.</p>
    <p><b>النباتات:</b> العدد الافتراضي {stageRecipe.plant.count} · الصحة ×{stageRecipe.plant.hpMultiplier} · الضرر ×{stageRecipe.plant.damageMultiplier} · فاصل الهجوم ×{stageRecipe.plant.attackIntervalMultiplier}.</p>
    <p><b>خصائص النباتات الأخرى:</b> تكلفة الطاقة ×{stageRecipe.plant.energyCostMultiplier} · شحن البطاقة ×{stageRecipe.plant.cooldownMultiplier} · المدى ×{stageRecipe.plant.rangeMultiplier} · سرعة المقذوف ×{stageRecipe.plant.projectileSpeedMultiplier} · إنتاج الطاقة ×{stageRecipe.plant.energyAmountMultiplier}.</p>
    <p><b>الموجات المستهدفة:</b> {stageRecipe.targetWaveCount??"غير محدد"}.</p>
    <p className="stage-roster-recipe-note">{locale==="ar"?stageRecipe.descriptionAr:stageRecipe.description}</p>
   </div>
  </details>
  <section className="stage-roster-list">
   <div className="stage-roster-list-head"><h2>{isMonster?"مجموعات وحوش الموجة "+wave:"نباتات المرحلة "+stage}</h2><span>{isMonster?waveEntries.length+" مجموعة · "+waveMonsterCount+" وحش مفعّل":entries.length+" نوع · "+entries.reduce((sum,x)=>sum+x.count,0)+" إجمالي"}</span></div>
   {isMonster&&<div className="stage-roster-wave-tabs" role="group" aria-label="اختيار الموجة">{Array.from({length:visibleWaveCount},(_,i)=>i+1).map(number=><button type="button" key={number} className={wave===number?"is-active":""} onClick={()=>setWave(number)}>الموجة {number}<small>{entries.filter(entry=>Number(entry.wave||1)===number).length} مجموعة</small></button>)}</div>}
   {displayedEntries.length===0?<p className="stage-roster-empty">لا توجد {isMonster?"مجموعات في هذه الموجة":"نباتات"} بعد. اختر أصلاً من المكتبة وأضفه.</p>:displayedEntries.map(({entry,index})=>{const asset=findStageRosterAsset(availableAssets,currentKind,entry.id);return <article className={!entry.enabled?"is-hidden":""} key={entry.key||entry.id+"-"+index}>
    <div className="stage-roster-asset"><AssetImage asset={asset} kind={currentKind}/><div><b>{asset?.name||entry.id}</b><small>{isMonster?"مجموعة مستقلة · ":""}{entry.id} · {entry.enabled===false?"معطّل":entry.visible===false?"مخفي عن اللاعب":entry.unlocked===false?"ظاهر لكنه مقفول":"مفعّل"}</small></div></div>
    <label>
     {isMonster?"عدد الوحوش":"الحد الأقصى لهذه النبتة"}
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
      <label>الصحة ×<input type="number" min=".1" max="10" step=".1" value={entry.hpMultiplier??1} onChange={e=>patch(index,{hpMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
      <label>السرعة ×<input type="number" min=".1" max="5" step=".1" value={entry.speedMultiplier??1} onChange={e=>patch(index,{speedMultiplier:Math.max(.1,Math.min(5,Number(e.target.value)||1))})}/></label>
      <label>الضرر ×<input type="number" min=".1" max="10" step=".1" value={entry.damageMultiplier??1} onChange={e=>patch(index,{damageMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
      <label>فاصل الهجوم ×<input type="number" min=".1" max="10" step=".1" value={entry.attackIntervalMultiplier??1} onChange={e=>patch(index,{attackIntervalMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     </div></details>
    </>}
    {!isMonster&&<details className="stage-roster-advanced"><summary>موازنة هذه النبتة في المرحلة</summary><div>
     <label>الصحة ×<input type="number" min=".1" max="10" step=".05" value={entry.hpMultiplier??stageRecipe.plant.hpMultiplier} onChange={e=>patch(index,{hpMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>الضرر ×<input type="number" min=".1" max="10" step=".05" value={entry.damageMultiplier??stageRecipe.plant.damageMultiplier} onChange={e=>patch(index,{damageMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>عدد الهجمات ×<input type="number" min=".1" max="10" step=".05" value={entry.attackCountMultiplier??stageRecipe.plant.attackCountMultiplier} onChange={e=>patch(index,{attackCountMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>فاصل الهجوم ×<input type="number" min=".1" max="10" step=".05" value={entry.attackIntervalMultiplier??stageRecipe.plant.attackIntervalMultiplier} onChange={e=>patch(index,{attackIntervalMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>تكلفة الطاقة ×<input type="number" min=".1" max="10" step=".05" value={entry.energyCostMultiplier??stageRecipe.plant.energyCostMultiplier} onChange={e=>patch(index,{energyCostMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>إعادة شحن البطاقة ×<input type="number" min=".1" max="10" step=".05" value={entry.cooldownMultiplier??stageRecipe.plant.cooldownMultiplier} onChange={e=>patch(index,{cooldownMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>مدى الخلايا الإضافي<input type="number" min="0" max="7" step="1" value={entry.rangeStageBonus??stageRecipe.plant.rangeStageBonus} onChange={e=>patch(index,{rangeStageBonus:Math.max(0,Math.min(7,Math.round(Number(e.target.value)||0)))})}/></label>
     <label>مدى الهجوم ×<input type="number" min=".1" max="10" step=".05" value={entry.rangeMultiplier??stageRecipe.plant.rangeMultiplier} onChange={e=>patch(index,{rangeMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>سرعة المقذوف ×<input type="number" min=".1" max="10" step=".05" value={entry.projectileSpeedMultiplier??stageRecipe.plant.projectileSpeedMultiplier} onChange={e=>patch(index,{projectileSpeedMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>كمية الطاقة ×<input type="number" min=".1" max="10" step=".05" value={entry.energyAmountMultiplier??stageRecipe.plant.energyAmountMultiplier} onChange={e=>patch(index,{energyAmountMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
     <label>فاصل إنتاج الطاقة ×<input type="number" min=".1" max="10" step=".05" value={entry.energyIntervalMultiplier??stageRecipe.plant.energyIntervalMultiplier} onChange={e=>patch(index,{energyIntervalMultiplier:Math.max(.1,Math.min(10,Number(e.target.value)||1))})}/></label>
    </div></details>}
    <div className="stage-roster-actions">
     {!isMonster&&<><button type="button" onClick={()=>patch(index,{visible:!(entry.visible!==false&&entry.enabled!==false),enabled:!(entry.visible!==false&&entry.enabled!==false)})}>{entry.visible===false||entry.enabled===false?"إظهار للاعب":"إخفاء عن اللاعب"}</button><button type="button" onClick={()=>patch(index,{unlocked:entry.unlocked===false})}>{entry.unlocked===false?"فتح النبتة للاعب":"إبقاء النبتة مقفولة"}</button></>}
     {isMonster&&<><button type="button" onClick={()=>duplicate(index)}>نسخ المجموعة</button><button type="button" onClick={()=>patch(index,{enabled:entry.enabled===false})}>{entry.enabled===false?"تفعيل المجموعة":"تعطيل المجموعة"}</button></>}
     <button type="button" className="danger" onClick={()=>remove(index)}>إزالة من إعداد المرحلة</button>
    </div>
   </article>})}
  </section>
   <footer className="stage-roster-footer"><span role="status">{!stageConfigLoaded?"إعدادات المرحلة غير متاحة · المكتبات للعرض فقط":({pending:"Pending local save · Not yet persisted",syncing:"Saving locally…",saved:"Saved locally · Not synchronized",synced:"Saved locally · Not synchronized",failed:"Save failed · Local draft preserved",verificationRequired:"Remote save result unverified · Reload remote settings before retrying"}[saveState]||"Save state unknown")}{message&&" · "+message}</span><div><button type="button" className="secondary" onClick={()=>{setLoading(true);load();}} disabled={busy||loading}>{needsRemoteVerification?"تحقق من الحالة البعيدة":"إعادة تحميل"}</button><button type="button" onClick={save} disabled={busy||loading||needsRemoteVerification||!stageConfigLoaded||storage!=="local"} title={storage!=="local"?"افتح مساحة Studio المحلية للحفظ":"حفظ محلي فقط"}>{busy?"جارٍ الحفظ…":"حفظ المسودة محلياً"}</button><Link className="stage-review-link" href={"/studio/stages/review?stage="+stage+"&kind="+currentKind}>مراجعة المرحلة قبل الإصدار</Link></div></footer>
   <p className="stage-roster-note">التحكم هنا خاص بالمرحلة المحددة: للنباتات يمكنك الإظهار والإخفاء والفتح والإغلاق، وللوحوش يمكنك التفعيل والتعطيل أو إزالتها من موجات المرحلة. «إزالة من إعداد المرحلة» لا تحذف الأصل من مكتبة اللعبة؛ الحذف النهائي للأصل يتم من مكتبة الأصول. إعداد المرحلة المنشور هو المرجع الحاسم، ولا تتدخل مكافآت الحملة في فتح نباتاتها.</p>
   <p className="stage-roster-note">زر «حفظ المسودة محلياً» يحفظ التعديلات في مساحة العمل المحلية فقط ولا يرسلها إلى GitHub. تبقى المسودة محلية حتى تضغط «نشر آخر التعديلات للاعبين» في مركز الإصدار؛ عندها فقط تُزامن إلى مساحة Studio وتبدأ بوابة الإصدار، ولا تصل للاعبين إذا فشل أي اختبار أو البناء. إذا كانت أصول المرحلة ما تزال مسودات، جهّزها للاختبار أولاً ثم احفظ مجدداً. «مراجعة المرحلة قبل الإصدار» تعرض مقارنة المسودة بنسخة اللاعبين للاطلاع والاختبار فقط. نشر جميع تعديلات Studio للاعبين متاح حصرياً من صفحة «مركز الإصدار» بعد نجاح الاختبارات وLint وBuild.</p>
 </Shell>;});

export default StageRosterManager;
