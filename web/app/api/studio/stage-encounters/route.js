import {NextResponse} from "next/server";
import bundledStageConfig from "../../../../game/data/stageEncounterConfig.json";
import {readFile} from "node:fs/promises";
import {readLocalJsonSnapshot,writeLocalJsonAtomically,withLocalStudioStateLock} from "../../../../game/studio/localJsonStore.mjs";
import path from "node:path";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
import {getStudioStorageDriver} from "../../../../game/studio/storageDriver.mjs";
import {validateStageMonsterReferences} from "../../../../game/studio/stageMonsterReferences.mjs";
import {validateStagePlantReferences} from "../../../../game/studio/stagePlantReferences.mjs";
import {normalizeStageEncounterConfig,validateStageEncounterConfig} from "../../../../game/studio/stageEncounterConfig.mjs";
import {readStageEncounterGitHub,writeStageEncounterGitHub} from "../../../../game/studio/stageEncounterGitHubStore.mjs";
import {stageEncounterWriteError} from "../../../../game/studio/stageEncounterSave.mjs";
import {validateUniversalStagePackage} from "../../../../game/studio/universalStagePackage.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const githubHeaders=token=>({Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"});
const REGISTRY_PATH="web/game/data/studioAssetRegistry.json";
const PUBLISHED_MONSTER_CATALOG_PATH="web/public/assets/studio-monster-catalog.json";
const PUBLISHED_PLANT_CATALOG_PATH="web/public/assets/studio-plant-catalog.json";
const DEFAULT_CONFIG={"version":1,"stages":{"1":{"monsters":[],"plants":[],"background":"/assets/backgrounds/farm-battlefield-clean.svg","published":false,"monstersConfigured":true,"plantsConfigured":true}}};
const authorized=req=>verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "",req.cookies.get(COOKIE)?.value||"");
const workingBranch=()=>process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
const releaseBranch=()=>process.env.STUDIO_PUBLISH_BRANCH||"main";
// Production must never silently fall back to the build's stale local stage config.
// Local storage is a development-only mode; production always reads and writes the
// durable Studio branch so published rosters cannot be shadowed by campaign defaults.
function getStorageDriver(){
 return getStudioStorageDriver();
}

function normalizeConfig(value){return normalizeStageEncounterConfig(value);}
const localConfigPath=()=>path.join(process.cwd(),"game/data/stageEncounterConfig.json");
async function readLocalSnapshot(){
 const snapshot=await readLocalJsonSnapshot(localConfigPath(),DEFAULT_CONFIG);
 return {config:normalizeConfig(snapshot.value),sha:snapshot.sha};
}
async function writeLocal(value,expectedSha){
 return writeLocalJsonAtomically(localConfigPath(),value,expectedSha,{conflictMessage:"تغيرت إعدادات المرحلة أثناء الحفظ. أعد تحميل الإعدادات ثم حاول مجدداً."});
}
async function readMonsterAssets(){
 let catalog={monsters:[]};
 let registry={assets:[]};
 try{catalog=JSON.parse(await readFile(path.join(process.cwd(),PUBLISHED_MONSTER_CATALOG_PATH.replace(/^web\//,"")),"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}
 try{registry=JSON.parse(await readFile(path.join(process.cwd(),"game/data/studioAssetRegistry.json"),"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}
 // Published catalog entries are valid stage monsters even when an older local
 // registry snapshot does not contain them. Registry state wins on duplicate IDs
 // so an archived asset cannot be revived by its stale published catalog entry.
 const assets=new Map();
 for(const asset of Array.isArray(catalog.monsters)?catalog.monsters:[]){
  if(typeof asset?.id!=="string"||!asset.id.trim())continue;
  assets.set(asset.id.trim().toLowerCase(),{...asset,type:"monster",status:"published"});
 }
 for(const asset of Array.isArray(registry.assets)?registry.assets:[]){
  if(asset?.type!=="monster"||typeof asset.id!=="string"||!asset.id.trim())continue;
  assets.set(asset.id.trim().toLowerCase(),asset);
 }
 return [...assets.values()];
}
async function readPlantAssets(){
 let catalog={plants:[]};
 let registry={assets:[]};
 try{catalog=JSON.parse(await readFile(path.join(process.cwd(),PUBLISHED_PLANT_CATALOG_PATH.replace(/^web\//,"")),"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}
 try{registry=JSON.parse(await readFile(path.join(process.cwd(),REGISTRY_PATH.replace(/^web\//,"")),"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}
 const assets=new Map();
 for(const asset of Array.isArray(catalog.plants)?catalog.plants:[]){
  if(typeof asset?.id!=="string"||!asset.id.trim())continue;
  assets.set(asset.id.trim().toLowerCase(),{...asset,type:"plant",status:"published"});
 }
 for(const asset of Array.isArray(registry.assets)?registry.assets:[]){
  if(asset?.type!=="plant"||typeof asset.id!=="string"||!asset.id.trim())continue;
  assets.set(asset.id.trim().toLowerCase(),asset);
 }
 return [...assets.values()];
}
async function readGithub(branch=workingBranch()){
 const token=process.env.STUDIO_GITHUB_TOKEN;
 const repository=process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
 return readStageEncounterGitHub({token,repository,branch});
}

async function readGithubJson(filePath,branch){
 const token=process.env.STUDIO_GITHUB_TOKEN;
 if(!token)throw new Error("STUDIO_GITHUB_TOKEN is required.");
 const repository=process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
 const response=await fetch("https://api.github.com/repos/"+repository+"/contents/"+filePath+"?ref="+encodeURIComponent(branch),{headers:githubHeaders(token),cache:"no-store"});
 if(response.status===404)return null;
 if(!response.ok)throw new Error("GitHub asset read failed ("+response.status+").");
 const data=await response.json();
 return JSON.parse(Buffer.from(data.content||"","base64").toString("utf8"));
}
async function readGithubMonsterAssets(){
 const branch=workingBranch();
 const [catalog,registry]=await Promise.all([
  readGithubJson(PUBLISHED_MONSTER_CATALOG_PATH,branch),
  readGithubJson(REGISTRY_PATH,branch)
 ]);
 const assets=new Map();
 for(const asset of Array.isArray(catalog?.monsters)?catalog.monsters:[]){
  if(typeof asset?.id==="string"&&asset.id.trim())assets.set(asset.id.trim().toLowerCase(),{...asset,type:"monster",status:"published"});
 }
 for(const asset of Array.isArray(registry?.assets)?registry.assets:[]){
  if(asset?.type==="monster"&&typeof asset.id==="string"&&asset.id.trim())assets.set(asset.id.trim().toLowerCase(),asset);
 }
 return [...assets.values()];
}
async function readGithubPlantAssets(){
 const branch=workingBranch();
 const [catalog,registry]=await Promise.all([
  readGithubJson(PUBLISHED_PLANT_CATALOG_PATH,branch),
  readGithubJson(REGISTRY_PATH,branch)
 ]);
 const assets=new Map();
 for(const asset of Array.isArray(catalog?.plants)?catalog.plants:[]){
  if(typeof asset?.id==="string"&&asset.id.trim())assets.set(asset.id.trim().toLowerCase(),{...asset,type:"plant",status:"published"});
 }
 for(const asset of Array.isArray(registry?.assets)?registry.assets:[]){
  if(asset?.type==="plant"&&typeof asset.id==="string"&&asset.id.trim())assets.set(asset.id.trim().toLowerCase(),asset);
 }
 return [...assets.values()];
}

async function readFarmerAssets(driver){
 let registry={assets:[]};
 if(driver==="github") registry=await readGithubJson(REGISTRY_PATH,workingBranch())||{assets:[]};
 else {try{registry=JSON.parse(await readFile(path.join(process.cwd(),REGISTRY_PATH.replace(/^web\\//,"")),"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}}
 return (Array.isArray(registry.assets)?registry.assets:[]).filter(asset=>asset?.type==="farmer"&&asset.status!=="archived"&&asset.atlasFormat==="sprite-sheet-json"&&Number(asset.atlasFrameConfig?.frameWidth)>0&&Number(asset.atlasFrameConfig?.frameHeight)>0&&typeof asset.id==="string");
}
async function writeGithub(config,expectedSha){
 const token=process.env.STUDIO_GITHUB_TOKEN;
 const branch=workingBranch();
 const repository=process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
 return writeStageEncounterGitHub({token,repository,branch,expectedSha,config});
}
export async function GET(req){
 try{
  const driver=getStorageDriver();
  const isStudio=authorized(req);
  // Studio edits and previews read the durable working branch. Anonymous
  // players receive the published snapshot bundled with this deployment:
  // public gameplay must not depend on a private GitHub token at runtime.
  // The committed JSON is the release source for a deployment; publishing a
  // new stage updates it through the reviewed Git workflow.
  const result=driver==="github"
   ?(isStudio
      ?await readGithub(workingBranch())
      :{config:normalizeConfig(bundledStageConfig),sha:null})
   :await readLocalSnapshot();
  if(isStudio){
   const monsterAssets=driver==="github"?await readGithubMonsterAssets():await readMonsterAssets();
   const referencedMonsterIds=new Set(Object.values(result.config.stages||{}).flatMap(stage=>(stage?.monsters||[]).filter(entry=>entry.enabled!==false).map(entry=>String(entry.id||"").trim().toLowerCase())));
   const monsterPreviews=monsterAssets.filter(asset=>referencedMonsterIds.has(String(asset.id||"").trim().toLowerCase())).map(asset=>({...asset,previewUrl:driver==="github"?"/api/studio/assets?preview="+encodeURIComponent(asset.path):asset.path}));
   const farmerIds=new Set(Object.values(result.config.stages||{}).map(stage=>String(stage?.farmerId||"").trim().toLowerCase()).filter(Boolean));
   const farmerAssets=(await readFarmerAssets(driver)).filter(asset=>farmerIds.has(String(asset.id||"").trim().toLowerCase())).map(asset=>({...asset,previewUrl:driver==="github"?"/api/studio/assets?preview="+encodeURIComponent(asset.path):asset.path}));
   return NextResponse.json({...result.config,monsterAssets:monsterPreviews,farmerAssets,sha:result.sha,storage:driver,sourceBranch:driver==="github"?workingBranch():"local",localPlaytest:driver==="local"},{headers:{"Cache-Control":"no-store"}});
  }
  // Development runs the local Studio draft directly in Phaser so roster edits
  // can be tested before publication. Production remains restricted to releases.
  if(driver==="local"){
   const monsterAssets=await readMonsterAssets();
   const referencedMonsterIds=new Set(Object.values(result.config.stages||{}).flatMap(stage=>(stage?.monsters||[]).filter(entry=>entry.enabled!==false).map(entry=>String(entry.id||"").trim().toLowerCase())));
   const monsterPreviews=monsterAssets.filter(asset=>referencedMonsterIds.has(String(asset.id||"").trim().toLowerCase())).map(asset=>({...asset,previewUrl:asset.path}));
   const farmerIds=new Set(Object.values(result.config.stages||{}).map(stage=>String(stage?.farmerId||"").trim().toLowerCase()).filter(Boolean));
   const farmerAssets=(await readFarmerAssets(driver)).filter(asset=>farmerIds.has(String(asset.id||"").trim().toLowerCase())).map(asset=>({...asset,previewUrl:asset.path}));
   return NextResponse.json({...result.config,monsterAssets:monsterPreviews,farmerAssets,storage:driver,localPlaytest:true},{headers:{"Cache-Control":"no-store"}});
  }
  // Production public clients receive only published stages and visible roster entries.
  // Hidden plants and unpublished drafts are never exposed by the production API.
  const publicConfig={...result.config,stages:Object.fromEntries(Object.entries(result.config.stages).filter(([,stage])=>stage.published===true).map(([id,stage])=>[id,{
   ...stage,
   plants:stage.plants.filter(plant=>plant.visible!==false&&plant.enabled!==false),
   monsters:stage.monsters.filter(monster=>monster.enabled!==false)
  }]))};
  const publicFarmerRegistry=driver==="github"?(await readGithubJson(REGISTRY_PATH,releaseBranch())||{assets:[]}):{assets:await readFarmerAssets(driver)};
  const publicFarmerIds=new Set(Object.values(publicConfig.stages||{}).map(stage=>String(stage?.farmerId||"").trim().toLowerCase()).filter(Boolean));
  const farmerAssets=(Array.isArray(publicFarmerRegistry.assets)?publicFarmerRegistry.assets:[])
   .filter(asset=>asset?.type==="farmer"&&asset.status==="published"&&publicFarmerIds.has(String(asset.id||"").trim().toLowerCase()))
   .map(asset=>({...asset,previewUrl:asset.path}));
  return NextResponse.json({...publicConfig,farmerAssets,storage:driver},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("[stage-encounters] Failed to load stage settings.",error);return NextResponse.json({error:"Could not load stage settings."},{status:502});}
}
export async function PATCH(req){
  if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
  const driver=getStorageDriver();
  if(driver!=="local"&&driver!=="github")return NextResponse.json({error:"Storage driver is not supported.",code:"STORAGE_DRIVER_INVALID"},{status:500});
 let body;
 try{body=await req.json();}catch{return NextResponse.json({error:"Invalid stage settings.",code:"INVALID_STAGE_CONFIG"},{status:400});}
 if(!body||typeof body!=="object")return NextResponse.json({error:"Invalid stage settings.",code:"INVALID_STAGE_CONFIG"},{status:400});
 if(body.operation==="import-stage-package"){
  let validated;
  try{validated=validateUniversalStagePackage(body.package);}catch(error){
   const message=error.message||"Invalid universal stage package.";
   const code=error.code||"INVALID_STAGE_PACKAGE";
   return NextResponse.json({
    error:message,
    code,
    validation:{valid:false,errors:[{code,path:error.path||null,category:"correctable_errors",message}]}
   },{status:422});
  }
  body={...body,config:validated.stage};
 }
 if(body.sha===undefined||(body.sha!==null&&typeof body.sha!=="string"))return NextResponse.json({error:"إصدار إعدادات المرحلة غير موجود. أعد تحميل الصفحة قبل الحفظ.",code:"STAGE_SHA_REQUIRED"},{status:409});
 if(!Object.prototype.hasOwnProperty.call(body,"config"))return NextResponse.json({error:"Stage configuration is required.",code:"INVALID_STAGE_CONFIG"},{status:400});
 let config;
 try{config=validateStageEncounterConfig(body.config);}catch(error){
  return NextResponse.json({error:error instanceof TypeError?"Invalid stage configuration.":"Stage configuration could not be validated.",code:"INVALID_STAGE_CONFIG"},{status:400});
 }
 const configuredFarmerIds=Object.entries(config.stages||{}).filter(([,stage])=>stage?.farmerId).map(([stageId,stage])=>({stageId,id:String(stage.farmerId).trim().toLowerCase()}));
 const farmerAssets=await readFarmerAssets(driver);
 const availableFarmerIds=new Set(farmerAssets.map(asset=>asset.id.trim().toLowerCase()));
 const invalidFarmerReferences=configuredFarmerIds.filter(entry=>!availableFarmerIds.has(entry.id));
 if(invalidFarmerReferences.length)return NextResponse.json({error:"إعدادات المرحلة تشير إلى مزارعين غير موجودين أو مؤرشفين.",invalidFarmerReferences,code:"INVALID_STAGE_FARMER_REFERENCES"},{status:409});
 if(driver==="github"){
  try{
   const [invalidReferences,invalidPlantReferences]=await Promise.all([
    validateStageMonsterReferences(config,await readGithubMonsterAssets()),
    validateStagePlantReferences(config,await readGithubPlantAssets())
   ]);
   if(invalidReferences.length||invalidPlantReferences.length){
    return NextResponse.json({error:"Stage configuration references missing or archived assets.",invalidReferences,invalidPlantReferences,code:"INVALID_STAGE_REFERENCES"},{status:409});
   }
   const saved=await writeGithub(config,body.sha);
   return NextResponse.json({success:true,published:false,config:saved.config,storage:"github",sha:saved.sha,sourceBranch:workingBranch(),syncStates:["Synced to Studio source branch","Pending production publication"],commitSha:saved.commitSha,commitInfoUnavailable:saved.commitInfoUnavailable===true});
  }catch(error){
   const failure=stageEncounterWriteError(error);
   if(error?.code==="STUDIO_WRITE_UNVERIFIED")return NextResponse.json(failure.body,{status:failure.status});
   if(error?.code==="STUDIO_WRITE_CONFLICT")return NextResponse.json(failure.body,{status:failure.status});
   console.error("[stage-encounters] Failed to synchronize stage settings.",error);
   return NextResponse.json(failure.body,{status:failure.status});
  }
 }
 try{
  return await withLocalStudioStateLock(async()=>{
   const current=await readLocalSnapshot();
   if(body.sha!==current.sha)return NextResponse.json({error:"تغيرت إعدادات المرحلة منذ تحميل الصفحة. أعد تحميل الإعدادات قبل الحفظ.",code:"STUDIO_WRITE_CONFLICT"},{status:409});
   const [invalidReferences,invalidPlantReferences]=await Promise.all([
    validateStageMonsterReferences(config,await readMonsterAssets()),
    validateStagePlantReferences(config,await readPlantAssets())
   ]);
   if(invalidReferences.length||invalidPlantReferences.length){
    const monsterDetails=invalidReferences.map(item=>"المرحلة "+item.stageId+"، الموجة "+item.wave+": "+item.id);
    const plantDetails=invalidPlantReferences.map(item=>"المرحلة "+item.stageId+": "+item.id);
    const details=[...monsterDetails,...plantDetails].join("؛ ");
    return NextResponse.json({error:"لا يمكن حفظ إعدادات المراحل لأنها تشير إلى أصول غير موجودة أو مؤرشفة: "+details,invalidReferences,invalidPlantReferences,code:"INVALID_STAGE_REFERENCES"},{status:409});
   }
   const savedSha=await writeLocal(config,body.sha);
   const verified=await readLocalSnapshot();
   if(verified.sha!==savedSha)return NextResponse.json({error:"تغيرت إعدادات المرحلة أثناء التحقق من الحفظ. أعد تحميل الإعدادات قبل المتابعة.",code:"STUDIO_WRITE_CONFLICT"},{status:409});
   return NextResponse.json({success:true,published:false,config:verified.config,storage:"local",sha:verified.sha,sourceBranch:"local",syncStates:["Saved locally","Not committed","Not synced"]});
  });
 }catch(error){
  if(error?.code==="STUDIO_WRITE_CONFLICT")return NextResponse.json({error:"The stage settings changed while saving. Reload them and try again.",code:"STUDIO_WRITE_CONFLICT"},{status:409});
  console.error("[stage-encounters] Failed to save stage settings.",error);
  return NextResponse.json({error:"Could not save stage settings.",code:"STAGE_SAVE_FAILED"},{status:500});
 }
 }
