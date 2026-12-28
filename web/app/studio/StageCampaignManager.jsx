"use client";

import {useCallback,useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {useLocale} from "../LocaleProvider.jsx";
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
  const asset=assets.find(item=>item.type===type&&(type==="plant"?item.id.replace(/-level-\d+$/,"")===entry.id.replace(/-level-\d+$/,""):item.id===entry.id));
  const sources=asset?resolveThumbnailSources({...asset,path:asset.previewUrl||asset.path}):{primarySrc:"",fallbackSrc:""};
  return <div className="sc-asset-chip" key={(entry.key||entry.id)+"-"+index}>
   <div className="sc-asset-art">{sources.primarySrc?<StudioAssetThumbnail asset={asset} src={sources.primarySrc} fallbackSrc={sources.fallbackSrc} alt={asset.name||entry.id}/>:<span>{type==="plant"?"🌱":"👾"}</span>}</div>
   <div><b>{asset?.name||entry.id}</b><small>{entry.id} · ×{entry.count||1}</small></div>
  </div>;
 })}</div>;
}

export default function StageCampaignManager(){
 const {t,locale}=useLocale();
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
 const [releaseInProgress,setReleaseInProgress]=useState(false);

 const load=useCallback(async({silent=false,initial=false}={})=>{
  if(!silent&&!initial){setLoading(true);setError("");}
  try{
   const [configResponse,assetResponse,statusResponse]=await Promise.all([
    fetch("/api/studio/stage-encounters",{cache:"no-store",credentials:"same-origin"}),
    fetch("/api/studio/assets",{cache:"no-store",credentials:"same-origin"}),
    fetch("/api/studio/stage-release?all=1",{cache:"no-store",credentials:"same-origin"})
   ]);
   const [stageData,assetData,statusData]=await Promise.all([configResponse.json(),assetResponse.json(),statusResponse.json()]);
   if(!configResponse.ok)throw Error(t("Unable to load stage settings."));
   if(!assetResponse.ok)throw Error(t("Unable to load the asset library."));
   setConfig({version:stageData.version||1,stages:stageData.stages||{}});
   setAssets(Array.isArray(assetData.assets)?assetData.assets:[]);
   if(statusResponse.ok&&statusData.stages){
    setPublishedStages(statusData.stages);
    setStatusUnavailable(false);
    const latestRun=statusData.latestRun;
    const runActive=["queued","in_progress","requested","waiting","pending"].includes(latestRun?.status);
    setReleaseInProgress(runActive);
    const runCompleted=latestRun?.status==="completed";
    setPendingStages(current=>Object.fromEntries(Object.entries(current).filter(([id])=>statusData.stages[id]?.published!==true&&!runCompleted)));
   }else{
    setStatusUnavailable(true);
    setPublishedStages({});
    if(!silent)throw Error(t("Unable to read player publication status."));
   }
  }catch(e){setError(e.message||t("Stage publication failed. Check the roster and release settings, then try again."));}
  finally{if(!silent||initial)setLoading(false);}
 },[t]);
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
  const publishedPlant=id=>assets.some(asset=>asset.type==="plant"&&asset.status==="published"&&String(asset.id).replace(/-level-\d+$/,"")===String(id).replace(/-level-\d+$/,""));
  const publishedMonster=id=>assets.some(asset=>asset.type==="monster"&&asset.status==="published"&&asset.id===id);
  const publishedFarmer=assets.some(asset=>asset.type==="farmer"&&asset.status==="published"&&asset.id===stage?.farmerId);
  return plants.length>0&&monsters.length>0&&plants.every(entry=>publishedPlant(entry.id))&&monsters.every(entry=>publishedMonster(entry.id))&&publishedFarmer;
 }
 function toggleStage(stageId){
  if(openStage===stageId){
   if(isDirty(stageId)){setError(t("Save the stage draft before collapsing it so edits are not lost."));return;}
   setOpenStage(null);
   return;
  }
  if(openStage!==null&&isDirty(openStage)){setError(t("Save the open stage draft before switching to another stage."));return;}
  setError("");
  setOpenStage(stageId);
 }

 async function syncHudAndRelease(){
  const draft=await loadBattleHudDraft();
  const savedStageKeys=Array.isArray(draft?.changedStages)?[...new Set(draft.changedStages.map(String))]:[];
  const changedStages=savedStageKeys.length?savedStageKeys:Object.keys(draft?.layouts||{});
  if(changedStages.length){
   const layouts=Object.fromEntries(changedStages.filter(key=>draft?.layouts?.[key]).map(key=>[key,draft.layouts[key]]));
   if(Object.keys(layouts).length!==changedStages.length)throw Error(t("The local Battle HUD draft is incomplete. Publication was not started."));
   const hudSync=await fetch("/api/studio/battle-hud",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({operation:"sync-local-draft",layouts,baseLayouts:draft.baseLayouts,headSha:draft.headSha})});
   if(!hudSync.ok)throw Error(t("Could not sync the local Battle HUD draft."));
   await clearBattleHudDraft();
  }
  const sourceSync=await fetch("/api/studio/source-sync",{method:"POST",credentials:"same-origin"});
  if(!sourceSync.ok)throw Error(t("Could not sync local Studio files. The stage draft remains saved."));
  const release=await fetch("/api/studio/release-center",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({operation:"publish"})});
  const releaseResult=await release.json().catch(()=>({}));
  if(!release.ok)throw Error(t("Could not start the player release workflow."));
  return releaseResult;
 }

 async function publishStage(stageId){
  const key=String(stageId),stage=config.stages[key]||EMPTY_STAGE;
  if(busyStage||isDirty(stageId)||statusUnavailable||releaseInProgress)return;
  if(stageId>1&&publishedStages[String(stageId-1)]?.published!==true){
   setError(t("You must publish the previous stage before this one.")+" ("+(stageId-1)+" → "+stageId+")");
   return;
  }
  if(!stageHasRequiredRoster(stage)){
   setError(t("Add at least one plant, one monster group, and assign a farmer before publishing.")+" ("+stageId+")");
   return;
  }
  if(!window.confirm(t("The stage will be prepared for publication. The release syncs current Studio changes, runs checks and a production build, and may include other changes on the source branch. Continue?")+" ("+stageId+")"))return;
  setBusyStage(stageId);setError("");setNotice("");
  try{
   const prepare=await fetch("/api/studio/stage-release",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({stage:stageId})});
   const prepared=await prepare.json().catch(()=>({}));
   if(!prepare.ok){
    const message=prepared.code==="STUDIO_RELEASE_IN_PROGRESS"?t("A Studio release is currently running. Wait for it to finish, then refresh the list."):prepared.code==="PREVIOUS_STAGE_NOT_PUBLISHED"?t("You must publish the previous stage before this one."):prepared.code==="STAGE_RELEASE_BLOCKED"?t("Stage assets must be published in the asset library before the stage can be published."):prepared.code==="STUDIO_GITHUB_TOKEN_MISSING"?t("GitHub release token is not configured."):prepared.code==="STUDIO_LOCAL_WORKSPACE_REQUIRED"?t("Open the local Studio workspace to publish a stage."):t("Stage publication failed. Check the roster and release settings, then try again.");
    throw Error(message);
   }
   setOpenStage(null);
   setConfig(current=>({...current,stages:{...current.stages,[key]:{...(current.stages[key]||EMPTY_STAGE),published:true}}}));
   const release=await syncHudAndRelease();
   setPendingStages(current=>({...current,[key]:Date.now()}));
   setReleaseInProgress(true);
   setNotice(t("Stage publication checks have started. The green check will appear only after the release reaches the player version."));
  }catch(e){setError(e.message);}
  finally{setBusyStage(null);}
 }

 return <main className="stage-campaign" dir={locale==="ar"?"rtl":"ltr"}>
  <header className="sc-header">
   <div><small>{t("FARM VS MONSTERS · STUDIO")}</small><h1>{t("Stage Management")}</h1><p>{t("24 stages ordered by progress and difficulty. Open a stage to manage its plants, monsters, and farmer.")}</p></div>
   <div className="sc-header-actions"><button type="button" onClick={()=>load()} disabled={loading||Boolean(busyStage)}>{t("Refresh list")}</button><Link href="/studio">{t("Back to Studio")}</Link></div>
  </header>
  <div className="sc-legend"><span><i className="sc-check">✓</i> {t("Published for players")}</span><span><i className="sc-dot"/> {t("Draft or waiting for publication")}</span><span>{t("Difficulty progresses from 1 to 24")}</span></div>
  {error&&<div className="sc-error" role="alert">{error}</div>}
  {notice&&<div className="sc-notice" role="status">{notice}</div>}
  {statusUnavailable&&<div className="sc-warning">{t("Could not verify the player release status. Green checks and stage publication are disabled until release status is available.")}</div>}
  {releaseInProgress&&!busyStage&&<div className="sc-warning">{t("A Studio release is currently running. Wait for it to finish, then refresh the list.")}</div>}
  {loading?<div className="sc-loading">{t("Loading stages and asset library…")}</div>:<section className="sc-stage-list" aria-label={t("Stages 1 through 24")}>
   {stageNumbers.map(stageId=>{
    const key=String(stageId),stage=config.stages[key]||EMPTY_STAGE;
    const plants=stage.plants||[],monsters=stage.monsters||[];
    const farmer=stage.farmerId?assetById.get(stage.farmerId):null;
    const status=stageStatus(stageId,stage);
    const published=status==="published";
    const productionStage=publishedStages[String(stageId)]?.stage;
    const hasUnreleasedChanges=published&&JSON.stringify(stage)!==JSON.stringify(productionStage);
    const previousPublished=stageId===1||(publishedStages[String(stageId-1)]?.published===true&&config.stages[String(stageId-1)]?.published===true);
    const canPublish=stageHasRequiredRoster(stage)&&previousPublished&&!isDirty(stageId)&&!statusUnavailable&&!releaseInProgress&&status!=="pending"&&(status!=="published"||hasUnreleasedChanges);
    const isOpen=openStage===stageId;
    return <article className={"sc-stage"+(isOpen?" is-open":"")+(published?" is-published":"")} key={stageId}>
     <div className="sc-stage-row">
      <button type="button" className="sc-stage-toggle" aria-expanded={isOpen} aria-controls={"stage-panel-"+stageId} onClick={()=>toggleStage(stageId)}>
       <span className="sc-stage-number">{stageId}</span>
       <span className="sc-stage-main"><b>{t("Stage")} {stageId}</b><small>{status==="published"&&hasUnreleasedChanges?t("Published · local changes exist"):status==="published"?t("Published for players"):status==="pending"?t("Checking publication"):status==="waiting"?t("Waiting for release to complete"):t("Draft not published")}</small></span>
       <span className="sc-difficulty"><span>{t("Difficulty")} {stageId} / 24</span><i><em style={{width:(stageId/STAGE_COUNT*100)+"%"}}/></i></span>
       <span className="sc-stage-counts"><span>🌱 {activePlants(stage).length}</span><span>👾 {activeMonsters(stage).length}</span><span>🧑‍🌾 {farmer?"1":"0"}</span></span>
       <span className={"sc-published-mark"+(published?" is-published":"")} aria-label={published?t("Published for players"):t("Not published")}>{published?"✓":"•"}</span>
       <span className="sc-chevron" aria-hidden="true">⌄</span>
      </button>
      <button type="button" className="sc-publish-button" disabled={!canPublish||busyStage!==null} title={releaseInProgress?t("A Studio release is currently running. Wait for it to finish, then refresh the list."):isDirty(stageId)?t("Save the stage draft first"):!previousPublished?t("Publish the previous stage first"):!stageHasRequiredRoster(stage)?t("Assign published plants, monsters, and a farmer before publishing"):published?t("Published"):t("Publish stage")} onClick={()=>publishStage(stageId)}>
       {busyStage===stageId?t("Publishing…"):status==="pending"?t("Checking…"):published&&!hasUnreleasedChanges?t("Published"):published?t("Republish stage"):t("Publish stage")}
      </button>
     </div>
     {isOpen&&<div className="sc-stage-panel" id={"stage-panel-"+stageId}>
      <div className="sc-roster-summary">
       <section><h3>{t("Stage plants")} <span>{plants.length}</span></h3><RosterPreview entries={plants} assets={assets} type="plant" emptyLabel={t("No plants added yet.")}/></section>
       <section><h3>{t("Stage monsters")} <span>{monsters.length}</span></h3><RosterPreview entries={monsters} assets={assets} type="monster" emptyLabel={t("No monster groups added yet.")}/></section>
       <section className="sc-farmer-summary"><h3>{t("Stage farmer")}</h3>{farmer?<div className="sc-asset-chip"><div className="sc-asset-art">{farmer.previewUrl||farmer.path?<StudioAssetThumbnail asset={farmer} src={farmer.previewUrl||farmer.path} alt={farmer.name||farmer.id}/>:<span>🧑‍🌾</span>}</div><div><b>{farmer.name||farmer.id}</b><small>{farmer.id}</small></div></div>:<p className="sc-empty">{t("No farmer assigned to this stage.")}</p>}</section>
      </div>
      <div className="sc-editor-heading"><b>{t("Manage stage content")} {stageId}</b><small>{t("Use the existing plant and monster management tools to add, remove, and edit this stage roster.")}</small></div>
      {releaseInProgress&&<div className="sc-warning">{t("Editing is paused while a Studio release is running.")}</div>}
      <StageRosterManager key={stageId} kind="both" initialStage={stageId} embedded readOnly={releaseInProgress} onDirtyChange={dirty=>setStageDirty(stageId,dirty)} onDraftSaved={()=>load({silent:true})}/>
     </div>}
    </article>;
   })}
  </section>}
 </main>;
}
