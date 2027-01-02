import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {canWriteStudioStorage} from "../../../../game/studio/storageDriver.mjs";
import {isReleaseCenterRequest} from "../../../../game/studio/releaseCenterRequest.mjs";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
import {mergeBattleHudDraftLayouts} from "../../../../game/studio/battleHudDraftMerge.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const FILE="web/game/data/battleHudLayouts.json";
const authorized=req=>verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",req.cookies.get(COOKIE)?.value||"");
const stageOf=value=>Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=100?Number(value):0;
const branch=()=>process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
const releaseBranch=()=>process.env.STUDIO_PUBLISH_BRANCH||"main";
const repo=()=>process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
const api=(path)=>"https://api.github.com/repos/"+repo()+path;
const headers=()=>({Authorization:"Bearer "+(process.env.STUDIO_GITHUB_TOKEN||""),Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"});
function githubErrorMessage(data,status){
 const message=typeof data?.message==="string"?data.message:"GitHub request failed.";
 const errors=Array.isArray(data?.errors)?data.errors.slice(0,5).map(item=>{
  if(typeof item==="string")return item.slice(0,240);
  if(!item||typeof item!=="object")return "";
  return [item.resource,item.field,item.code,item.message].filter(value=>typeof value==="string"&&value.length).join(": ").slice(0,240);
 }).filter(Boolean):[];
 return "GitHub request failed (HTTP "+status+"): "+message.slice(0,500)+(errors.length?" — "+errors.join("; "):"");
}
async function github(path,options={},allow404=false){
 const method=(options.method||"GET").toUpperCase();
 // GitHub blob creation is content-addressed and idempotent: retrying the same
 // payload after a network timeout cannot change a branch or create duplicate content.
 const retryable=method==="GET"||(method==="POST"&&path==="/git/blobs");
 const maxAttempts=retryable?3:1;
 let lastError=null;
 for(let attempt=0;attempt<maxAttempts;attempt+=1){
  let response,raw="",data=null;
  try{
   const timeoutMs=options.timeoutMs||(method==="POST"&&path==="/git/blobs"?180_000:retryable?8_000:15_000);
   const fetchOptions={...options};delete fetchOptions.timeoutMs;
   response=await fetch(api(path),{...fetchOptions,headers:headers(),cache:"no-store",signal:AbortSignal.timeout(timeoutMs)});
   raw=await response.text();
   try{data=raw?JSON.parse(raw):null;}catch{data=null;}
  }catch(error){
   lastError=error;
   if(!retryable||attempt===maxAttempts-1)break;
   await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
   continue;
  }
  if(response.status===404&&allow404)return null;
  if(response.ok){
   if(data===null)throw new Error("GitHub returned an empty or invalid JSON response for "+path+".");
   return data;
  }
  const message=githubErrorMessage(data,response.status);
  if(!retryable||![429,502,503,504].includes(response.status)||attempt===maxAttempts-1)throw new Error(message);
  lastError=new Error(message);
  const retryAfter=Number(response.headers.get("retry-after"));
  const delay=Number.isFinite(retryAfter)&&retryAfter>0?Math.min(1500,retryAfter*1000):250*(attempt+1);
  await new Promise(resolve=>setTimeout(resolve,delay));
 }
 throw new Error("تعذر إكمال طلب GitHub ("+path+") بعد "+maxAttempts+" محاولات: "+(lastError?.message||"انتهت مهلة الاتصال."));
}
async function readRawLayoutsAtRef(ref,sourceBranch=branch()){
 const revision=typeof ref==="string"?ref:ref?.object?.sha||sourceBranch;
 const branchPath=String(revision).split("/").map(encodeURIComponent).join("/");
 const rawUrl="https://raw.githubusercontent.com/"+repo()+"/"+branchPath+"/web/game/data/battleHudLayouts.json";
 const response=await fetch(rawUrl,{headers:process.env.STUDIO_GITHUB_TOKEN?{Authorization:"Bearer "+process.env.STUDIO_GITHUB_TOKEN}:undefined,cache:"no-store",signal:AbortSignal.timeout(10_000)});
 if(response.status===404)return null;
 if(!response.ok)throw new Error("تعذر تحميل تصميم شاشة المعركة من مصدر GitHub البديل (HTTP "+response.status+").");
 const raw=await response.text();
 let layouts;
 try{layouts=raw?JSON.parse(raw):null;}catch{throw new Error("مصدر GitHub البديل أعاد ملف تصميم شاشة المعركة بصيغة JSON غير صالحة.");}
 if(!layouts||typeof layouts!=="object"||Array.isArray(layouts))throw new Error("بنية ملف تصميم شاشة المعركة غير صالحة.");
 return layouts;
}
async function readRawLayouts(ref,sourceBranch=branch()){
 const layouts=await readRawLayoutsAtRef(ref,sourceBranch);
 return {layouts:layouts||{},sha:null,headSha:ref?.object?.sha||null};
}
async function readAll(sourceBranch=branch()){
 let ref=null,apiError=null;
 try{
  if(process.env.STUDIO_GITHUB_TOKEN)ref=await github("/git/ref/heads/"+encodeURIComponent(sourceBranch));
  else throw new Error("STUDIO_GITHUB_TOKEN is unavailable.");
  const headSha=ref?.object?.sha;
  if(!headSha)throw new Error("تعذر تحديد آخر نسخة من فرع Studio.");
  const meta=await github("/contents/"+FILE+"?ref="+encodeURIComponent(headSha),{},true);
  if(!meta)return {layouts:{},sha:null,headSha};
  let encoded=typeof meta.content==="string"?meta.content.trim():"";
  if(!encoded){
   if(!meta.sha)throw new Error("GitHub returned an empty layout file without a blob SHA.");
   const blob=await github("/git/blobs/"+meta.sha);
   encoded=String(blob.content||"").replace(/\s/g,"");
  }
  if(!encoded)throw new Error("GitHub returned an empty battle HUD layout blob.");
  let layouts;
  try{const decoded=Buffer.from(encoded,"base64").toString("utf8").replace(/\\n\s*$/,"");layouts=JSON.parse(decoded);}catch{throw new Error("ملف تصميم شاشة المعركة على فرع Studio ليس JSON صالحاً.");}
  if(!layouts||typeof layouts!=="object"||Array.isArray(layouts))throw new Error("بنية ملف تصميم شاشة المعركة غير صالحة.");
  return {layouts,sha:meta.sha||null,headSha};
 }catch(error){apiError=error;}
 try{return await readRawLayouts(ref,sourceBranch);}
 catch(rawError){
  throw new Error("تعذر قراءة تصميم شاشة المعركة من GitHub عبر API والمصدر البديل: "+(apiError?.message||"API unavailable")+"؛ "+(rawError?.message||"Raw source unavailable"));
 }
}
async function readLayoutsAtCommit(commitSha){
 try{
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
 }catch(apiError){
  try{
   const historicalLayouts=await readRawLayoutsAtRef(commitSha);
   return historicalLayouts||{};
  }catch(rawError){
   throw new Error("تعذر قراءة نسخة أساس مسودة شاشة المعركة القديمة من GitHub عبر API والمصدر البديل: "+(apiError?.message||"API unavailable")+"؛ "+(rawError?.message||"Raw source unavailable"));
  }
 }
}
async function writeGitTree(expectedHeadSha,layouts,files){
 const ref=await github("/git/ref/heads/"+branch());
 const parentSha=ref?.object?.sha;
 if(!parentSha)throw new Error("تعذر تحديد آخر نسخة من فرع Studio.");
 if(!expectedHeadSha){const conflict=new Error("تعذر التحقق من نسخة أساس تصميم شاشة المعركة. أعد تحميل التصميم قبل المزامنة.");conflict.code="STUDIO_WRITE_CONFLICT";throw conflict;}
 if(parentSha!==expectedHeadSha){const conflict=new Error("تغير فرع Studio أثناء المزامنة. بقيت المسودة المحلية محفوظة؛ اضغط المزامنة مرة أخرى.");conflict.code="STUDIO_WRITE_CONFLICT";throw conflict;}
 const parent=await github("/git/commits/"+parentSha);
 const json=JSON.stringify(layouts,null,2)+"\n";
 const assetBlobs=[];
 // Upload artwork sequentially. Even a small parallel batch can saturate a
 // slow local-to-GitHub connection when image payloads are large.
 for(const file of files){
  const bytes=file.encoding==="base64"?Math.floor(file.content.length*3/4):Buffer.byteLength(file.content,"utf8");
  try{
   assetBlobs.push(await github("/git/blobs",{method:"POST",timeoutMs:Math.min(300_000,Math.max(90_000,Math.ceil(bytes/262144)*15_000)),body:JSON.stringify({content:file.content,encoding:file.encoding})}));
  }catch(error){
   throw new Error("تعذر رفع أصل شاشة المعركة "+file.path+" ("+bytes+" بايت): "+(error?.message||"GitHub upload failed"));
  }
 }
 const layoutBlob=await github("/git/blobs",{method:"POST",body:JSON.stringify({content:json,encoding:"utf-8"})});
 const treeEntries=files.map((file,index)=>({path:file.path,mode:"100644",type:"blob",sha:assetBlobs[index].sha}));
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
function previewAssetPath(value,preview=false,ref=null){
 if(!safeAssetPath(value)||!value.startsWith("/assets/studio/battle-hud/"))return value;
 if(!preview)return value;
 // Serve Studio preview artwork directly from the exact GitHub snapshot. The
 // local API proxy can be unreachable even while the browser can read GitHub.
 const revision=typeof ref==="string"&&ref?ref:branch();
 const branchPath=revision.split("/").map(encodeURIComponent).join("/");
 return "https://raw.githubusercontent.com/"+repo()+"/"+branchPath+"/web/public"+value;
}
function exposeLayoutAssets(layout,preview=false,ref=null){
 return {...layout,background:previewAssetPath(layout.background,preview,ref),elements:(Array.isArray(layout.elements)?layout.elements:[]).map(item=>({...item,asset:previewAssetPath(item.asset,preview,ref)}))};
}
export async function GET(req){
 const url=new URL(req.url);
 const assetPath=url.searchParams.get("asset");
 const previewRequested=url.searchParams.get("preview")==="1";
 const previewAuthorized=authorized(req);
 if(previewRequested&&!previewAuthorized)return NextResponse.json({error:"يلزم تسجيل الدخول إلى Studio لقراءة مسودة شاشة المعركة.",code:"STUDIO_SESSION_REQUIRED"},{status:401,headers:{"Cache-Control":"no-store"}});
 const preview=previewRequested;
 const sourceBranch=preview?branch():releaseBranch();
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
      const meta=await github("/contents/web/public"+assetPath+"?ref="+encodeURIComponent(sourceBranch));
      if(!meta||meta.type!=="file"||!meta.sha)throw new Error("صورة شاشة المعركة غير موجودة في فرع Studio.");
      const blob=await github("/git/blobs/"+meta.sha);
      if(blob?.encoding!=="base64"||typeof blob.content!=="string"||!blob.content.trim())throw new Error("تعذر قراءة بيانات صورة شاشة المعركة من GitHub.");
      const remoteBytes=Buffer.from(blob.content.replace(/\s/g,""),"base64");
      if(!remoteBytes.length)throw new Error("ملف صورة شاشة المعركة فارغ.");
      return remoteBytes;
     }catch(error){apiError=error;}
    }
    const branchPath=sourceBranch.split("/").map(encodeURIComponent).join("/");
    const filePath=("web/public"+assetPath).split("/").map(encodeURIComponent).join("/");
    const rawUrl="https://raw.githubusercontent.com/"+repo()+"/"+branchPath+"/"+filePath;
    const rawHeaders=process.env.STUDIO_GITHUB_TOKEN?{Authorization:"Bearer "+process.env.STUDIO_GITHUB_TOKEN}:undefined;
    let rawResponse=await fetch(rawUrl,{headers:rawHeaders,cache:"no-store",signal:AbortSignal.timeout(12_000)});
    let rawStatus=rawResponse.status;
    // A configured token can be valid for the API but rejected by the raw
    // host/proxy. Public repositories must still be readable anonymously.
    if(!rawResponse.ok&&rawHeaders){
     const publicResponse=await fetch(rawUrl,{cache:"no-store",signal:AbortSignal.timeout(12_000)});
     if(publicResponse.ok){rawResponse=publicResponse;rawStatus=publicResponse.status;}
     else rawStatus=publicResponse.status;
    }
    if(!rawResponse.ok)throw new Error("تعذر تحميل صورة شاشة المعركة من GitHub (API: "+(apiError?.message||"غير متاح")+"؛ Raw HTTP: "+rawStatus+").");
    const rawType=(rawResponse.headers.get("content-type")||"").split(";")[0].toLowerCase();
    if(!rawType.startsWith("image/")&&rawType!=="application/octet-stream")throw new Error("أعاد مصدر صورة شاشة المعركة نوع محتوى غير صالح: "+(rawType||"missing")+".");
    const rawBytes=Buffer.from(await rawResponse.arrayBuffer());
    if(!rawBytes.length)throw new Error("ملف صورة شاشة المعركة فارغ.");
    return rawBytes;
   };
   bytes=await readGitHubAsset();
   return new NextResponse(bytes,{headers:{"Content-Type":contentType,"Cache-Control":"public, max-age=300","X-Content-Type-Options":"nosniff"}});
  }catch(error){return NextResponse.json({error:error.message||"تعذر تحميل صورة شاشة المعركة."},{status:502});}
 }
 const stage=stageOf(url.searchParams.get("stage")||1);
 if(!stage)return NextResponse.json({error:"رقم المرحلة غير صالح."},{status:400});
 try{
  const state=await readAll(sourceBranch);
  const layout=state.layouts[String(stage)]||{version:1,stage,canvas:{width:1120,height:700},elements:[]};
  const backgrounds=Object.fromEntries(Object.entries(state.layouts).map(([key,value])=>[key,previewAssetPath(value?.background,preview,state.headSha)]));
  return NextResponse.json({layout:exposeLayoutAssets(layout,preview,state.headSha),layouts:state.layouts,backgrounds,sha:state.sha,headSha:state.headSha,sourceBranch},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return NextResponse.json({error:error.message||"تعذر قراءة تصميم شاشة المعركة."},{status:503});}
}
export async function POST(req){
 if(!authorized(req))return NextResponse.json({error:"يلزم تسجيل الدخول إلى Studio."},{status:401});
 if(!canWriteStudioStorage())return NextResponse.json({error:"مزامنة مسودة شاشة المعركة متاحة من مساحة Studio المحلية فقط.",code:"LOCAL_WORKSPACE_REQUIRED"},{status:403});
 if(!isReleaseCenterRequest(req))return NextResponse.json({error:"مزامنة مسودة شاشة المعركة متاحة حصرياً من مركز الإصدار.",code:"RELEASE_CENTER_ONLY"},{status:403});
 try{
  const body=await req.json();
  if(body.operation!=="sync-local-draft"||!body.layouts||typeof body.layouts!=="object"||Array.isArray(body.layouts))return NextResponse.json({error:"بيانات مزامنة المسودة غير صالحة."},{status:400});
  if(body.headSha&&!/^[a-f0-9]{40}$/i.test(String(body.headSha)))return NextResponse.json({error:"نسخة المصدر المحلية غير صالحة."},{status:400});
  const current=await readAll();
  for(const key of Object.keys(body.layouts))if(!stageOf(key))return NextResponse.json({error:"رقم مرحلة غير صالح في المسودة المحلية: "+key},{status:400});
  const baseLayouts=body.baseLayouts&&typeof body.baseLayouts==="object"&&!Array.isArray(body.baseLayouts)?body.baseLayouts:{};
  const missingBaseKeys=Object.keys(body.layouts).filter(key=>!Object.prototype.hasOwnProperty.call(baseLayouts,key));
  let historicalLayouts=null;
  if(missingBaseKeys.length){
   if(!body.headSha)return NextResponse.json({error:"لا تحتوي المسودة المحلية على نسخة أساس كاملة، ولا توجد نسخة مصدر محفوظة يمكن استعادتها. بقيت المسودة كما هي؛ لا تحذفها. أعد فتح التصميم بعد حفظ نسخة احتياطية من المسودة."},{status:409});
   if(current.headSha!==body.headSha){
    const comparison=await github("/compare/"+encodeURIComponent(body.headSha)+"..."+encodeURIComponent(current.headSha));
    if(!["ahead","identical"].includes(comparison.status))return NextResponse.json({error:"تعذر استعادة نسخة أساس المسودة القديمة بأمان لأن commit الأساس ليس سلفاً لفرع Studio الحالي. بقيت المسودة محفوظة دون تغيير."},{status:409});
   }
   historicalLayouts=await readLayoutsAtCommit(body.headSha);
  }
  const mergeResult=mergeBattleHudDraftLayouts({
   localLayouts:body.layouts,
   baseLayouts,
   historicalLayouts,
   remoteLayouts:current.layouts,
   // Battle HUD owns geometry and all HUD artwork; local draft wins overlapping edits.
   conflictResolution:"prefer-local"
  });
  if(mergeResult.conflicts.length){
   const conflict=mergeResult.conflicts[0];
   const fields=conflict.fields.slice(0,6).join("، ");
   return NextResponse.json({error:"تعارض فعلي في المرحلة "+conflict.stage+" ضمن: "+fields+". بقيت المسودة المحلية محفوظة؛ لا يمكن دمج هذه الحقول تلقائياً.",conflicts:conflict.fields,stage:conflict.stage},{status:409});
  }
  for(const [key,value] of Object.entries(mergeResult.layouts))body.layouts[key]=value;
  const mergedStages=mergeResult.mergedStages;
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
  return NextResponse.json({ok:true,storage:"studio-source",published:false,headSha:result.commitSha,layouts,syncedStages:Object.keys(body.layouts).length,syncedFiles:files.length,mergedStages,resolvedConflicts:mergeResult.resolvedConflicts});
 }catch(error){return NextResponse.json({error:error.message||"تعذرت مزامنة المسودة المحلية."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:503});}
}
