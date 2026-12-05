import {NextResponse} from "next/server.js";
import {readFile} from "node:fs/promises";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import path from "node:path";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
import {canWriteStudioStorage} from "../../../../game/studio/storageDriver.mjs";
import {atomicWriteFile} from "../../../../game/studio/atomicFile.mjs";
import {normalizeStageEncounterConfig} from "../../../../game/studio/stageEncounterConfig.mjs";
import {auditStudioStoredFiles} from "../../../../game/studio/storedFileAudit.mjs";
import {BUILTIN_STAGE_BACKGROUNDS,evaluateStageReleaseGate} from "../../../../game/studio/stageReleaseGate.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const execFileAsync=promisify(execFile);
const REPOSITORY=process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
const SOURCE_BRANCH=process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
const CONFIG_PATH="web/game/data/stageEncounterConfig.json";
const BACKGROUND_CATALOG_PATH="public/assets/studio-background-catalog.json";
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
async function readJson(relativePath,fallback){
 try{return JSON.parse(await readFile(path.join(process.cwd(),relativePath),"utf8"));}
 catch(error){if(fallback!==undefined)return fallback;throw error;}
}
async function localConfig(){return normalizeStageEncounterConfig(await readJson("game/data/stageEncounterConfig.json"));}
async function publishedConfig(token,branch=SOURCE_BRANCH){
 const data=await github(token,"https://api.github.com/repos/"+REPOSITORY+"/contents/"+CONFIG_PATH+"?ref="+encodeURIComponent(branch));
 return {config:normalizeStageEncounterConfig(JSON.parse(Buffer.from(data.content||"","base64").toString("utf8"))),sha:data.sha};
}
export async function GET(req){
 if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 try{
  const token=process.env.STUDIO_GITHUB_TOKEN;
  if(!token)throw new Error("STUDIO_GITHUB_TOKEN is not configured.");
  let stageId;
  try{stageId=parseStageId(new URL(req.url).searchParams.get("stage")??"1");}
  catch(error){return NextResponse.json({error:error.message,code:"INVALID_STAGE_ID"},{status:400});}
  const [draft,release,plantCatalog,monsterCatalog,backgroundCatalog,registry]=await Promise.all([
   localConfig(),publishedConfig(token,"main"),
   readJson("public/assets/studio-plant-catalog.json",{version:1,plants:[]}),
   readJson("public/assets/studio-monster-catalog.json",{version:1,monsters:[]}),
   readJson(BACKGROUND_CATALOG_PATH,{version:1,backgrounds:[]}),
   readJson("game/data/studioAssetRegistry.json",{version:1,assets:[]})
  ]);
  const stage=draft.stages[stageId]||null;
  const publishedStage=release.config.stages[stageId]||null;
  const backgroundPath=typeof stage?.background==="string"&&stage.background?stage.background:BUILTIN_STAGE_BACKGROUNDS[0];
  const backgroundRecord=(backgroundCatalog.backgrounds||[]).find(item=>item.path===backgroundPath)||(registry.assets||[]).find(item=>item.type==="background"&&item.path===backgroundPath&&item.status==="published")||null;
  const backgroundPublished=BUILTIN_STAGE_BACKGROUNDS.includes(backgroundPath)||Boolean(backgroundRecord&&backgroundRecord.status==="published");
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
   background:{path:backgroundPath,name:backgroundRecord?.name||null,published:backgroundPublished},
   catalogCoverage:{plants:stage?.plants?.map(x=>({id:x.id,found:plantIds.has(canonicalAssetId(x.id))}))||[],monsters:stage?.monsters?.map(x=>({id:x.id,found:monsterIds.has(canonicalAssetId(x.id))}))||[]},
   reportGeneratedAt:new Date().toISOString()
  },{headers:{"Cache-Control":"no-store"}});
 }catch(error){return NextResponse.json({error:error.message||"Could not load release comparison."},{status:502});}
}
export function createStageReleasePostHandler({
 syncSourceAssets=(cwd)=>execFileAsync(process.execPath,["scripts/sync-studio-source-assets.mjs"],{cwd,windowsHide:true,maxBuffer:10*1024*1024}),
 githubRequest=github,
 storedFileAudit=auditStudioStoredFiles
}={}){
 return async function POST(req){
 if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(!canWriteStudioStorage())return NextResponse.json({error:"مزامنة المرحلة إلى فرع Studio متاحة من بيئة التطوير المحلية فقط."},{status:403});
 const stageConfigPath=path.join(process.cwd(),"game/data/stageEncounterConfig.json");
 let previousStageConfigRaw=null;
 let sourceSynced=false;
 try{
  let body;
  try{body=await req.json();}catch{return NextResponse.json({error:"Invalid release request.",code:"INVALID_RELEASE_REQUEST"},{status:400});}
  if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"Invalid release request.",code:"INVALID_RELEASE_REQUEST"},{status:400});
  let stageId;
  try{stageId=parseStageId(body.stage);}catch(error){return NextResponse.json({error:error.message,code:"INVALID_STAGE_ID"},{status:400});}
  if(body.confirmedTested!==true||body.confirmedReport!==true)return NextResponse.json({error:"يجب تأكيد تجربة المرحلة ومراجعة التقرير قبل المزامنة."},{status:400});
  const draft=await localConfig();
  const stage=draft.stages[stageId];
  if(!stage)return NextResponse.json({error:"المرحلة غير موجودة في المسودة المحلية."},{status:404});
  const registry=await readJson("game/data/studioAssetRegistry.json",{version:1,assets:[]});
  if(!Array.isArray(registry.assets))return NextResponse.json({error:"Studio registry is malformed.",code:"STAGE_RELEASE_BLOCKED"},{status:409});
  const backgroundAuditAssets=BUILTIN_STAGE_BACKGROUNDS.includes(stage.background)
   ?[{id:"stage-release-background-"+stageId,type:"background",status:"published",path:stage.background}]
   :[];
  const auditAssets=[...registry.assets,...backgroundAuditAssets];
  const fileStatuses=await storedFileAudit(auditAssets,{driver:"local"});
  const gate=evaluateStageReleaseGate({config:draft,stageId,assets:registry.assets,statusByPath:fileStatuses});
  if(!gate.eligible)return NextResponse.json({
   error:"Stage release is blocked because one or more required assets are unpublished, unresolved, unreviewed, or failed stored-file integrity checks.",
   code:"STAGE_RELEASE_BLOCKED",
   details:gate.errors,
   missingPlants:gate.errors.find(item=>item.code==="STAGE_ASSET_MISSING")?.missingPlants||[],
   missingMonsters:gate.errors.find(item=>item.code==="STAGE_ASSET_MISSING")?.missingMonsters||[]
  },{status:409});
  const token=process.env.STUDIO_GITHUB_TOKEN;
  if(!token)throw new Error("STUDIO_GITHUB_TOKEN is not configured; the stage was not published.");
  previousStageConfigRaw=await readFile(stageConfigPath,"utf8");
  const updated=normalizeStageEncounterConfig({...draft,stages:{...draft.stages,[stageId]:{...stage,published:true}}});
  await atomicWriteFile(stageConfigPath,JSON.stringify(updated,null,2)+"\n");
  const result=await syncSourceAssets(process.cwd());
  sourceSynced=true;
  const source=await githubRequest(token,"https://api.github.com/repos/"+REPOSITORY+"/commits/"+encodeURIComponent(SOURCE_BRANCH));
  await githubRequest(token,"https://api.github.com/repos/"+REPOSITORY+"/actions/workflows/studio-release.yml/dispatches",{
   method:"POST",
   headers:{"Content-Type":"application/json"},
   body:JSON.stringify({ref:"main",inputs:{operation:"publish",source_sha:source.sha,target_sha:""}})
  });
  return NextResponse.json({
   success:true,
   stage:stageId,
   branch:"main",
   sourceSha:source.sha,
   message:"تمت مزامنة تعديلات Studio وبدأ التحقق التلقائي. ستصبح نسخة اللاعبين محدثة مباشرة بعد نجاح الاختبارات والبناء.",
   details:String(result.stdout||"").trim()
  },{status:202});
 }catch(error){
  if(!sourceSynced&&previousStageConfigRaw!==null){
   try{await atomicWriteFile(stageConfigPath,previousStageConfigRaw);}catch(rollbackError){console.error("[stage-release] Failed to restore local stage configuration after sync error.",rollbackError);}
  }
   if(error instanceof TypeError)return NextResponse.json({error:"Stage configuration or required references are invalid.",code:"INVALID_STAGE_CONFIG"},{status:409});
  if(error?.status===409||error?.code==="STUDIO_WRITE_CONFLICT")return NextResponse.json({error:"تعذر مزامنة المرحلة بسبب تعارض أو فشل Git. لم يتم التحقق من النشر.",code:"STAGE_SYNC_CONFLICT"},{status:409});
  console.error("[stage-release] Failed to synchronize stage configuration.",error);
  return NextResponse.json({error:"تعذرت مزامنة المرحلة إلى studio/assets. لم يتم التحقق من النشر.",code:"STAGE_SYNC_FAILED"},{status:502});
 }
}
}

export const POST=createStageReleasePostHandler();
