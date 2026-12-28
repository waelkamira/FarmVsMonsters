"use client";

import {useCallback,useEffect,useMemo,useState} from "react";
import Link from "next/link";
import StageRosterManager from "./StageRosterManager.jsx";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";
import {resolveThumbnailSources} from "../../game/studio/spriteSheetGrid.mjs";
import {loadBattleHudDraft,clearBattleHudDraft} from "../../game/studio/battleHudDraftStore.mjs";
import "./stage-campaign.css";

const STAGE_COUNT=24;
const EMPTY_STAGE={plants:[],monsters:[],farmerId:null,published:false};
const activePlants=stage=>(stage?.plants||[]).filter(entry=>entry.visible!==false&&entry.enabled!==false);
const activeMonsters=stage=>(stage?.monsters||[]).filter(entry=>entry.enabled!==false);

function RosterPreview({entries,assets,type,emptyLabel}){
 if(!entries.length)return <p className="sc-empty">{emptyLabel}</p>;
 return <div className="sc-roster-preview">{entries.map((entry,index)=>{
  const asset=assets.find(item=>item.type===type&&(type==="plant"?item.id.replace(/-level-\\d+$/,"")===entry.id.replace(/-level-\\d+$/,""):item.id===entry.id));
  const sources=asset?resolveThumbnailSources({...asset,path:asset.previewUrl||asset.path}):{primarySrc:"",fallbackSrc:""};
  return <div className="sc-asset-chip" key={(entry.key||entry.id)+"-"+index}>
   <div className="sc-asset-art">{sources.primarySrc?<StudioAssetThumbnail asset={asset} src={sources.primarySrc} fallbackSrc={sources.fallbackSrc} alt={asset.name||entry.id}/>:<span>{type==="plant"?"🌱":"👾"}</span>}</div>
   <div><b>{asset?.name||entry.id}</b><small>{entry.id} · ×{entry.count||1}</small></div>
  </div>;
 })}</div>;
}

export default function StageCampaignManager(){
 const [config,setConfig]=useState({version:1,stages:{}});
 const [assets,setAssets]=useState([]);
 const [publishedStages,setPublishedStages]=useState({});
 const [openStage,setOpenStage]=useState(null);
 const [dirtyStages,setDirtyStages]=useState({});
 const [pendingStages,setPendingStages]=useState({});
 const [loading,setLoading]=useState(true);
 const [busyStage,setBusyStage]=useState(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [statusUnavailable,setStatusUnavailable]=useState(false);

 const load=useCallback(async({silent=false,initial=false}={})=>{
  if(!silent&&!initial){setLoading(true);setError("");}
  try{
   const [configResponse,assetResponse,statusResponse]=await Promise.all([
    fetch("/api/studio/stage-encounters",{cache:"no-store",credentials:"same-origin"}),
    fetch("/api/studio/assets",{cache:"no-store",credentials:"same-origin"}),
    fetch("/api/studio/stage-release?all=1",{cache:"no-store",credentials:"same-origin"})
   ]);
   const [stageData,assetData,statusData]=await Promise.all([configResponse.json(),assetResponse.json(),statusResponse.json()]);
   if(!configResponse.ok)throw Error(stageData.error||"تعذر تحميل إعدادات المراحل.");
   if(!assetResponse.ok)throw Error(assetData.error||"تعذر تحميل مكتبة الأصول.");
   setConfig({version:stageData.version||1,stages:stageData.stages||{}});
   setAssets(Array.isArray(assetData.assets)?assetData.assets:[]);
   if(statusResponse.ok&&statusData.stages){
    setPublishedStages(statusData.stages);
    setStatusUnavailable(false);
    setPendingStages(current=>Object.fromEntries(Object.entries(current).filter(([id])=>statusData.stages[id]?.published!==true)));
   }else{
    setStatusUnavailable(true);
    setPublishedStages({});
    if(!silent)throw Error(statusData.error||"تعذر قراءة حالة نشر المراحل لدى اللاعبين.");
   }
  }catch(e){setError(e.message);}
  finally{if(!silent||initial)setLoading(false);}
 },[]);
 useEffect(()=>{void Promise.resolve().then(()=>load({silent:true,initial:true}));},[load]);

 const assetById=useMemo(()=>new Map(assets.map(asset=>[asset.id,asset])),[assets]);
 const stageNumbers=useMemo(()=>Array.from({length:STAGE_COUNT},(_,index)=>index+1),[]);

 function isDirty(stageId){return dirtyStages[String(stageId)]===true;}
 function setStageDirty(stageId,dirty){setDirtyStages(current=>({...current,[String(stageId)]:dirty}));}
 function stageStatus(stageId,stage){
  if(publishedStages[String(stageId)]?.published===true)return "published";
  if(pendingStages[String(stageId)])return "pending";
  if(stage?.published===true)return "waiting";
  return "draft";
 }
 function stageHasRequiredRoster(stage){
  const plants=activePlants(stage),monsters=activeMonsters(stage);
  const publishedPlant=id=>assets.some(asset=>asset.type==="plant"&&asset.status==="published"&&String(asset.id).replace(/-level-\\d+$/,"")===String(id).replace(/-level-\\d+$/,""));
  const publishedMonster=id=>assets.some(asset=>asset.type==="monster"&&asset.status==="published"&&asset.id===id);
  const publishedFarmer=assets.some(asset=>asset.type==="farmer"&&asset.status==="published"&&asset.id===stage?.farmerId);
  return plants.length>0&&monsters.length>0&&plants.every(entry=>publishedPlant(entry.id))&&monsters.every(entry=>publishedMonster(entry.id))&&publishedFarmer;
 }
 function toggleStage(stageId){
  if(openStage===stageId){
   if(isDirty(stageId)){setError("احفظ مسودة المرحلة قبل طيّها حتى لا تفقد التعديلات.");return;}
   setOpenStage(null);
   return;
  }
  if(openStage!==null&&isDirty(openStage)){setError("احفظ مسودة المرحلة المفتوحة أولاً قبل الانتقال إلى مرحلة أخرى.");return;}
  setError("");
  setOpenStage(stageId);
 }

 async function syncHudAndRelease(){
  const draft=await loadBattleHudDraft();
  const savedStageKeys=Array.isArray(draft?.changedStages)?[...new Set(draft.changedStages.map(String))]:[];
  const changedStages=savedStageKeys.length?savedStageKeys:Object.keys(draft?.layouts||{});
  if(changedStages.length){
   const layouts=Object.fromEntries(changedStages.filter(key=>draft?.layouts?.[key]).map(key=>[key,draft.layouts[key]]));
   if(Object.keys(layouts).length!==changedStages.length)throw Error("مسودة شاشة المعركة المحلية غير مكتملة. لم يبدأ النشر.");
   const hudSync=await fetch("/api/studio/battle-hud",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({operation:"sync-local-draft",layouts,baseLayouts:draft.baseLayouts,headSha:draft.headSha})});
   const hudResult=await hudSync.json().catch(()=>({}));
   if(!hudSync.ok)throw Error(hudResult.error||"تعذرت مزامنة مسودة شاشة المعركة.");
   await clearBattleHudDraft();
  }
  const sourceSync=await fetch("/api/studio/source-sync",{method:"POST",credentials:"same-origin"});
  const sourceResult=await sourceSync.json().catch(()=>({}));
  if(!sourceSync.ok)throw Error(sourceResult.error||"تعذرت مزامنة ملفات Studio المحلية. بقيت المسودة محفوظة.");
  const release=await fetch("/api/studio/release-center",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({operation:"publish"})});
  const releaseResult=await release.json().catch(()=>({}));
  if(!release.ok)throw Error(releaseResult.error||"تعذر بدء بوابة نشر اللاعبين.");
  return releaseResult;
 }

 async function publishStage(stageId){
  const key=String(stageId),stage=config.stages[key]||EMPTY_STAGE;
  if(busyStage||isDirty(stageId)||statusUnavailable)return;
  if(stageId>1&&publishedStages[String(stageId-1)]?.published!==true){
   setError("لا يمكن نشر المرحلة "+stageId+" قبل نشر المرحلة "+(stageId-1)+" للاعبين.");
   return;
  }
  if(!stageHasRequiredRoster(stage)){
   setError("لا يمكن نشر المرحلة "+stageId+" قبل تعيين نبات واحد على الأقل، ومجموعة وحوش واحدة على الأقل، ومزارع للمرحلة.");
   return;
  }
  if(!window.confirm("سيتم تجهيز المرحلة "+stageId+" للنشر ثم مزامنة تغييرات Studio الحالية وتشغيل الاختبارات والبناء. قد يشمل الإصدار تغييرات Studio الأخرى الموجودة على فرع المصدر أيضاً. هل تريد المتابعة؟"))return;
  setBusyStage(stageId);setError("");setNotice("");
  try{
   const prepare=await fetch("/api/studio/stage-release",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({stage:stageId})});
   const prepared=await prepare.json().catch(()=>({}));
   if(!prepare.ok)throw Error(prepared.error||"تعذر تجهيز المرحلة للنشر.");
   setOpenStage(null);
   await load({silent:true});
   const release=await syncHudAndRelease();
   setPendingStages(current=>({...current,[key]:true}));
   setNotice(release.message||"بدأ التحقق من المرحلة. لن تظهر علامة النشر الخضراء إلا بعد وصول الإصدار إلى main.");
   await load({silent:true});
  }catch(e){setError(e.message);}
  finally{setBusyStage(null);}
 }

 return <main className="stage-campaign" dir="rtl">
  <header className="sc-header">
   <div><small>FARM VS MONSTERS · STUDIO</small><h1>إدارة المراحل</h1><p>24 مرحلة مرتبة حسب التقدم والصعوبة. افتح أي مرحلة لإدارة نباتاتها ووحوشها ومزارعها.</p></div>
   <div className="sc-header-actions"><button type="button" onClick={()=>load()} disabled={loading||Boolean(busyStage)}>تحديث القائمة</button><Link href="/studio">العودة إلى الاستديو</Link></div>
  </header>
  <div className="sc-legend"><span><i className="sc-check">✓</i> منشورة فعلياً للاعبين</span><span><i className="sc-dot"/> مسودة أو بانتظار النشر</span><span>الصعوبة ترتفع من 1 إلى 24</span></div>
  {error&&<div className="sc-error" role="alert">{error}</div>}
  {notice&&<div className="sc-notice" role="status">{notice}</div>}
  {statusUnavailable&&<div className="sc-warning">تعذر التحقق من نسخة اللاعبين. لن تظهر أي علامة نشر خضراء ولن يُسمح بطلب النشر حتى تتوفر حالة الإصدار.</div>}
  {loading?<div className="sc-loading">جارٍ تحميل المراحل ومكتبة الأصول…</div>:<section className="sc-stage-list" aria-label="المراحل من 1 إلى 24">
   {stageNumbers.map(stageId=>{
    const key=String(stageId),stage=config.stages[key]||EMPTY_STAGE;
    const plants=stage.plants||[],monsters=stage.monsters||[];
    const activePlantEntries=activePlants(stage),activeMonsterEntries=activeMonsters(stage);
    const farmer=stage.farmerId?assetById.get(stage.farmerId):null;
    const published=stageStatus(stageId,stage)==="published";
    const status=stageStatus(stageId,stage);
    const previousPublished=stageId===1||publishedStages[String(stageId-1)]?.published===true;
    const canPublish=stageHasRequiredRoster(stage)&&previousPublished&&!isDirty(stageId)&&!statusUnavailable&&status!=="pending"&&(status!=="published"||stage.published===false);
    const isOpen=openStage===stageId;
    return <article className={"sc-stage"+(isOpen?" is-open":"")+(published?" is-published":"")} key={stageId}>
     <div className="sc-stage-row">
      <button type="button" className="sc-stage-toggle" aria-expanded={isOpen} aria-controls={"stage-panel-"+stageId} onClick={()=>toggleStage(stageId)}>
       <span className="sc-stage-number">{stageId}</span>
       <span className="sc-stage-main"><b>المرحلة {stageId}</b><small>{status==="published"&&stage.published===false?"منشورة · توجد تعديلات محلية":status==="published"?"منشورة للاعبين":status==="pending"?"جارٍ التحقق من الإصدار":status==="waiting"?"بانتظار اكتمال الإصدار":"مسودة غير منشورة"}</small></span>
       <span className="sc-difficulty"><span>الصعوبة {stageId} / 24</span><i><em style={{width:(stageId/STAGE_COUNT*100)+"%"}}/></i></span>
       <span className="sc-stage-counts"><span>🌱 {plants.length}</span><span>👾 {monsters.length}</span><span>🧑‍🌾 {farmer?"1":"0"}</span></span>
       <span className={"sc-published-mark"+(published?" is-published":"")} aria-label={published?"منشورة للاعبين":"غير منشورة"}>{published?"✓":"•"}</span>
       <span className="sc-chevron" aria-hidden="true">⌄</span>
      </button>
      <button type="button" className="sc-publish-button" disabled={!canPublish||busyStage!==null} title={isDirty(stageId)?"احفظ مسودة المرحلة أولاً":!previousPublished?"انشر المرحلة السابقة أولاً":!stageHasRequiredRoster(stage)?"تحتاج المرحلة إلى نباتات ووحوش ومزارع منشورة في مكتبة الأصول":published?"المرحلة منشورة بالفعل":"نشر المرحلة"} onClick={()=>publishStage(stageId)}>
       {busyStage===stageId?"جارٍ النشر…":status==="pending"?"قيد التحقق":published&&stage.published!==false?"منشورة":published||status==="waiting"?"إعادة النشر":"نشر المرحلة"}
      </button>
     </div>
     {isOpen&&<div className="sc-stage-panel" id={"stage-panel-"+stageId}>
      <div className="sc-roster-summary">
       <section><h3>نباتات المرحلة <span>{plants.length}</span></h3><RosterPreview entries={plants} assets={assets} type="plant" emptyLabel="لم تتم إضافة نباتات بعد."/></section>
       <section><h3>وحوش المرحلة <span>{monsters.length}</span></h3><RosterPreview entries={monsters} assets={assets} type="monster" emptyLabel="لم تتم إضافة وحوش بعد."/></section>
       <section className="sc-farmer-summary"><h3>مزارع المرحلة</h3>{farmer?<div className="sc-asset-chip"><div className="sc-asset-art">{farmer.previewUrl||farmer.path?<StudioAssetThumbnail asset={farmer} src={farmer.previewUrl||farmer.path} alt={farmer.name||farmer.id}/>:<span>🧑‍🌾</span>}</div><div><b>{farmer.name||farmer.id}</b><small>{farmer.id}</small></div></div>:<p className="sc-empty">لم يتم تعيين مزارع لهذه المرحلة.</p>}</section>
      </div>
      <div className="sc-editor-heading"><b>إدارة محتوى المرحلة {stageId}</b><small>أضف واحذف وعدّل الأصول باستخدام أدوات إدارة النباتات والوحوش الحالية.</small></div>
      <StageRosterManager key={stageId} kind="both" initialStage={stageId} embedded onDirtyChange={dirty=>setStageDirty(stageId,dirty)} onDraftSaved={()=>load({silent:true})}/>
     </div>}
    </article>;
   })}
  </section>}
 </main>;
}
