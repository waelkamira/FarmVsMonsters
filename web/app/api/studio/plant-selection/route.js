import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {canWriteStudioStorage} from "../../../../game/studio/storageDriver.mjs";
import {isReleaseCenterRequest} from "../../../../game/studio/releaseCenterRequest.mjs";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const repo=()=>process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
const branch=()=>process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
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
 // GETs are safe to retry. GitHub blob creation is content-addressed, so
 // retrying the identical payload after a timeout cannot move a branch or
 // create duplicate content. Tree/commit/ref mutations remain single-shot.
 const retryable=method==="GET"||(method==="POST"&&path==="/git/blobs");
 const maxAttempts=retryable?3:1;
 let lastError=null;
 for(let attempt=0;attempt<maxAttempts;attempt+=1){
  let response,raw="",data=null;
  try{
   const timeoutMs=options.timeoutMs||(method==="POST"&&path==="/git/blobs"?180_000:method==="GET"?20_000:45_000);
   const fetchOptions={...options};delete fetchOptions.timeoutMs;
   response=await fetch("https://api.github.com/repos/"+repo()+path,{...fetchOptions,headers:headers(),cache:"no-store",signal:AbortSignal.timeout(timeoutMs)});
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
async function writeLayoutAndImage(headSha,layout,imageBase64,imagePath,removeImagePath=""){
 const parent=await github("/git/commits/"+headSha);
 const layoutBlob=await github("/git/blobs",{method:"POST",body:JSON.stringify({content:JSON.stringify(layout,null,2)+"\n",encoding:"utf-8"})});
 const tree=[
  {path:"web/public/assets/ui/choose-plants/layout.json",mode:"100644",type:"blob",sha:layoutBlob.sha}
 ];
 if(imageBase64&&imagePath){
  const imageBlob=await github("/git/blobs",{method:"POST",body:JSON.stringify({content:imageBase64,encoding:"base64"})});
  tree.push({path:imagePath,mode:"100644",type:"blob",sha:imageBlob.sha});
 }
 if(removeImagePath&&removeImagePath!==imagePath)tree.push({path:removeImagePath,mode:"100644",type:"blob",sha:null});
 const nextTree=await github("/git/trees",{method:"POST",body:JSON.stringify({base_tree:parent.tree.sha,tree})});
 const commit=await github("/git/commits",{method:"POST",body:JSON.stringify({message:"Update Choose Your Plants layout and template",tree:nextTree.sha,parents:[headSha]})});
 const latest=await github("/git/ref/heads/"+encodeURIComponent(branch()));
 if(latest?.object?.sha!==headSha)throw new Error("تغير فرع Studio أثناء تجهيز قالب اختيار النباتات. لم يتم تطبيق التعديل؛ أعد تحميل المحرر.");
 await github("/git/refs/heads/"+branch(),{method:"PATCH",body:JSON.stringify({sha:commit.sha,force:false})});
 return commit.sha;
}
export async function GET(request){
 const token=request.cookies.get(COOKIE)?.value||"";
 if(!verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",token))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(!process.env.STUDIO_GITHUB_TOKEN)return NextResponse.json({error:"STUDIO_GITHUB_TOKEN is unavailable."},{status:503});
 try{
  const ref=await github("/git/ref/heads/"+encodeURIComponent(branch()));
  const headSha=ref?.object?.sha;
  if(!headSha)throw new Error("تعذر تحديد آخر نسخة من فرع Studio.");
  const file=await github("/contents/web/public/assets/ui/choose-plants/layout.json?ref="+encodeURIComponent(headSha),{},true);
  let layout=null;
  if(file?.content){const decoded=Buffer.from(String(file.content).replace(/\s/g,""),"base64").toString("utf8");layout=JSON.parse(decoded);}
  let previewBackground=null;
  if(typeof layout?.background==="string"&&/^\/assets\/ui\/choose-plants\/template(?:-[a-f0-9]{12})?\.(png|jpg|webp)$/.test(layout.background)){
   const extension=layout.background.split(".").pop();
   const assetPath="web/public"+layout.background;
   const asset=await github("/contents/"+assetPath.split("/").map(encodeURIComponent).join("/")+"?ref="+encodeURIComponent(headSha),{},true);
   if(asset?.content)previewBackground="data:image/"+(extension==="jpg"?"jpeg":extension)+";base64,"+String(asset.content).replace(/\s/g,"");
  }
  return NextResponse.json({headSha,layout,previewBackground},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return NextResponse.json({error:error?.message||"تعذر قراءة قالب اختيار النباتات."},{status:502});}
}
export async function POST(request){
 const token=request.cookies.get(COOKIE)?.value||"";
 if(!verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",token))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(!canWriteStudioStorage())return NextResponse.json({error:"مزامنة المسودة متاحة من بيئة Studio المحلية فقط."},{status:403});
 if(!isReleaseCenterRequest(request))return NextResponse.json({error:"مزامنة قالب اختيار النباتات متاحة حصرياً من مركز الإصدار.",code:"RELEASE_CENTER_ONLY"},{status:403});
 if(!process.env.STUDIO_GITHUB_TOKEN)return NextResponse.json({error:"STUDIO_GITHUB_TOKEN is unavailable."},{status:503});
 try{
  const body=await request.json();
  const currentRef=await github("/git/ref/heads/"+encodeURIComponent(branch()));
  const currentHeadSha=currentRef?.object?.sha;
  if(!currentHeadSha)return NextResponse.json({error:"تعذر تحديد آخر نسخة من فرع Studio."},{status:503});
  const currentFile=await github("/contents/web/public/assets/ui/choose-plants/layout.json?ref="+encodeURIComponent(currentHeadSha),{},true);
  let currentLayout=null;
  if(currentFile?.content)currentLayout=JSON.parse(Buffer.from(String(currentFile.content).replace(/\\s/g,""),"base64").toString("utf8"));
  const stable=value=>value&&typeof value==="object"?Array.isArray(value)?value.map(stable):Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
  if(!Object.prototype.hasOwnProperty.call(body||{},"baseLayout")||JSON.stringify(stable(currentLayout))!==JSON.stringify(stable(body.baseLayout)))return NextResponse.json({error:"تغير تخطيط اختيار النباتات في فرع Studio منذ فتح هذه المسودة. أعد تحميل القالب قبل المزامنة لتجنب فقدان تعديل أحدث.",code:"PLANT_SELECTION_LAYOUT_CONFLICT",headSha:currentHeadSha},{status:409});
  if(!body||body.version!==1||!body.regions||typeof body.regions!=="object"||Array.isArray(body.regions))return NextResponse.json({error:"بنية مسودة اختيار النباتات غير صالحة."},{status:400});
  let background="",imageBase64="",imagePath="";
  if(typeof body.background==="string"&&body.background){
   if(/^\/assets\/ui\/choose-plants\/template(?:-[a-f0-9]{12})?\.(png|jpg|webp)$/.test(body.background)){background=body.background;}
   else {
   const match=body.background.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
   if(!match)return NextResponse.json({error:"صورة القالب يجب أن تكون PNG أو JPEG أو WebP صالحة."},{status:400});
   const bytes=Buffer.from(match[2],"base64");
   if(!bytes.length||bytes.length>3*1024*1024)return NextResponse.json({error:"حجم صورة القالب يتجاوز الحد المسموح (3 ميغابايت)."},{status:413});
   const extension=match[1]==="jpeg"?"jpg":match[1];
   imageBase64=match[2];
   const digest=createHash("sha256").update(bytes).digest("hex").slice(0,12);
   imagePath="web/public/assets/ui/choose-plants/template-"+digest+"."+extension;
   background="/assets/ui/choose-plants/template-"+digest+"."+extension;
   }
  }
  const regions={};
  for(const id of ["title","selected","plants","monsters","actions"]){
   const value=body.regions[id];if(!value)continue;
   const x=Number(value.x)||0,y=Number(value.y)||0,scaleX=Number(value.scaleX)||1,scaleY=Number(value.scaleY)||1;
   if(![x,y,scaleX,scaleY].every(Number.isFinite)||Math.abs(x)>100||Math.abs(y)>100||scaleX<0.35||scaleX>3||scaleY<0.35||scaleY>3)return NextResponse.json({error:"قيم تخطيط غير صالحة للمنطقة "+id},{status:400});
   const visible=value.visible!==false,locked=value.locked===true;
   regions[id]={x,y,scaleX,scaleY,visible,locked};
  }
  let template=null;
  if(background&&body.template&&typeof body.template==="object"){
   const x=Number(body.template.x)||0,y=Number(body.template.y)||0,width=Number(body.template.width)||100;
   if(![x,y,width].every(Number.isFinite)||Math.abs(x)>100||Math.abs(y)>100||width<10||width>200)return NextResponse.json({error:"موضع أو حجم صورة القالب غير صالح."},{status:400});
   template={x,y,width};
  }
  const layout={version:1,regions,background,template,designWidth:Number(body.designWidth)||1600,designHeight:Number(body.designHeight)||900};
  const previousBackground=typeof currentLayout?.background==="string"?currentLayout.background:"";
  const managedImage=/^\/assets\/ui\/choose-plants\/template(?:-[a-f0-9]{12})?\.(png|jpg|webp)$/.test(previousBackground)?"web/public"+previousBackground:"";
  const nextBackground=background;
  const removeImagePath=managedImage&&previousBackground!==nextBackground?managedImage:"";
  const newHeadSha=await writeLayoutAndImage(currentHeadSha,layout,imageBase64,imagePath,removeImagePath);
  return NextResponse.json({success:true,branch:branch(),headSha:newHeadSha,layout},{headers:{"Cache-Control":"no-store"}});
 }catch(error){
  console.error("[plant-selection-sync] Failed to synchronize the local draft.",error);
  return NextResponse.json({error:"تعذرت مزامنة مسودة «اختر نباتاتك!» إلى فرع Studio: "+(error?.message||"خطأ غير معروف")},{status:502});
 }
}
