import {NextResponse} from "next/server";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
import {isPlantTestRecordValidFor} from "../../../../game/studio/plantTestLifecycle.mjs";
import {canWriteStudioStorage} from "../../../../game/studio/storageDriver.mjs";
import {isReleaseCenterRequest} from "../../../../game/studio/releaseCenterRequest.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const REPOSITORY=process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
const API="https://api.github.com/repos/"+REPOSITORY;
const headers=token=>({Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"});
function authorized(req){return verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",req.cookies.get(COOKIE)?.value||"");}
function isActiveReleaseRun(run){return ["queued","in_progress","requested","waiting","pending"].includes(run?.status);}
async function github(token,path,options={}){
 const response=await fetch(API+path,{...options,headers:{...headers(token),...(options.headers||{})},cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const error=new Error(data.message||"GitHub request failed ("+response.status+").");error.status=response.status;throw error;}
 return data;
}
async function readGitHubFileContent(token,path,ref){
 const document=await github(token,"/contents/"+path+"?ref="+encodeURIComponent(ref));
 if(typeof document?.content==="string"&&document.content.trim()){
  return document.encoding==="base64"?Buffer.from(document.content,"base64").toString("utf8"):document.content;
 }
 // GitHub Contents API may omit content for large files while still returning the blob SHA.
 if(!document?.sha)return null;
 const blob=await github(token,"/git/blobs/"+document.sha);
 if(typeof blob?.content!=="string"||!blob.content.trim())return null;
 return blob.encoding==="base64"?Buffer.from(blob.content,"base64").toString("utf8"):blob.content;
}
async function resolveReleaseCommit(token,tag){
 try{
  let object=(await github(token,"/git/ref/tags/"+encodeURIComponent(tag))).object;
  while(object?.type==="tag")object=(await github(token,"/git/tags/"+object.sha)).object;
  return object?.type==="commit"?object.sha:null;
 }catch{return null;}
}
async function resolveBranchHead(token,branch){
 const reference=await github(token,"/git/ref/heads/"+encodeURIComponent(branch));
 const sha=reference?.object?.sha;
 return typeof sha==="string"&&/^[a-f0-9]{40}$/i.test(sha)?sha:null;
}
function classify(path){
 if(/studio-(plant|monster|background)-catalog|studioAssetRegistry/.test(path))return "محتوى Studio";
 if(/stageEncounterConfig|stages?\//i.test(path))return "المراحل";
 if(/\.css$|\.scss$/.test(path))return "الواجهة";
 if(/\.(png|jpe?g|webp|gif|svg|mp3|wav|ogg)$/i.test(path))return "ملفات وأصول";
 return "الكود والإعدادات";
}
export async function GET(req){
 if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 const token=process.env.STUDIO_GITHUB_TOKEN;
 if(!token)return NextResponse.json({error:"STUDIO_GITHUB_TOKEN غير مضبوط."},{status:503});
 try{
  const [comparison,releases,runs,main,source]=await Promise.all([
   github(token,"/compare/main...studio/assets"),
   github(token,"/releases?per_page=8"),
   github(token,"/actions/workflows/studio-release.yml/runs?branch=main&per_page=5"),
   github(token,"/commits/main"),
   github(token,"/commits/studio/assets")
  ]);
  const changes=(comparison.files||[]).map(file=>({path:file.filename,status:file.status,additions:file.additions,deletions:file.deletions,category:classify(file.filename)}));
  const counts=changes.reduce((result,item)=>(result[item.category]=(result[item.category]||0)+1,result),{});
  return NextResponse.json({
   source:{branch:"studio/assets",sha:source.sha},
   localDraftSyncAvailable:canWriteStudioStorage(),
   production:{branch:"main",sha:main.sha},
   ahead:comparison.ahead_by||0,behind:comparison.behind_by||0,
   changes,counts,
   releases:await Promise.all((releases||[]).map(async item=>({id:item.id,tag:item.tag_name,name:item.name||item.tag_name,publishedAt:item.published_at,url:item.html_url,target:await resolveReleaseCommit(token,item.tag_name)}))),
   runs:(runs.workflow_runs||[]).map(item=>({id:item.id,status:item.status,conclusion:item.conclusion,createdAt:item.created_at,updatedAt:item.updated_at,url:item.html_url,headSha:item.head_sha,event:item.event})),
   checkedAt:new Date().toISOString()
  },{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return NextResponse.json({error:error.message||"تعذر تحميل حالة مركز الإصدار."},{status:error.status||502});}
}
export async function POST(req){
 if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(!isReleaseCenterRequest(req))return NextResponse.json({error:"بدء إصدار اللاعبين متاح حصرياً من صفحة مركز الإصدار.",code:"RELEASE_CENTER_ONLY"},{status:403});
 const token=process.env.STUDIO_GITHUB_TOKEN;
 if(!token)return NextResponse.json({error:"STUDIO_GITHUB_TOKEN غير مضبوط."},{status:503});
 try{
  const activeRuns=await github(token,"/actions/workflows/studio-release.yml/runs?branch=main&per_page=1");
  const latestRun=activeRuns.workflow_runs?.[0];
  if(isActiveReleaseRun(latestRun))return NextResponse.json({error:"هناك إصدار قيد التنفيذ. انتظر اكتماله قبل بدء إصدار آخر.",code:"STUDIO_RELEASE_IN_PROGRESS"},{status:409});
  const body=await req.json();
  if(!["publish","rollback"].includes(body.operation))return NextResponse.json({error:"عملية إصدار غير مدعومة."},{status:400});
  const operation=body.operation;
  const inputs={operation,source_sha:"",target_sha:String(body.targetSha||"")};
  if(operation==="publish"){
   if(!canWriteStudioStorage())return NextResponse.json({error:"يجب تشغيل النشر من مساحة العمل المحلية حتى لا تُتجاوز المسودات المحلية.",code:"STUDIO_LOCAL_WORKSPACE_REQUIRED"},{status:403});
   // The Release Center UI has already synchronized local files and its IndexedDB HUD draft.
   // Resolve the branch head now; never publish the stale SHA loaded before that synchronization.
   const [comparison,sourceSha,targetSha]=await Promise.all([
    github(token,"/compare/main...studio/assets"),
    resolveBranchHead(token,"studio/assets"),
    resolveBranchHead(token,"main")
   ]);
   if(!sourceSha||!targetSha)return NextResponse.json({error:"تعذر تحديد SHA فرع studio/assets أو main من مراجع GitHub المباشرة؛ أُوقف الإصدار دون تغيير نسخة اللاعبين."},{status:502});
   if(Number(comparison.ahead_by||0)<1)return NextResponse.json({error:"لا توجد تغييرات محلية جديدة لإصدارها بعد مزامنة المسودات.",code:"NO_RELEASE_CHANGES"},{status:409});
   inputs.source_sha=sourceSha;
   inputs.target_sha=targetSha;
  }
  if(operation==="rollback"&&!/^[a-f0-9]{40}$/i.test(inputs.target_sha))return NextResponse.json({error:"اختر إصداراً سابقاً صالحاً للاستعادة."},{status:400});
  if(operation==="publish"){
   let registryContent=null;
   try{registryContent=await readGitHubFileContent(token,"web/game/data/studioAssetRegistry.json",inputs.source_sha);}
   catch(error){if(error.status===404)return NextResponse.json({error:"سجل Studio غير موجود في نسخة المصدر؛ أُوقف الإصدار دون ترقية.",code:"PLANT_TEST_REGISTRY_MISSING"},{status:409});throw error;}
   if(typeof registryContent!=="string"||!registryContent.trim())return NextResponse.json({error:"سجل Studio في نسخة المصدر غير قابل للقراءة؛ أُوقف الإصدار دون ترقية.",code:"PLANT_TEST_REGISTRY_UNREADABLE"},{status:409});
   let registry;
   try{registry=JSON.parse(registryContent);}
   catch{return NextResponse.json({error:"تعذر التحقق من سجل اختبارات النباتات في نسخة المصدر.",code:"PLANT_TEST_REGISTRY_INVALID"},{status:409});}
   if(!registry||!Array.isArray(registry.assets))return NextResponse.json({error:"بنية سجل Studio في نسخة المصدر غير صالحة؛ أُوقف الإصدار دون ترقية.",code:"PLANT_TEST_REGISTRY_INVALID"},{status:409});
   const blockedPlants=registry.assets.filter(asset=>asset?.type==="plant"&&asset.releaseRequest?.operation==="publish"&&!(asset.status==="testing"&&isPlantTestRecordValidFor(asset.plantTestProfile?.testRecord,asset))).map(asset=>({id:asset.id,name:asset.name||asset.id}));
   if(blockedPlants.length)return NextResponse.json({error:"لا يمكن إصدار نسخة المصدر؛ توجد نباتات بطلب نشر دون اختبار BattleScene صالح لإعداداتها الحالية.",code:"PLANT_TEST_REQUIRED",plants:blockedPlants},{status:409});
  }
  await github(token,"/actions/workflows/studio-release.yml/dispatches",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ref:"main",inputs})});
  return NextResponse.json({success:true,operation,message:operation==="publish"?"بدأ التحقق من التغييرات. لن يصل الإصدار للاعبين إلا بعد نجاح الاختبارات والبناء.":"بدأ التحقق من عملية الاستعادة. لن تتغير نسخة اللاعبين إلا بعد نجاح الاختبارات والبناء."},{status:202,headers:{"Cache-Control":"no-store"}});
 }catch(error){return NextResponse.json({error:error.message||"تعذر بدء عملية الإصدار."},{status:error.status||502});}
}
