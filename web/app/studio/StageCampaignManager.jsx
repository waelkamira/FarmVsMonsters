"use client";

import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useLocale} from "../LocaleProvider.jsx";
import StageRosterManager from "./StageRosterManager.jsx";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";
import {resolveThumbnailSources} from "../../game/studio/spriteSheetGrid.mjs";
import {getStageDifficultyRecipe} from "../../game/studio/stageDifficultyRecipes.mjs";
import {findStageRosterAsset} from "../../game/studio/stageRosterAssetLookup.mjs";
import "./stage-campaign.css";

const STAGE_COUNT=24;
const EMPTY_STAGE={plants:[],monsters:[],farmerId:null,published:false};
const activePlants=stage=>(stage?.plants||[]).filter(entry=>entry.visible!==false&&entry.enabled!==false);
const activeMonsters=stage=>(stage?.monsters||[]).filter(entry=>entry.enabled!==false);

function RosterPreview({entries,assets,type,emptyLabel,className="sc-roster-preview"}){
 if(!entries.length)return <p className="sc-empty">{emptyLabel}</p>;
 return <div className={className}>{entries.map((entry,index)=>{
  const asset=findStageRosterAsset(assets,type,entry.id);
  const sources=asset?resolveThumbnailSources(asset):{primarySrc:"",fallbackSrc:""};
  return <div className="sc-asset-chip" key={(entry.key||entry.id)+"-"+index}>
   <div className="sc-asset-art">{sources.primarySrc?<StudioAssetThumbnail asset={asset} src={sources.primarySrc} fallbackSrc={sources.fallbackSrc} alt={asset.name||entry.id}/>:<span>{type==="plant"?"🌱":"👾"}</span>}</div>
   <div><b>{asset?.name||entry.id}</b><small>{entry.id} · ×{entry.count||1}</small></div>
  </div>;
 })}</div>;
}

export default function StageCampaignManager(){
 const {t,locale}=useLocale();
 const router=useRouter();
 const [config,setConfig]=useState({version:1,schemaVersion:"1.0",stages:{}});
 const [assets,setAssets]=useState([]);
 const [battleHudLayouts,setBattleHudLayouts]=useState({});
 const [publishedStages,setPublishedStages]=useState({});
 const [openStage,setOpenStage]=useState(null);
 const [dirtyStages,setDirtyStages]=useState({});
 const [loading,setLoading]=useState(true);
 const [busyStage,setBusyStage]=useState(null);
 const [error,setError]=useState("");
 const [statusUnavailable,setStatusUnavailable]=useState(false);
 const [releaseInProgress,setReleaseInProgress]=useState(false);
 const [editorExpanded,setEditorExpanded]=useState(false);
 const editorDetailsRef=useRef(null);
 const stageTestRef=useRef(null);
 const [testMessage,setTestMessage]=useState("");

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
   setConfig({version:stageData.version||1,schemaVersion:stageData.schemaVersion||"1.0",stages:stageData.stages||{}});
   setAssets(Array.isArray(assetData.assets)?assetData.assets:[]);
   if(statusResponse.ok&&statusData.stages){
    setPublishedStages(statusData.stages);
    setStatusUnavailable(false);
    const latestRun=statusData.latestRun;
    const runActive=["queued","in_progress","requested","waiting","pending"].includes(latestRun?.status);
    setReleaseInProgress(runActive);
   }else{
    setStatusUnavailable(true);
    setPublishedStages({});
    if(!silent)throw Error(t("Unable to read player publication status."));
   }
  }catch(e){setError(e.message||t("Stage publication failed. Check the roster and release settings, then try again."));}
  finally{if(!silent||initial)setLoading(false);}
 },[t]);
 useEffect(()=>{void Promise.resolve().then(()=>load({silent:true,initial:true}));},[load]);
 useEffect(()=>{
  let active=true;
  fetch("/api/studio/battle-hud?stage=1&preview=1",{cache:"no-store",credentials:"same-origin"})
   .then(response=>{if(!response.ok)throw new Error("Unable to load Battle HUD backgrounds.");return response.json();})
   .then(payload=>{if(active)setBattleHudLayouts(payload.backgrounds&&typeof payload.backgrounds==="object"?payload.backgrounds:{});})
   .catch(()=>{if(active)setBattleHudLayouts({});});
  return()=>{active=false;};
 },[]);

 const stageNumbers=useMemo(()=>Array.from({length:STAGE_COUNT},(_,index)=>index+1),[]);

 function isDirty(stageId){return dirtyStages[String(stageId)]===true;}
 function setStageDirty(stageId,dirty){setDirtyStages(current=>({...current,[String(stageId)]:dirty}));}
 function stageStatus(stageId,stage){
  if(publishedStages[String(stageId)]?.published===true)return "published";
  if(stage?.published===true)return "waiting";
  return "draft";
 }
 function stageHasRequiredRoster(stage){
  // This is a roster-completeness check only. Asset lifecycle and file integrity
  // are authoritative on the server; do not hide the publish action for testing assets.
  return activePlants(stage).length>0&&activeMonsters(stage).length>0&&Boolean(stage?.farmerId);
 }

 function toggleStage(stageId){
  if(openStage===stageId){
   if(isDirty(stageId)){setError(t("Save the stage draft before collapsing it so edits are not lost."));return;}
   setEditorExpanded(false);
   setOpenStage(null);
   return;
  }
  if(openStage!==null&&isDirty(openStage)){setError(t("Save the open stage draft before switching to another stage."));return;}
  setError("");
  setEditorExpanded(false);
  setOpenStage(stageId);
 }

 async function publishStage(stageId){
  const key=String(stageId),stage=config.stages[key]||EMPTY_STAGE;
  if(busyStage||isDirty(stageId)||statusUnavailable||releaseInProgress)return;
  if(stageId>1&&(publishedStages[String(stageId-1)]?.published!==true||config.stages[String(stageId-1)]?.published!==true)){
   setError(t("You must publish the previous stage before this one.")+" ("+(stageId-1)+" → "+stageId+")");
   return;
  }
  if(!stageHasRequiredRoster(stage)){
   setError(t("Add at least one plant, one monster group, and assign a farmer before publishing.")+" ("+stageId+")");
   return;
  }
  if(!window.confirm(t("The stage will be prepared for publication. The release syncs current Studio changes, runs checks and a production build, and may include other changes on the source branch. Continue?")+" ("+stageId+")"))return;
  setBusyStage(stageId);setError("");
  try{
   const prepare=await fetch("/api/studio/stage-release",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({stage:stageId})});
   const prepared=await prepare.json().catch(()=>({}));
   if(!prepare.ok){
    const baseMessage=prepared.code==="STUDIO_RELEASE_IN_PROGRESS"?t("A Studio release is currently running. Wait for it to finish, then refresh the list."):prepared.code==="PREVIOUS_STAGE_NOT_PUBLISHED"?t("You must publish the previous stage before this one."):prepared.code==="STAGE_RELEASE_BLOCKED"?t("Stage assets must be published in the asset library before the stage can be published."):prepared.code==="STUDIO_GITHUB_TOKEN_MISSING"?t("GitHub release token is not configured."):prepared.code==="STUDIO_LOCAL_WORKSPACE_REQUIRED"?t("Open the local Studio workspace to publish a stage."):t("Stage publication failed. Check the roster and release settings, then try again.");
    const blockerMessages=(Array.isArray(prepared.errors)?prepared.errors:[]).map(blocker=>{
     const label=blocker.code==="ASSET_NOT_PUBLISHED"?t("Required asset is not published"):blocker.code==="ASSET_INTEGRITY_FAILED"||blocker.code==="ASSET_FILE_UNVERIFIED"?t("Required asset files need repair"):blocker.code==="ASSET_MOTION_UNREVIEWED"?t("Required asset motion needs review"):blocker.code==="ASSET_REFERENCE_UNRESOLVED"?t("Required asset has an unresolved dependency"):blocker.code==="STAGE_FARMER_REQUIRED"?t("Assign a farmer to this stage."):blocker.code==="STAGE_ASSET_MISSING"?t("A stage roster asset is missing from the asset library"):blocker.message||t("Stage publication failed. Check the roster and release settings, then try again.");
     const identity=blocker.assetId||blocker.targetId||(blocker.missingPlants||blocker.missingMonsters||blocker.missingFarmers||[]).join(", ");
     return label+(identity?" ("+identity+")":"");
    }).filter(Boolean);
    throw Error([baseMessage,...blockerMessages].join(" · "));
   }
   setEditorExpanded(false);
   setOpenStage(null);
   setConfig(current=>({...current,stages:{...current.stages,[key]:{...(current.stages[key]||EMPTY_STAGE),published:true}}}));
   try{window.sessionStorage.setItem("fvm:stage-publish-request",JSON.stringify({stageId:String(stageId),createdAt:Date.now()}));}catch{}
   router.push("/studio/release?stagePublish=1&stage="+stageId);
  }catch(e){setError(e.message);}
  finally{setBusyStage(null);}
 }

 function openRosterEditor(){
  if(!editorDetailsRef.current)return;
  setEditorExpanded(true);
  editorDetailsRef.current.open=true;
  editorDetailsRef.current.scrollIntoView({behavior:"smooth",block:"start"});
 }

 const selectedStageId=openStage;
 const selectedKey=String(selectedStageId??1);
 const selectedStage=selectedStageId===null?null:(config.stages[selectedKey]||EMPTY_STAGE);
 const selectedPlants=activePlants(selectedStage||EMPTY_STAGE);
 const selectedMonsters=activeMonsters(selectedStage||EMPTY_STAGE);
 const selectedFarmer=findStageRosterAsset(assets,"farmer",selectedStage?.farmerId);
 const selectedFarmerSources=selectedFarmer?resolveThumbnailSources(selectedFarmer):{primarySrc:"",fallbackSrc:""};
 const selectedStatus=selectedStage?stageStatus(selectedStageId,selectedStage):"draft";
 const selectedPublished=selectedStatus==="published";
 const selectedProductionStage=publishedStages[String(selectedStageId)]?.stage;
 const selectedHasUnreleasedChanges=selectedPublished&&JSON.stringify(selectedStage)!==JSON.stringify(selectedProductionStage);
 const selectedPreviousPublished=selectedStageId===1||(publishedStages[String(selectedStageId-1)]?.published===true&&config.stages[String(selectedStageId-1)]?.published===true);
 const selectedCanPublish=Boolean(selectedStage&&stageHasRequiredRoster(selectedStage)&&selectedPreviousPublished&&!isDirty(selectedStageId)&&!statusUnavailable&&!releaseInProgress&&(selectedStatus!=="published"||selectedHasUnreleasedChanges));
 const selectedRecipe=getStageDifficultyRecipe(selectedStageId||1);
 const selectedBattlefieldBackground=battleHudLayouts[selectedKey]||"";
 const selectedPlantAssets=selectedPlants.map(entry=>({entry,asset:findStageRosterAsset(assets,"plant",entry.id)}));
 const selectedPlantRoleCounts=selectedPlantAssets.reduce((counts,item)=>{const mode=item.asset?.combat?.mode||"unknown";counts[mode]=(counts[mode]||0)+1;return counts;},{});
 const selectedMonsterTotal=selectedMonsters.reduce((sum,entry)=>sum+Math.max(0,Number(entry.count)||0),0);
 const selectedMonsterTypes=new Set(selectedMonsters.map(entry=>String(entry.id||"").toLowerCase())).size;
 const selectedWaveCount=new Set(selectedMonsters.map(entry=>Math.max(1,Number(entry.wave)||1))).size;
 const selectedPlantLimit=selectedPlants.reduce((sum,entry)=>sum+Math.max(0,Number(entry.count)||0),0);
 const selectedUsablePlantLimit=selectedPlants.reduce((sum,entry)=>sum+(entry.unlocked!==false?Math.max(0,Number(entry.count)||0):0),0);
 const selectedWarnings=[
  !selectedMonsters.length?t("Add at least one monster group."):null,
  !selectedPlants.length?t("Add at least one plant type."):null,
  selectedPlantLimit>0&&selectedUsablePlantLimit===0?t("No unlocked plants are available.")+" "+t("Assigned plant placement limit")+": "+selectedPlantLimit+" · "+t("Usable plant placement capacity")+": 0":null,
  !selectedFarmer?t("Assign a farmer to this stage."):null,
  !selectedBattlefieldBackground?t("Choose this stage background in Battle HUD."):null,
  selectedMonsters.length&&selectedWaveCount<selectedRecipe.targetWaveCount?t("Configured waves are below the recipe target."):null
 ].filter(Boolean);

 return <main className="stage-campaign" dir={locale==="ar"?"rtl":"ltr"}>
  <header className="sc-topbar">
   <Link href="/studio" className="sc-brand" aria-label="FarmVsMonsters Studio home">
    <span className="sc-brand-mark" aria-hidden="true">FvM</span>
    <span className="sc-brand-copy"><strong>Farm vs Monsters</strong><small>STUDIO WORKSPACE</small></span>
   </Link>
   <nav className="sc-main-nav" aria-label={t("Main navigation")}>
    <Link href="/studio">{t("Home")}</Link>
    <Link href="/studio/stages/monsters">{t("Monsters")}</Link>
    <Link href="/studio/stages/plants">{t("Plants")}</Link>
    <Link href="/studio/stages" className="is-active" aria-current="page">{t("Stages")}</Link>
    <Link href="/settings">{t("Settings")}</Link>
   </nav>
   <div className="sc-topbar-actions"><span className="sc-mode-badge">STUDIO MODE</span><span className="sc-profile-mark" aria-hidden="true">✦</span></div>
  </header>

  <div className="sc-shell">
   <aside className="sc-sidebar">
    <div className="sc-sidebar-heading"><div><small>CAMPAIGN MAP</small><h2>{t("Stages")}</h2></div><span className="sc-stage-total">24</span></div>
    <p className="sc-sidebar-intro">{t("Difficulty progresses from 1 to 24")}</p>
    {loading?<div className="sc-loading">{t("Loading stages and asset library…")}</div>:<div className="sc-stage-list" aria-label={t("Stages 1 through 24")}>
     {stageNumbers.map(stageId=>{
      const key=String(stageId),stage=config.stages[key]||EMPTY_STAGE;
      const status=stageStatus(stageId,stage);
      const published=status==="published";
      const productionStage=publishedStages[String(stageId)]?.stage;
      const hasUnreleasedChanges=published&&JSON.stringify(stage)!==JSON.stringify(productionStage);
      const previousPublished=stageId===1||(publishedStages[String(stageId-1)]?.published===true&&config.stages[String(stageId-1)]?.published===true);
      const isOpen=openStage===stageId;
      const locked=stageId>1&&!previousPublished;
      const stageBackground=battleHudLayouts[key]||"";
      return <article className={"sc-stage"+(isOpen?" is-open":"")+(published?" is-published":"")+(locked?" is-locked":"")} key={stageId}>
       <button type="button" className="sc-stage-toggle" style={stageBackground?{"--sc-stage-background":`url("${stageBackground}")`}:undefined} aria-expanded={isOpen} aria-controls={isOpen?"stage-panel-"+stageId:undefined} onClick={()=>toggleStage(stageId)}>
        <span className="sc-stage-number">{String(stageId).padStart(2,"0")}</span>
        <span className="sc-stage-main"><b>{t("Stage")} {stageId}</b><small>{status==="published"&&hasUnreleasedChanges?t("Published · local changes exist"):status==="published"?t("Published for players"):locked?t("Locked until previous stage is published"):status==="waiting"?t("Waiting for release to complete"):t("Draft not published")}</small></span>
        <span className="sc-difficulty"><span dir="ltr">{stageId} / 24</span><i><em style={{width:(stageId/STAGE_COUNT*100)+"%"}}/></i></span>
        <span className={"sc-published-mark"+(published?" is-published":"")+(locked?" is-locked":"")} aria-label={published?t("Published for players"):locked?t("Locked"):t("Not published")}>{published?"✓":locked?"🔒":"•"}</span>
       </button>
      </article>;
     })}
    </div>}
    <div className="sc-sidebar-legend"><span><i className="sc-check">✓</i>{t("Published")}</span><span><i className="sc-lock">⌑</i>{t("Locked")}</span></div>
   </aside>

   <section className="sc-main">
    {error&&<div className="sc-error" role="alert">{error}</div>}
    {statusUnavailable&&<div className="sc-warning">{t("Could not verify the player release status. Green checks and stage publication are disabled until release status is available.")}</div>}
    {releaseInProgress&&!busyStage&&<div className="sc-warning">{t("A Studio release is currently running. Wait for it to finish, then refresh the list.")}</div>}
    {loading?<div className="sc-loading sc-main-loading">{t("Loading stage details…")}</div>:selectedStage?(
     selectedStageId!==null?<div className="sc-stage-panel sc-stage-one" id={"stage-panel-"+selectedStageId}>
      <header className="sc-stage-hero">
       <div className="sc-stage-seal"><span>{String(selectedStageId).padStart(2,"0")}</span><small>STAGE</small></div>
       <div className="sc-stage-hero-copy"><small>CAMPAIGN · STAGE {String(selectedStageId).padStart(2,"0")}</small><h1>{t("Stage")} {selectedStageId} — {selectedStageId===1?t("The Beginning"):t("Stage overview")}</h1><p>{t("Manage the stage roster, inherited difficulty recipe, and release readiness.")}</p></div>
       <div className="sc-stage-hero-side"><span className="sc-prototype-badge">{selectedStageId===1?t("Prototype recipe"):t("Difficulty")}</span><strong dir="ltr">{String(selectedStageId).padStart(2,"0")} <i>/</i> 24</strong><small>{selectedPublished?t("Published for players"):t("Not published yet")}</small><button type="button" className="sc-preview-button" onClick={()=>document.getElementById("sc-stage-preview")?.scrollIntoView({behavior:"smooth",block:"center"})}>{t("Preview stage")}</button></div>
      </header>

      <div className="sc-overview-grid">
       <section className="sc-preview-card" id="sc-stage-preview">
        <div className="sc-section-heading sc-battlefield-heading"><div><small>FIELD PREVIEW</small><h2>{t("Stage battlefield")}</h2></div><span>{t("Empty preview · no characters")}</span><button type="button" className="sc-battle-test-button" disabled={releaseInProgress} onClick={()=>{setTestMessage("");stageTestRef.current?.testStage();}}>{t("Test battle")}</button></div>{testMessage&&<p className="sc-battle-test-message" role="status">{testMessage}</p>}
        <div className="sc-battlefield-preview" style={selectedBattlefieldBackground?{backgroundImage:`url("${selectedBattlefieldBackground}")`}:undefined} role="img" aria-label={t("Empty farm battlefield background without monsters, plant units, or farmers")}>
         <span className="sc-preview-corner">{t("STAGE")} {String(selectedStageId).padStart(2,"0")}</span>
         <span className="sc-preview-caption">{t("Farm battlefield")}</span>
        </div>
       </section>

       <section className="sc-recipe-card">
        <div className="sc-section-heading"><div><small>DIFFICULTY RECIPE</small><h2>{t("Stage recipe")}</h2></div><span>{t("Inherited defaults")}</span></div>
        <div className="sc-recipe-grid">
         <div className="sc-recipe-stat"><small>{t("Target waves")}</small><strong>{selectedRecipe.targetWaveCount??"—"}</strong><em>{t("waves")}</em></div>
         <div className="sc-recipe-stat"><small>{t("Default monsters per group")}</small><strong>{selectedRecipe.monster.count}</strong><em>{t("monsters")}</em></div>
         <div className="sc-recipe-stat"><small>{t("Monster spawn interval")}</small><strong>{selectedRecipe.monster.spawnIntervalMs/1000}</strong><em>{t("seconds")}</em></div>
         <div className="sc-recipe-stat"><small>{t("First spawn delay")}</small><strong>{selectedRecipe.monster.firstSpawnDelayMs/1000}</strong><em>{t("seconds")}</em></div>
         <div className="sc-recipe-stat"><small>{t("Default plants per entry")}</small><strong>{selectedRecipe.plant.count}</strong><em>{t("plants")}</em></div>
         <div className="sc-recipe-stat"><small>{t("Default monster wave")}</small><strong>{selectedRecipe.monster.wave}</strong><em>{t("wave")}</em></div>
        </div>
        <div className="sc-plant-defaults"><span>{t("New plant defaults")}</span><b>{selectedRecipe.plant.visible&&selectedRecipe.plant.unlocked&&selectedRecipe.plant.enabled?t("Visible, unlocked, and enabled"):t("Custom plant settings")}</b></div>
        <div className="sc-recipe-multipliers">
         <div><span>{t("Health")}</span><b>{selectedRecipe.monster.hpMultiplier}×</b></div>
         <div><span>{t("Speed")}</span><b>{selectedRecipe.monster.speedMultiplier}×</b></div>
         <div><span>{t("Damage")}</span><b>{selectedRecipe.monster.damageMultiplier}×</b></div>
         <div><span>{t("Attack interval")}</span><b>{selectedRecipe.monster.attackIntervalMultiplier}×</b></div>
        </div>
        <div className="sc-recipe-multipliers sc-recipe-plant-multipliers">
         <div><span>{t("Plant health")}</span><b>{selectedRecipe.plant.hpMultiplier}×</b></div>
         <div><span>{t("Plant damage")}</span><b>{selectedRecipe.plant.damageMultiplier}×</b></div>
         <div><span>{t("Plant attack count")}</span><b>{selectedRecipe.plant.attackCountMultiplier}×</b></div>
         <div><span>{t("Plant attack interval")}</span><b>{selectedRecipe.plant.attackIntervalMultiplier}×</b></div>
         <div><span>{t("Plant energy cost")}</span><b>{selectedRecipe.plant.energyCostMultiplier}×</b></div>
         <div><span>{t("Plant recharge")}</span><b>{selectedRecipe.plant.cooldownMultiplier}×</b></div>
         <div><span>{t("Plant range")}</span><b>{selectedRecipe.plant.rangeMultiplier}×</b></div>
         <div><span>{t("Plant range bonus")}</span><b>+{selectedRecipe.plant.rangeStageBonus} {t("cells")}</b></div>
         <div><span>{t("Projectile speed")}</span><b>{selectedRecipe.plant.projectileSpeedMultiplier}×</b></div>
         <div><span>{t("Energy output")}</span><b>{selectedRecipe.plant.energyAmountMultiplier}×</b></div>
        </div>
        <p className="sc-recipe-description">{locale==="ar"?selectedRecipe.descriptionAr:selectedRecipe.description}</p>
        <p className="sc-recipe-note">{t("Stage defaults are inherited by new roster entries. Existing entries keep their saved overrides; the original library asset is never modified.")}</p>
       </section>
      </div>

      <div className="sc-roster-placeholder-grid">
       <section className="sc-placeholder-panel">
        <div className="sc-section-heading"><div><small>PLANT ROSTER</small><h2>{t("Stage plants")}</h2></div><span>{selectedPlants.length} {t("saved groups")}</span></div>
        <div className="sc-stage-roster-content">
         <RosterPreview entries={selectedPlants} assets={assets} type="plant" emptyLabel={t("No plants added yet.")} className="sc-roster-preview sc-stage-roster-preview sc-stage-roster-preview--plants"/>
         {selectedPlants.length<4&&<button type="button" className="sc-stage-roster-add-slot" onClick={openRosterEditor}><span>＋</span><b>{t("Add plant")}</b></button>}
        </div>
       </section>
       <section className="sc-placeholder-panel">
        <div className="sc-section-heading"><div><small>MONSTER GROUPS</small><h2>{t("Stage monsters")}</h2></div><span>{selectedMonsters.length} {t("saved groups")}</span></div>
        <div className="sc-stage-roster-content">
         <RosterPreview entries={selectedMonsters} assets={assets} type="monster" emptyLabel={t("No monster groups added yet.")} className="sc-roster-preview sc-stage-roster-preview sc-stage-roster-preview--monsters"/>
         {selectedMonsters.length<3&&<button type="button" className="sc-stage-roster-add-slot" onClick={openRosterEditor}><span>＋</span><b>{t("Add monster group")}</b></button>}
        </div>
       </section>
       <section className="sc-placeholder-panel sc-farmer-placeholder">
        <div className="sc-section-heading"><div><small>FARMER SLOT</small><h2>{t("Stage farmer")}</h2></div><span>{selectedStage.farmerId?1:0} / 1</span></div>
        {selectedFarmer?<div className="sc-stage-farmer-card"><div className="sc-stage-farmer-art">{selectedFarmer.previewUrl||selectedFarmer.path?<StudioAssetThumbnail asset={selectedFarmer} src={selectedFarmerSources.primarySrc} fallbackSrc={selectedFarmerSources.fallbackSrc} alt={selectedFarmer.name||selectedFarmer.id}/>:<span>🧑‍🌾</span>}</div><div><b>{selectedFarmer.name||selectedFarmer.id}</b><small>{selectedFarmer.id}</small><strong>{t("Assigned")}</strong></div></div>:<button type="button" className="sc-stage-roster-add-slot sc-stage-roster-add-slot--farmer" onClick={openRosterEditor}><span>＋</span><b>{t("Assign a farmer")}</b></button>}
       </section>
      </div>

      <section className="sc-difficulty-analysis">
       <div className="sc-analysis-head"><div><small>STAGE COMPOSITION ANALYSIS</small><h2>{t("Stage composition and readiness")}</h2></div><span>{t("Stage")} <b dir="ltr">{selectedStageId||1} / 24</b></span></div>
       <div className="sc-analysis-progress"><div><span>{t("Campaign progression")}</span><strong>{(((selectedStageId||1)/STAGE_COUNT)*100).toFixed(1)}%</strong></div><i><em style={{width:(((selectedStageId||1)/STAGE_COUNT)*100)+"%"}}/></i></div>
       <div className="sc-analysis-grid">
        <div><span>{t("Monster groups")}</span><b>{selectedMonsters.length}</b></div>
        <div><span>{t("Total monsters")}</span><b>{selectedMonsterTotal}</b></div>
        <div><span>{t("Monster variety")}</span><b>{selectedMonsterTypes}</b></div>
        <div><span>{t("Configured waves")}</span><b>{selectedWaveCount} / {selectedRecipe.targetWaveCount}</b></div>
        <div><span>{t("Plant types")}</span><b>{selectedPlants.length}</b></div>
        <div><span>{t("Assigned plant placement limit")}</span><b>{selectedPlantLimit}</b></div>
        <div><span>{t("Usable plant placement capacity")}</span><b>{selectedUsablePlantLimit}</b></div>
        <div><span>{t("Projectile plants")}</span><b>{selectedPlantRoleCounts.projectile||0}</b></div>
        <div><span>{t("Defensive plants")}</span><b>{(selectedPlantRoleCounts.blocker||0)+(selectedPlantRoleCounts.contact||0)+(selectedPlantRoleCounts.melee||0)}</b></div>
        <div><span>{t("Energy producers")}</span><b>{selectedPlantRoleCounts.energy||0}</b></div>
        <div><span>{t("Farmer")}</span><b>{selectedFarmer?t("Assigned"):"—"}</b></div>
       </div>
       <div className="sc-analysis-warnings">
        <strong>{t("Readiness warnings")}</strong>
        {selectedWarnings.length?<ul>{selectedWarnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul>:<p>{t("No composition warnings detected. Release checks still verify publication status and asset readiness.")}</p>}
       </div>
       <p>{t("Pressure is summarized from configured monster groups and waves; defensive capacity is summarized from selected plant roles and placement limits. This is a roster analysis, not a simulated balance score.")}</p>
      </section>

      <div className="sc-stage-actions">
       <button type="button" className="sc-secondary-action" onClick={openRosterEditor}>{t("Open editor to manage and save")}</button>
       <button type="button" className="sc-publish-button" disabled={!selectedCanPublish||busyStage!==null} title={releaseInProgress?t("A Studio release is currently running. Wait for it to finish, then refresh the list."):isDirty(selectedStageId)?t("Save the stage draft first"):!selectedPreviousPublished?t("Publish the previous stage first"):!stageHasRequiredRoster(selectedStage)?t("Add plants, monsters, and assign a farmer before publishing"):selectedPublished?t("Published"):t("Publish stage")} onClick={()=>publishStage(selectedStageId)}>
        {busyStage===selectedStageId?t("Publishing…"):selectedPublished&&!selectedHasUnreleasedChanges?t("Published"):selectedPublished?t("Republish stage"):t("Publish stage")}
       </button>
      </div>

      <details className="sc-editor-details" ref={editorDetailsRef} onToggle={event=>setEditorExpanded(event.currentTarget.open)}>
       <summary><span>{t("Open the actual stage content editor")}</span><small>{t("Plant and monster libraries, farmer assignment, roster settings, and save controls")}</small></summary>
       {releaseInProgress&&<div className="sc-warning">{t("Editing is paused while a Studio release is running.")}</div>}
       <StageRosterManager ref={stageTestRef} key={selectedStageId} kind="both" initialStage={selectedStageId} embedded initialAssets={assets} readOnly={releaseInProgress} onDirtyChange={dirty=>setStageDirty(selectedStageId,dirty)} onDraftSaved={()=>load({silent:true})} onTestMessage={setTestMessage}/>
      </details>
     </div>:<div className="sc-stage-panel sc-legacy-stage" id={"stage-panel-"+selectedStageId}>
      <header className="sc-stage-hero sc-stage-hero--compact"><div className="sc-stage-seal"><span>{String(selectedStageId).padStart(2,"0")}</span><small>STAGE</small></div><div className="sc-stage-hero-copy"><small>CAMPAIGN · STAGE {String(selectedStageId).padStart(2,"0")}</small><h1>{t("Stage")} {selectedStageId}</h1><p>{t("Manage the published roster and stage settings.")}</p></div><div className="sc-stage-hero-side"><strong>{String(selectedStageId).padStart(2,"0")} <i>/</i> 24</strong><small>{selectedPublished?t("Published for players"):t("Draft not published")}</small></div></header>
      <section className="sc-preview-card sc-stage-battlefield-card"><div className="sc-section-heading"><div><small>FIELD PREVIEW</small><h2>{t("Stage battlefield")}</h2></div><span>{t("Battle HUD background")}</span></div><div className="sc-battlefield-preview" style={selectedBattlefieldBackground?{backgroundImage:`url("${selectedBattlefieldBackground}")`}:undefined} role="img" aria-label={t("Stage battlefield background")}/></section>
      <div className="sc-roster-summary">
       <section><h3>{t("Stage plants")} <span>{selectedPlants.length}</span></h3><RosterPreview entries={selectedPlants} assets={assets} type="plant" emptyLabel={t("No plants added yet.")}/></section>
       <section><h3>{t("Stage monsters")} <span>{selectedMonsters.length}</span></h3><RosterPreview entries={selectedMonsters} assets={assets} type="monster" emptyLabel={t("No monster groups added yet.")}/></section>
       <section className="sc-farmer-summary"><h3>{t("Stage farmer")}</h3>{selectedFarmer?<div className="sc-asset-chip"><div className="sc-asset-art">{selectedFarmerSources.primarySrc?<StudioAssetThumbnail asset={selectedFarmer} src={selectedFarmerSources.primarySrc} fallbackSrc={selectedFarmerSources.fallbackSrc} alt={selectedFarmer.name||selectedFarmer.id}/>:<span>🧑‍🌾</span>}</div><div><b>{selectedFarmer.name||selectedFarmer.id}</b><small>{selectedFarmer.id}</small></div></div>:<p className="sc-empty">{t("No farmer assigned to this stage.")}</p>}</section>
      </div>
      <div className="sc-editor-heading"><b>{t("Manage stage content")} {selectedStageId}</b><small>{t("Use the existing plant and monster management tools to add, remove, and edit this stage roster.")}</small></div>
      {releaseInProgress&&<div className="sc-warning">{t("Editing is paused while a Studio release is running.")}</div>}
      <StageRosterManager key={selectedStageId} kind="both" initialStage={selectedStageId} embedded initialAssets={assets} readOnly={releaseInProgress} onDirtyChange={dirty=>setStageDirty(selectedStageId,dirty)} onDraftSaved={()=>load({silent:true})}/>
      <div className="sc-stage-actions"><button type="button" className="sc-publish-button" disabled={!selectedCanPublish||busyStage!==null} onClick={()=>publishStage(selectedStageId)}>{busyStage===selectedStageId?t("Publishing…"):selectedPublished&&!selectedHasUnreleasedChanges?t("Published"):selectedPublished?t("Republish stage"):t("Publish stage")}</button></div>
     </div>
    ):<div className="sc-empty-selection"><span>✦</span><h2>{t("Select a stage")}</h2><p>{t("Choose one of the 24 stages from the campaign list.")}</p></div>}
   </section>
  </div>
 </main>;
}
