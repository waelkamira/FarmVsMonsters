import {NextResponse} from "next/server.js";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
import {normalizeStageEncounterConfig} from "../../../../game/studio/stageEncounterConfig.mjs";
import {BUILTIN_STAGE_BACKGROUNDS} from "../../../../game/studio/stageReleaseGate.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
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
  let stageId;
  try{stageId=parseStageId(new URL(req.url).searchParams.get("stage")??"1");}
  catch(error){return NextResponse.json({error:error.message,code:"INVALID_STAGE_ID"},{status:400});}
  const [source,release,plantCatalog,monsterCatalog,backgroundCatalog,registry]=await Promise.all([
   publishedConfig(token,SOURCE_BRANCH),publishedConfig(token,"main"),
   readBranchJson(token,SOURCE_BRANCH,"web/public/assets/studio-plant-catalog.json",{version:1,plants:[]}),
   readBranchJson(token,SOURCE_BRANCH,"web/public/assets/studio-monster-catalog.json",{version:1,monsters:[]}),
   readBranchJson(token,SOURCE_BRANCH,"web/"+BACKGROUND_CATALOG_PATH,{version:1,backgrounds:[]}),
   readBranchJson(token,SOURCE_BRANCH,"web/game/data/studioAssetRegistry.json",{version:1,assets:[]})
  ]);
  const draft=source.config;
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
export function createStageReleasePostHandler(){
 return async function POST(req){
  if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
  return NextResponse.json({
   error:"نشر المرحلة من هذه الصفحة متوقف. احفظ تعديلاتك كمسودة، ثم استخدم مركز الإصدار لنشر آخر تعديلات Studio بعد اجتياز بوابة الإصدار.",
   code:"RELEASE_CENTER_ONLY",
   releaseCenter:"/studio/release"
  },{status:410});
 };
}
export const POST=createStageReleasePostHandler();
