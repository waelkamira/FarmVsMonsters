import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import {readLocalJsonSnapshot,writeLocalJsonAtomically} from "../../../../game/studio/localJsonStore.mjs";
import {canWriteStudioStorage,getStudioStorageDriver} from "../../../../game/studio/storageDriver.mjs";
import {isReleaseCenterRequest} from "../../../../game/studio/releaseCenterRequest.mjs";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const FILE="web/game/data/battleHudLayouts.json";
const localLayoutPath=()=>path.join(process.cwd(),"game/data/battleHudLayouts.json");
const localPublicRoot=()=>path.join(process.cwd(),"public");
const DEFAULT_LAYOUTS={};
// Keep the last validated remote snapshot available during transient GitHub API outages.
let remoteLayoutsCache=null;
let remoteLayoutsCacheAt=0;
const REMOTE_CACHE_TTL_MS=15_000;
const REMOTE_CACHE_MAX_STALE_MS=5*60_000;
async function readLocalLayouts(){const snapshot=await readLocalJsonSnapshot(localLayoutPath(),DEFAULT_LAYOUTS);return {layouts:snapshot.value,sha:snapshot.sha,headSha:null};}
async function persistLocalAssets(files){for(const file of files){if(!file.path.startsWith("web/public/"))throw new Error("مسار ملف محلي غير صالح.");const relative=file.path.slice("web/".length);const target=path.resolve(process.cwd(),relative);const root=path.resolve(process.cwd(),"public");if(!target.startsWith(root+path.sep))throw new Error("مسار ملف محلي غير صالح.");await mkdir(path.dirname(target),{recursive:true});const bytes=Buffer.from(file.content,"base64");try{await writeFile(target,bytes,{flag:"wx"});}catch(error){if(error.code!=="EEXIST")throw error;const existing=await readFile(target);if(!existing.equals(bytes))throw new Error("يوجد ملف مختلف في مسار صورة شاشة المعركة نفسه.");}}}
const authorized=req=>verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",req.cookies.get(COOKIE)?.value||"");
const stageOf=value=>Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=100?Number(value):0;
const stableValue=value=>Array.isArray(value)?value.map(stableValue):value&&typeof value==="object"?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stableValue(value[key])])):value;
const sameLayout=(left,right)=>JSON.stringify(stableValue(left??null))===JSON.stringify(stableValue(right??null));
const branch=()=>process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
const repo=()=>process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
const api=(path)=>"https://api.github.com/repos/"+repo()+path;
const headers=()=>({Authorization:"Bearer "+(process.env.STUDIO_GITHUB_TOKEN||""),Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"});
async function github(path,options={},allow404=false){
 const retryable=!options.method||options.method.toUpperCase()==="GET";
 let lastError=null;
 for(let attempt=0;attempt<2;attempt+=1){
  let response,raw="",data=null;
  try{
   response=await fetch(api(path),{...options,headers:headers(),cache:"no-store",signal:AbortSignal.timeout(8_000)});
   raw=await response.text();
   try{data=raw?JSON.parse(raw):null;}catch{data=null;}
  }catch(error){
   lastError=error;
   if(!retryable||attempt===2)break;
   await new Promise(resolve=>setTimeout(resolve,250*(attempt+1)));
   continue;
  }
  if(response.status===404&&allow404)return null;
  if(response.ok){
   if(data===null)throw new Error("GitHub returned an empty or invalid JSON response for "+path+".");
   return data;
  }
  const message=data?.message||"GitHub request failed ("+response.status+").";
  if(!retryable||![429,502,503,504].includes(response.status)||attempt===2)throw new Error(message);
  lastError=new Error(message);
  const retryAfter=Number(response.headers.get("retry-after"));
  const delay=Number.isFinite(retryAfter)&&retryAfter>0?Math.min(1500,retryAfter*1000):250*(attempt+1);
  await new Promise(resolve=>setTimeout(resolve,delay));
 }
 throw new Error("تعذر الاتصال بـ GitHub لقراءة تصميم شاشة المعركة بعد عدة محاولات: "+(lastError?.message||"انتهت مهلة الاتصال."));
}
function validateRemoteLayouts(layouts){
 if(!layouts||typeof layouts!=="object"||Array.isArray(layouts))throw new Error("بنية ملف تصميم شاشة المعركة غير صالحة.");
 return layouts;
}
async function readRawLayouts(ref){
 const refPath=String(ref||branch()).split("/").map(encodeURIComponent).join("/");
 const filePath=FILE.split("/").map(encodeURIComponent).join("/");
 const response=await fetch("https://raw.githubusercontent.com/"+repo()+"/"+refPath+"/"+filePath,{cache:"no-store",signal:AbortSignal.timeout(8_000)});
 if(!response.ok)throw new Error("Raw GitHub returned HTTP "+response.status+".");
 const raw=await response.text();
 let layouts;
 try{layouts=JSON.parse(raw);}catch{throw new Error("ملف تصميم شاشة المعركة من Raw GitHub ليس JSON صالحاً.");}
 return validateRemoteLayouts(layouts);
}
async function readAll({allowCache=true}={}){
 if(!process.env.STUDIO_GITHUB_TOKEN)throw new Error("STUDIO_GITHUB_TOKEN is required to persist battle HUD layouts.");
 const now=Date.now();
 if(allowCache&&remoteLayoutsCache&&now-remoteLayoutsCacheAt<REMOTE_CACHE_TTL_MS)return {...remoteLayoutsCache,cached:true};
 let headSha=null;
 try{
  const ref=await github("/git/ref/heads/"+branch());
  headSha=ref?.object?.sha;
  if(!headSha)throw new Error("تعذر تحديد آخر نسخة من فرع Studio.");
  const meta=await github("/contents/"+FILE+"?ref="+encodeURIComponent(headSha),{},true);
  if(!meta){
   const state={layouts:{},sha:null,headSha};
   remoteLayoutsCache=state;remoteLayoutsCacheAt=Date.now();
   return state;
  }
  let encoded=typeof meta.content==="string"?meta.content.trim():"";
  if(!encoded){
   if(!meta.sha)throw new Error("GitHub returned an empty layout file without a blob SHA.");
   const blob=await github("/git/blobs/"+meta.sha);
   encoded=String(blob.content||"").replace(/\s/g,"");
  }
  if(!encoded)throw new Error("GitHub returned an empty battle HUD layout blob.");
  let layouts;
  try{const decoded=Buffer.from(encoded,"base64").toString("utf8").replace(/\\n\s*$/,"");layouts=JSON.parse(decoded);}catch{throw new Error("ملف تصميم شاشة المعركة على فرع Studio ليس JSON صالحاً.");}
  validateRemoteLayouts(layouts);
  const state={layouts,sha:meta.sha||null,headSha};
  remoteLayoutsCache=state;remoteLayoutsCacheAt=Date.now();
  return state;
 }catch(apiError){
  try{
   const layouts=await readRawLayouts(headSha||branch());
   const state={layouts,sha:null,headSha};
   remoteLayoutsCache=state;remoteLayoutsCacheAt=Date.now();
   return {...state,readFallback:"raw"};
  }catch(rawError){
   if(remoteLayoutsCache&&Date.now()-remoteLayoutsCacheAt<=REMOTE_CACHE_MAX_STALE_MS)return {...remoteLayoutsCache,cached:true,stale:true};
   throw new Error("تعذر قراءة تصميم شاشة المعركة من GitHub API وRaw: "+apiError.message+"; "+rawError.message);
  }
 }
}
async function readLayoutsAtCommit(commitSha){
 const meta=await github("/contents/"+FILE+"?ref="+encodeURIComponent(commitSha),{},true);
 if(!meta)return {};
 let encoded=typeof meta.content==="string"?meta.content.trim():"";
 if(!encoded){
  if(!meta.sha)throw new Error("GitHub returned an empty historical layout file without a blob SHA.");
  const blob=await github("/git/blobs/"+meta.sha);
  encoded=String(blob.content||"").replace(/\s/g,"");
 }
 if(!encoded)throw new Error("GitHub returned an empty historical battle HUD layout blob.");
 let layouts;
 try{layouts=JSON.parse(Buffer.from(encoded,"base64").toString("utf8").replace(/\\n\s*$/,""));}catch{throw new Error("تعذر قراءة نسخة أساس مسودة شاشة المعركة القديمة.");}
 if(!layouts||typeof layouts!=="object"||Array.isArray(layouts))throw new Error("بنية نسخة أساس شاشة المعركة القديمة غير صالحة.");
 return layouts;
}
async function writeGitTree(expectedHeadSha,layouts,files){
 const ref=await github("/git/ref/heads/"+branch());
 const parentSha=ref?.object?.sha;
 if(!parentSha)throw new Error("تعذر تحديد آخر نسخة من فرع Studio.");
 if(expectedHeadSha&&parentSha!==expectedHeadSha){const conflict=new Error("تغير فرع Studio أثناء المزامنة. بقيت المسودة المحلية محفوظة؛ اضغط المزامنة مرة أخرى.");conflict.code="STUDIO_WRITE_CONFLICT";throw conflict;}
 const parent=await github("/git/commits/"+parentSha);
 const treeEntries=[];
 for(const file of files){
  const blob=await github("/git/blobs",{method:"POST",body:JSON.stringify({content:file.content,encoding:file.encoding})});
  treeEntries.push({path:file.path,mode:"100644",type:"blob",sha:blob.sha});
 }
 const json=JSON.stringify(layouts,null,2)+"\n";
 const layoutBlob=await github("/git/blobs",{method:"POST",body:JSON.stringify({content:json,encoding:"utf-8"})});
 treeEntries.push({path:FILE,mode:"100644",type:"blob",sha:layoutBlob.sha});
 const tree=await github("/git/trees",{method:"POST",body:JSON.stringify({base_tree:parent.tree.sha,tree:treeEntries})});
 const commit=await github("/git/commits",{method:"POST",body:JSON.stringify({message:"studio: save battle HUD draft after preview",tree:tree.sha,parents:[parentSha]})});
 await github("/git/refs/heads/"+branch(),{method:"PATCH",body:JSON.stringify({sha:commit.sha,force:false})});
 return {sha:layoutBlob.sha,commitSha:commit.sha};
}
function imageData(value){
 if(typeof value!=="string"||value.length>12_000_000)return null;
 const match=value.match(/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=\r\n]+)$/i);
 if(!match)return null;
 const type=match[1].toLowerCase();
 return {mime:"image/"+(type==="jpg"?"jpeg":type),extension:type==="jpeg"||type==="jpg"?"jpg":type==="svg+xml"?"svg":type,content:match[2].replace(/\s/g,"")};
}
function safeAssetPath(value){
 return typeof value==="string"&&value.startsWith("/assets/")&&!value.includes("..")&&!value.startsWith("//");
}
function storedAssetPath(value){
 if(safeAssetPath(value))return value;
 if(typeof value==="string"&&value.startsWith("/api/studio/battle-hud?asset=")){
  try{const parsed=new URL(value,"http://studio.local");const candidate=parsed.searchParams.get("asset");return safeAssetPath(candidate)&&candidate.startsWith("/assets/studio/battle-hud/")?candidate:null;}catch{return null;}
 }
 return null;
}
function previewAssetPath(value){return safeAssetPath(value)&&value.startsWith("/assets/studio/battle-hud/")?"/api/studio/battle-hud?asset="+encodeURIComponent(value):value;}
function exposeLayoutAssets(layout){
 return {...layout,background:previewAssetPath(layout.background),elements:(Array.isArray(layout.elements)?layout.elements:[]).map(item=>({...item,asset:previewAssetPath(item.asset)}))};
}
export async function GET(req){
 const url=new URL(req.url);
 const assetPath=url.searchParams.get("asset");
 if(assetPath!==null){
  if(!assetPath.startsWith("/assets/studio/battle-hud/")||assetPath.includes("..")||assetPath.includes("?")||assetPath.includes("#")||assetPath.startsWith("//"))return NextResponse.json({error:"مسار صورة شاشة المعركة غير صالح."},{status:400});
  const extension=assetPath.slice(assetPath.lastIndexOf(".")+1).toLowerCase();
  const contentType=({png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",svg:"image/svg+xml"})[extension];
  if(!contentType)return NextResponse.json({error:"نوع صورة شاشة المعركة غير مدعوم."},{status:415});
  try{
   let bytes;
   const readGitHubAsset=async()=>{
    let apiError=null;
    if(process.env.STUDIO_GITHUB_TOKEN){
     try{
      // Prefer the Git blob API for large assets; the Contents API may omit
      // inline content for files larger than its inline-content threshold.
      const meta=await github("/contents/web/public"+assetPath+"?ref="+encodeURIComponent(branch()));
      if(!meta||meta.type!=="file"||!meta.sha)throw new Error("صورة شاشة المعركة غير موجودة في فرع Studio.");
      const blob=await github("/git/blobs/"+meta.sha);
      if(blob?.encoding!=="base64"||typeof blob.content!=="string"||!blob.content.trim())throw new Error("تعذر قراءة بيانات صورة شاشة المعركة من GitHub.");
      const remoteBytes=Buffer.from(blob.content.replace(/\s/g,""),"base64");
      if(!remoteBytes.length)throw new Error("ملف صورة شاشة المعركة فارغ.");
      return remoteBytes;
     }catch(error){apiError=error;}
    }
    const branchPath=branch().split("/").map(encodeURIComponent).join("/");
    const filePath=("web/public"+assetPath).split("/").map(encodeURIComponent).join("/");
    const rawUrl="https://raw.githubusercontent.com/"+repo()+"/"+branchPath+"/"+filePath;
    const rawResponse=await fetch(rawUrl,{cache:"no-store",signal:AbortSignal.timeout(12_000)});
    if(!rawResponse.ok)throw new Error("تعذر تحميل صورة شاشة المعركة من GitHub (API: "+(apiError?.message||"غير متاح")+"؛ Raw HTTP: "+rawResponse.status+").");
    const rawType=(rawResponse.headers.get("content-type")||"").split(";")[0].toLowerCase();
    if(!rawType.startsWith("image/")&&rawType!=="application/octet-stream")throw new Error("أعاد مصدر صورة شاشة المعركة نوع محتوى غير صالح: "+(rawType||"missing")+".");
    const rawBytes=Buffer.from(await rawResponse.arrayBuffer());
    if(!rawBytes.length)throw new Error("ملف صورة شاشة المعركة فارغ.");
    return rawBytes;
   };
   if(getStudioStorageDriver()==="local"){
    const target=path.resolve(localPublicRoot(),assetPath.slice(1));
    const root=path.resolve(localPublicRoot());
    if(!target.startsWith(root+path.sep))return NextResponse.json({error:"مسار صورة شاشة المعركة غير صالح."},{status:400});
    try{
     bytes=await readFile(target);
    }catch(error){
     if(error.code!=="ENOENT")throw error;
     // A local layout can reference an image stored only on the Studio branch.
     bytes=await readGitHubAsset();
    }
   }else{
    bytes=await readGitHubAsset();
   }
   return new NextResponse(bytes,{headers:{"Content-Type":contentType,"Cache-Control":"public, max-age=300","X-Content-Type-Options":"nosniff"}});
  }catch(error){return NextResponse.json({error:error.message||"تعذر تحميل صورة شاشة المعركة."},{status:502});}
 }
 const stage=stageOf(url.searchParams.get("stage")||1);
 if(!stage)return NextResponse.json({error:"رقم المرحلة غير صالح."},{status:400});
 try{
  let state,localSha=null;
  if(getStudioStorageDriver()==="local"){
   state=await readLocalLayouts();
   if(state.sha===null)state=await readAll({allowCache:true});
   else localSha=state.sha;
  }else state=await readAll({allowCache:true});
  const layout=state.layouts[String(stage)]||{version:1,stage,canvas:{width:1120,height:700},elements:[]};
  return NextResponse.json({layout:exposeLayoutAssets(layout),layouts:state.layouts,sha:state.sha,headSha:state.headSha,localSha},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return NextResponse.json({error:error.message||"تعذر قراءة تصميم شاشة المعركة."},{status:503});}
}
export async function PUT(req){
 if(!authorized(req))return NextResponse.json({error:"يلزم تسجيل الدخول إلى Studio."},{status:401});
 if(getStudioStorageDriver()!=="local")return NextResponse.json({error:"الحفظ المباشر معطل في الإنتاج. احفظ المسودة في المتصفح ثم زامنها من مركز الإصدار."},{status:409});
 try{
  const body=await req.json(),stage=stageOf(body.stage),layout=body.layout;
  if(!stage||!layout||!Array.isArray(layout.elements)||layout.elements.length>100)return NextResponse.json({error:"بيانات التصميم غير صالحة."},{status:400});
  const files=[];
  const normalized={...layout,stage,version:1};
  const background=imageData(normalized.background);
  if(normalized.background!==undefined&&normalized.background!==""&&!background&&!storedAssetPath(normalized.background))return NextResponse.json({error:"صورة خلفية المرحلة غير صالحة."},{status:400});
  if(!background&&normalized.background)normalized.background=storedAssetPath(normalized.background);
  if(background){
   const digest=createHash("sha256").update(Buffer.from(background.content,"base64")).digest("hex").slice(0,16);
   const path="web/public/assets/studio/battle-hud/stage-"+stage+"/background-"+digest+"."+background.extension;
   files.push({path,content:background.content,encoding:"base64"});
   normalized.background="/assets/studio/battle-hud/stage-"+stage+"/"+path.split("/").pop();
  }
  normalized.elements=normalized.elements.map((item,index)=>{
   if(!item||typeof item.id!=="string"||item.id.length>120||![item.x,item.y,item.width,item.height,item.rotation,item.z,item.opacity].every(Number.isFinite)||item.width<1||item.height<1||item.width>4000||item.height>4000||item.x<0||item.x>1120||item.y<0||item.y>700||item.opacity<0||item.opacity>1||typeof item.visible!=="boolean")throw new Error("يوجد عنصر بقيم موضع أو حجم غير صالحة.");
   if(item.id.startsWith("custom-button-")&&!["pause","settings","speed","audio","journal","inventory","plants","phases","monsters"].includes(item.action))throw new Error("وظيفة الزر غير مدعومة.");
   const asset=imageData(item.asset);
   if(asset){
    const suffix=createHash("sha256").update(Buffer.from(asset.content,"base64")).digest("hex").slice(0,16);
    const path="web/public/assets/studio/battle-hud/stage-"+stage+"/elements/"+index+"-"+suffix+"."+asset.extension;
    files.push({path,content:asset.content,encoding:"base64"});
    return {...item,asset:"/assets/studio/battle-hud/stage-"+stage+"/elements/"+index+"-"+suffix+"."+asset.extension};
   }
   if(item.asset&&!storedAssetPath(item.asset))throw new Error("مسار صورة العنصر غير صالح.");
   return item.asset?{...item,asset:storedAssetPath(item.asset)}:item;
  });
  const layouts={...(body.layouts&&typeof body.layouts==="object"&&!Array.isArray(body.layouts)?body.layouts:{}),[String(stage)]:normalized};
  if(getStudioStorageDriver()==="local"){
   const current=await readLocalLayouts();
   if((body.localSha||null)!==current.sha)return NextResponse.json({error:"تغير التصميم المحلي منذ تحميله. أعد تحميله قبل الحفظ."},{status:409});
   await persistLocalAssets(files);
   const savedSha=await writeLocalJsonAtomically(localLayoutPath(),layouts,current.sha,{conflictMessage:"تغير تصميم شاشة المعركة أثناء الحفظ. أعد تحميله ثم حاول مجدداً."});
   const verified=await readLocalLayouts();
   if(verified.sha!==savedSha)return NextResponse.json({error:"تعذر التحقق من الحفظ المحلي لتصميم شاشة المعركة."},{status:409});
   return NextResponse.json({ok:true,stage,sha:verified.sha,localSha:verified.sha,layouts,storage:"local",published:false});
  }
  return NextResponse.json({error:"الحفظ المباشر متاح في مساحة Studio المحلية فقط.",code:"LOCAL_WORKSPACE_REQUIRED"},{status:403});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ تصميم شاشة المعركة."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:503});}
}

export async function POST(req){
 if(!authorized(req))return NextResponse.json({error:"يلزم تسجيل الدخول إلى Studio."},{status:401});
 if(!canWriteStudioStorage())return NextResponse.json({error:"مزامنة مسودة شاشة المعركة متاحة من مساحة Studio المحلية فقط.",code:"LOCAL_WORKSPACE_REQUIRED"},{status:403});
 if(!isReleaseCenterRequest(req))return NextResponse.json({error:"مزامنة مسودة شاشة المعركة متاحة حصرياً من مركز الإصدار.",code:"RELEASE_CENTER_ONLY"},{status:403});
 try{
  const body=await req.json();
  if(body.operation!=="sync-local-draft"||!body.layouts||typeof body.layouts!=="object"||Array.isArray(body.layouts))return NextResponse.json({error:"بيانات مزامنة المسودة غير صالحة."},{status:400});
  if(body.headSha&&!/^[a-f0-9]{40}$/i.test(String(body.headSha)))return NextResponse.json({error:"نسخة المصدر المحلية غير صالحة."},{status:400});
  const current=await readAll({allowCache:false});
  const hasBaseLayouts=body.baseLayouts&&typeof body.baseLayouts==="object"&&!Array.isArray(body.baseLayouts)&&Object.keys(body.layouts).every(key=>Object.prototype.hasOwnProperty.call(body.baseLayouts,key));
  if(hasBaseLayouts){
   for(const key of Object.keys(body.layouts)){
    const stage=stageOf(key);
    if(!Object.prototype.hasOwnProperty.call(body.baseLayouts,key))return NextResponse.json({error:"لا توجد نسخة أساس محفوظة للمرحلة "+stage+". احتفظ بالمسودة ثم أعد تحميل هذه المرحلة وحل التعارض قبل المزامنة."},{status:409});
    if(!sameLayout(current.layouts[key]??null,body.baseLayouts[key]??null))return NextResponse.json({error:"تعارض في المرحلة "+stage+": تغير تصميم هذه المرحلة على فرع Studio بعد بدء تعديلاتك. بقيت مسودتك المحلية محفوظة؛ راجع النسختين قبل المتابعة."},{status:409});
   }
  }else{
   if(!body.headSha)return NextResponse.json({error:"لا تحتوي المسودة القديمة على نسخة مصدر يمكن استعادتها. بقيت المسودة محفوظة؛ افتح المرحلة واحفظها من جديد بعد مراجعة التصميم الحالي."},{status:409});
   if(current.headSha!==body.headSha){
    const comparison=await github("/compare/"+encodeURIComponent(body.headSha)+"..."+encodeURIComponent(current.headSha));
    if(!["ahead","identical"].includes(comparison.status))return NextResponse.json({error:"تعذر ترحيل المسودة القديمة بأمان لأن نسخة أساسها ليست سلفاً لفرع Studio الحالي. بقيت المسودة محفوظة؛ راجع التصميم يدوياً قبل إعادة الحفظ."},{status:409});
    const historicalLayouts=await readLayoutsAtCommit(body.headSha);
    for(const key of Object.keys(body.layouts)){
     const stage=stageOf(key);
     if(!stage)return NextResponse.json({error:"رقم مرحلة غير صالح في المسودة القديمة."},{status:400});
     if(!sameLayout(current.layouts[key]??null,historicalLayouts[key]??null))return NextResponse.json({error:"تعارض في المرحلة "+stage+": تغير تصميم هذه المرحلة بعد حفظ المسودة القديمة. بقيت المسودة محفوظة؛ راجع النسختين قبل المتابعة."},{status:409});
    }
   }
  }
  const layouts={...current.layouts},files=[];
  for(const [key,value] of Object.entries(body.layouts)){
   const stage=stageOf(key);
   if(!stage||!value||!Array.isArray(value.elements)||value.elements.length>100)return NextResponse.json({error:"تخطيط إحدى المراحل غير صالح: "+key},{status:400});
   const layout={...value,stage,version:1};
   const background=imageData(layout.background);
   if(layout.background&& !background&&!storedAssetPath(layout.background))throw new Error("صورة خلفية المرحلة "+stage+" غير صالحة.");
   if(background){
    const digest=createHash("sha256").update(Buffer.from(background.content,"base64")).digest("hex").slice(0,16);
    const name="background-"+digest+"."+background.extension;
    files.push({path:"web/public/assets/studio/battle-hud/stage-"+stage+"/"+name,content:background.content,encoding:"base64"});
    layout.background="/assets/studio/battle-hud/stage-"+stage+"/"+name;
   }else if(layout.background)layout.background=storedAssetPath(layout.background);
   layout.elements=layout.elements.map((item,index)=>{
    if(!item||typeof item.id!=="string"||item.id.length>120||![item.x,item.y,item.width,item.height,item.rotation,item.z,item.opacity].every(Number.isFinite)||item.width<1||item.height<1||item.width>4000||item.height>4000||item.x<0||item.x>1120||item.y<0||item.y>700||item.opacity<0||item.opacity>1||typeof item.visible!=="boolean")throw new Error("يوجد عنصر غير صالح في المرحلة "+stage+".");
    if(item.id.startsWith("custom-button-")&& !["pause","settings","speed","audio","journal","inventory","plants","phases","monsters"].includes(item.action))throw new Error("وظيفة زر غير مدعومة في المرحلة "+stage+".");
    const asset=imageData(item.asset);
    if(asset){
     const digest=createHash("sha256").update(Buffer.from(asset.content,"base64")).digest("hex").slice(0,16);
     const name=index+"-"+digest+"."+asset.extension;
     files.push({path:"web/public/assets/studio/battle-hud/stage-"+stage+"/elements/"+name,content:asset.content,encoding:"base64"});
     return {...item,asset:"/assets/studio/battle-hud/stage-"+stage+"/elements/"+name};
    }
    if(item.asset&&!storedAssetPath(item.asset))throw new Error("مسار صورة العنصر غير صالح في المرحلة "+stage+".");
    return item.asset?{...item,asset:storedAssetPath(item.asset)}:item;
   });
   layouts[String(stage)]=layout;
  }
  if(!Object.keys(body.layouts).length)return NextResponse.json({error:"المسودة المحلية فارغة."},{status:400});
  const result=await writeGitTree(current.headSha,layouts,files);
  return NextResponse.json({ok:true,storage:"studio-source",published:false,headSha:result.commitSha,layouts,syncedStages:Object.keys(body.layouts).length,syncedFiles:files.length});
 }catch(error){return NextResponse.json({error:error.message||"تعذرت مزامنة المسودة المحلية."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:503});}
}
