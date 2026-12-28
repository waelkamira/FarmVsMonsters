import {NextResponse} from "next/server.js";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
import {normalizeStageEncounterConfig} from "../../../../game/studio/stageEncounterConfig.mjs";
import {getStudioStorageDriver} from "../../../../game/studio/storageDriver.mjs";
import {readLocalJsonSnapshot,writeLocalJsonAtomically,withLocalStudioStateLock} from "../../../../game/studio/localJsonStore.mjs";
import {auditStudioStoredFiles} from "../../../../game/studio/storedFileAudit.mjs";
import {evaluateStagePublishPrerequisites} from "../../../../game/studio/stageReleaseGate.mjs";
import {readFile} from "node:fs/promises";
import path from "node:path";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const REPOSITORY=process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
const SOURCE_BRANCH=process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
const CONFIG_PATH="web/game/data/stageEncounterConfig.json";
const authorized=req=>verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",req.cookies.get(COOKIE)?.value||"");
const headers=token=>({Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"});
function parseStageId(value){
 const stageId=typeof value==="number"&&Number.isInteger(value)?String(value):typeof value==="string"?value:"";
 if(!/^(?:[1-9]|[1-9][0-9]|100)$/.test(stageId))throw new TypeError("Stage ID must be an integer from 1 through 100.");
 return stageId;
}
async function github(token,url,options={}){
 const response=await fetch(url,{...options,headers:{...headers(token),...(options.headers||{})},cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){
  const error=new Error(data.message||"GitHub request failed ("+response.status+").");
  error.status=response.status;
  throw error;
 }
 return data;
}
const canonicalAssetId=id=>String(id||"").toLowerCase().replace(/-level-\d+$/,"");
async function getLatestStudioReleaseRun(token){
 const runs=await github(token,"https://api.github.com/repos/"+REPOSITORY+"/actions/workflows/studio-release.yml/runs?branch=main&per_page=1");
 return runs.workflow_runs?.[0]||null;
}
function isStudioReleaseActive(run){return ["queued","in_progress","requested","waiting","pending"].includes(run?.status);}

async function readBranchJson(token,branch,relativePath,fallback){
 try{
  const meta=await github(token,"https://api.github.com/repos/"+REPOSITORY+"/contents/"+relativePath+"?ref="+encodeURIComponent(branch));
  let encoded=typeof meta.content==="string"?meta.content.trim():"";
  if(!encoded&&meta.sha){
   const blob=await github(token,"https://api.github.com/repos/"+REPOSITORY+"/git/blobs/"+meta.sha);
   encoded=String(blob.content||"").replace(/\s/g,"");
  }
  if(!encoded)throw new Error("Studio branch returned an empty JSON file: "+relativePath);
  return JSON.parse(Buffer.from(encoded,"base64").toString("utf8"));
 }catch(error){if(error.status===404&&fallback!==undefined)return fallback;throw error;}
}
async function publishedConfig(token,branch=SOURCE_BRANCH){
 const data=await github(token,"https://api.github.com/repos/"+REPOSITORY+"/contents/"+CONFIG_PATH+"?ref="+encodeURIComponent(branch));
 let encoded=typeof data.content==="string"?data.content.trim():"";
 if(!encoded&&data.sha){
  const blob=await github(token,"https://api.github.com/repos/"+REPOSITORY+"/git/blobs/"+data.sha);
  encoded=String(blob.content||"").replace(/\s/g,"");
 }
 if(!encoded)throw new Error("Stage configuration source is empty or unreadable.");
 return {config:normalizeStageEncounterConfig(JSON.parse(Buffer.from(encoded,"base64").toString("utf8"))),sha:data.sha};
}
export async function GET(req){
 if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 try{
  const token=process.env.STUDIO_GITHUB_TOKEN;
  if(!token)throw new Error("STUDIO_GITHUB_TOKEN is not configured.");
  const url=new URL(req.url);
  if(url.searchParams.get("all")==="1"){
   const [release,registry,workflowRuns]=await Promise.all([
    publishedConfig(token,"main"),
    readBranchJson(token,"main","web/game/data/studioAssetRegistry.json",{version:1,assets:[]}),
    getLatestStudioReleaseRun(token)
   ]);
   const assets=Array.isArray(registry.assets)?registry.assets:[];
   const findPublishedAsset=(id,type)=>assets.find(asset=>asset?.type===type&&(type==="plant"?canonicalAssetId(asset.id)===canonicalAssetId(id):String(asset.id||"").toLowerCase()===String(id||"").toLowerCase()))||null;
   const stages={};
   let previousPublished=true;
   for(let number=1;number<=24;number++){
    const id=String(number),stage=release.config.stages[id]||null;
    const plants=(stage?.plants||[]).filter(entry=>entry.visible!==false&&entry.enabled!==false);
    const monsters=(stage?.monsters||[]).filter(entry=>entry.enabled!==false);
    const farmer=stage?.farmerId?findPublishedAsset(stage.farmerId,"farmer"):null;
    const plantsPublished=plants.length>0&&plants.every(entry=>findPublishedAsset(entry.id,"plant")?.status==="published");
    const monstersPublished=monsters.length>0&&monsters.every(entry=>findPublishedAsset(entry.id,"monster")?.status==="published");
    const farmerPublished=farmer?.type==="farmer"&&farmer.status==="published";
    const published=previousPublished&&stage?.published===true&&plantsPublished&&monstersPublished&&farmerPublished;
    stages[id]={published,plants:plants.length,monsters:monsters.length,farmerId:stage?.farmerId||null,stage:stage?{...stage}:null};
    previousPublished=published;
   }
   const latestRun=workflowRuns;
   return NextResponse.json({stages,releaseSha:release.sha,releaseBranch:"main",latestRun:latestRun?{id:latestRun.id,status:latestRun.status,conclusion:latestRun.conclusion,createdAt:latestRun.created_at}:null},{headers:{"Cache-Control":"no-store"}});
  }
  let stageId;
  try{stageId=parseStageId(new URL(req.url).searchParams.get("stage")??"1");}
  catch(error){return NextResponse.json({error:error.message,code:"INVALID_STAGE_ID"},{status:400});}
  const [source,release,plantCatalog,monsterCatalog,registry]=await Promise.all([
   publishedConfig(token,SOURCE_BRANCH),publishedConfig(token,"main"),
   readBranchJson(token,SOURCE_BRANCH,"web/public/assets/studio-plant-catalog.json",{version:1,plants:[]}),
   readBranchJson(token,SOURCE_BRANCH,"web/public/assets/studio-monster-catalog.json",{version:1,monsters:[]}),
   readBranchJson(token,SOURCE_BRANCH,"web/game/data/studioAssetRegistry.json",{version:1,assets:[]})
  ]);
  const draft=source.config;
  const stage=draft.stages[stageId]||null;
  const publishedStage=release.config.stages[stageId]||null;
  const stagePlantIds=new Set((stage?.plants||[]).map(x=>canonicalAssetId(x.id)));
  const stageMonsterIds=new Set((stage?.monsters||[]).map(x=>canonicalAssetId(x.id)));
  const localPlants=(registry.assets||[]).filter(x=>x.type==="plant"&&x.status!=="archived");
  const localMonsters=(registry.assets||[]).filter(x=>x.type==="monster"&&x.status!=="archived");
  const mergeRecords=(catalog,local,ids)=>[...new Map([...catalog,...local].filter(x=>ids.has(canonicalAssetId(x.id))).map(x=>[x.id,x])).values()];
  const plantRecords=mergeRecords(plantCatalog.plants||[],localPlants,stagePlantIds);
  const monsterRecords=mergeRecords(monsterCatalog.monsters||[],localMonsters,stageMonsterIds);
  const plantIds=new Set([...(plantCatalog.plants||[]),...localPlants].map(x=>canonicalAssetId(x.id)));
  const monsterIds=new Set([...(monsterCatalog.monsters||[]),...localMonsters].map(x=>canonicalAssetId(x.id)));
  return NextResponse.json({
   stage:stageId,draft:stage,published:publishedStage,releaseSha:release.sha,releaseBranch:"main",
   plantCatalog:{version:plantCatalog.version||1,plants:plantRecords},
   monsterCatalog:{version:monsterCatalog.version||1,monsters:monsterRecords},
   catalogCoverage:{plants:stage?.plants?.map(x=>({id:x.id,found:plantIds.has(canonicalAssetId(x.id))}))||[],monsters:stage?.monsters?.map(x=>({id:x.id,found:monsterIds.has(canonicalAssetId(x.id))}))||[]},
   reportGeneratedAt:new Date().toISOString()
  },{headers:{"Cache-Control":"no-store"}});
 }catch(error){return NextResponse.json({error:error.message||"Could not load release comparison."},{status:502});}
}
export function createStageReleasePostHandler(){
 return async function POST(req){
  if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
  if(getStudioStorageDriver()!=="local")return NextResponse.json({error:"يجب تشغيل النشر من مساحة Studio المحلية حتى لا تُتجاوز المسودات المحلية.",code:"STUDIO_LOCAL_WORKSPACE_REQUIRED"},{status:403});
  const token=process.env.STUDIO_GITHUB_TOKEN;
  if(!token)return NextResponse.json({error:"STUDIO_GITHUB_TOKEN غير مضبوط.",code:"STUDIO_GITHUB_TOKEN_MISSING"},{status:503});
  const latestRun=await getLatestStudioReleaseRun(token);
  if(isStudioReleaseActive(latestRun))return NextResponse.json({error:"A Studio release is already running. Wait for it to finish before publishing another stage.",code:"STUDIO_RELEASE_IN_PROGRESS",latestRun:{id:latestRun.id,status:latestRun.status}},{status:409});
  let stageId;
  try{
   stageId=parseStageId((await req.json()).stage);
   if(Number(stageId)>24)return NextResponse.json({error:"رقم المرحلة يجب أن يكون بين 1 و24.",code:"INVALID_STAGE_ID"},{status:400});
  }catch(error){return NextResponse.json({error:error.message||"بيانات المرحلة غير صالحة.",code:"INVALID_STAGE_ID"},{status:400});}
  try{
   const production=await publishedConfig(token,"main");
   const configPath=path.join(process.cwd(),"game/data/stageEncounterConfig.json");
   const registryPath=path.join(process.cwd(),"game/data/studioAssetRegistry.json");
   return await withLocalStudioStateLock(async()=>{
    const snapshot=await readLocalJsonSnapshot(configPath,{version:1,stages:{"1":{monsters:[],plants:[],farmerId:null,published:false,monstersConfigured:false,plantsConfigured:false}}});
    const config=normalizeStageEncounterConfig(snapshot.value);
    const stage=config.stages[stageId];
    if(!stage)return NextResponse.json({error:"احفظ إعدادات المرحلة أولاً قبل طلب نشرها.",code:"STAGE_DRAFT_MISSING"},{status:409});
    let registry;
    try{registry=JSON.parse(await readFile(registryPath,"utf8"));}
    catch{return NextResponse.json({error:"تعذر قراءة سجل أصول Studio المحلي.",code:"STUDIO_ASSET_REGISTRY_MISSING"},{status:409});}
    if(!Array.isArray(registry?.assets))return NextResponse.json({error:"سجل أصول Studio غير صالح.",code:"STUDIO_ASSET_REGISTRY_INVALID"},{status:409});
    const statusByPath=await auditStudioStoredFiles(registry.assets,{driver:"local",cwd:process.cwd()});
    const eligibility=evaluateStagePublishPrerequisites({config,stageId,publishedConfig:production.config,assets:registry.assets,statusByPath});
    if(!eligibility.eligible){
     const previousBlocked=eligibility.errors.some(error=>error.code==="PREVIOUS_STAGE_NOT_PUBLISHED");
     return NextResponse.json({error:previousBlocked?"لا يمكن نشر هذه المرحلة قبل نشر المرحلة السابقة للاعبين.":"لا يمكن نشر المرحلة قبل استكمال النباتات والوحوش والمزارع ونشر أصولها والتحقق من ملفاتها.",code:previousBlocked?"PREVIOUS_STAGE_NOT_PUBLISHED":"STAGE_RELEASE_BLOCKED",errors:eligibility.errors},{status:previousBlocked?409:422});
    }
    const nextConfig={...config,stages:{...config.stages,[stageId]:{...stage,published:true}}};
    const savedSha=await writeLocalJsonAtomically(configPath,nextConfig,snapshot.sha,{conflictMessage:"تغيرت إعدادات المرحلة أثناء طلب النشر. أعد تحميل القائمة وحاول مجدداً."});
    const verified=await readLocalJsonSnapshot(configPath);
    if(verified.sha!==savedSha)return NextResponse.json({error:"تعذر التحقق من حفظ حالة نشر المرحلة.",code:"STAGE_PUBLISH_SAVE_UNVERIFIED"},{status:409});
    return NextResponse.json({success:true,stage:stageId,sha:verified.sha,message:"تم تجهيز المرحلة للنشر. ستصل للاعبين فقط بعد نجاح بوابة الإصدار والبناء."},{headers:{"Cache-Control":"no-store"}});
   });
  }catch(error){
   if(error?.code==="STUDIO_WRITE_CONFLICT")return NextResponse.json({error:"تغيرت بيانات المرحلة أثناء طلب النشر. أعد تحميلها وحاول مجدداً.",code:"STUDIO_WRITE_CONFLICT"},{status:409});
   console.error("[stage-release] Failed to prepare stage publication.",error);
   return NextResponse.json({error:"تعذر تجهيز المرحلة للنشر.",code:"STAGE_PUBLISH_FAILED"},{status:500});
  }
 };
}
export const POST=createStageReleasePostHandler();
