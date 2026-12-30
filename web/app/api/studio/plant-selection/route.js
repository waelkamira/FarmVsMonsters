import {NextResponse} from "next/server";
import {canWriteStudioStorage} from "../../../../game/studio/storageDriver.mjs";
import {isReleaseCenterRequest} from "../../../../game/studio/releaseCenterRequest.mjs";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const repo=()=>process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
const branch=()=>process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
const headers=()=>({Authorization:"Bearer "+(process.env.STUDIO_GITHUB_TOKEN||""),Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"});
async function github(path,options={},allow404=false){
 const response=await fetch("https://api.github.com/repos/"+repo()+path,{...options,headers:headers(),cache:"no-store",signal:AbortSignal.timeout(15000)});
 const raw=await response.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch{}
 if(response.status===404&&allow404)return null;
 if(!response.ok)throw new Error(data?.message||"GitHub request failed ("+response.status+").");
 return data;
}
async function writeFile(path,content,message){
 const current=await github("/contents/"+path.split("/").map(encodeURIComponent).join("/")+"?ref="+encodeURIComponent(branch())).catch(error=>{if(String(error.message).includes("Not Found"))return null;throw error;});
 const body={message,content:Buffer.from(content,"utf8").toString("base64"),branch:branch()};
 if(current?.sha)body.sha=current.sha;
 return github("/contents/"+path.split("/").map(encodeURIComponent).join("/"),{method:"PUT",body:JSON.stringify(body)});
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
  return NextResponse.json({headSha,layout},{headers:{"Cache-Control":"no-store"}});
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
  if(!currentHeadSha||!body?.headSha||body.headSha!==currentHeadSha)return NextResponse.json({error:"تغير فرع Studio منذ تحميل المسودة. أعد تحميل المحرر قبل المزامنة لتجنب الكتابة فوق تعديلات أحدث.",code:"PLANT_SELECTION_SOURCE_CONFLICT",headSha:currentHeadSha},{status:409});
  if(!body||body.version!==1||!body.regions||typeof body.regions!=="object"||Array.isArray(body.regions))return NextResponse.json({error:"بنية مسودة اختيار النباتات غير صالحة."},{status:400});
  let background="";
  if(typeof body.background==="string"&&body.background){
   if(/^\/assets\/ui\/choose-plants\/template\.(png|jpg|webp)$/.test(body.background)){background=body.background;}
   else {
   const match=body.background.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
   if(!match)return NextResponse.json({error:"صورة القالب يجب أن تكون PNG أو JPEG أو WebP صالحة."},{status:400});
   const bytes=Buffer.from(match[2],"base64");
   if(!bytes.length||bytes.length>900*1024)return NextResponse.json({error:"حجم صورة القالب يتجاوز الحد المسموح."},{status:413});
   const extension=match[1]==="jpeg"?"jpg":match[1];
   const imagePath="web/public/assets/ui/choose-plants/template."+extension;
   const existing=await github("/contents/"+imagePath.split("/").map(encodeURIComponent).join("/")+"?ref="+encodeURIComponent(branch())).catch(error=>{if(String(error.message).includes("Not Found"))return null;throw error;});
   const imageBody={message:"Update Choose Your Plants template image",content:match[2],branch:branch()};
   if(existing?.sha)imageBody.sha=existing.sha;
   await github("/contents/"+imagePath.split("/").map(encodeURIComponent).join("/"),{method:"PUT",body:JSON.stringify(imageBody)});
   background="/assets/ui/choose-plants/template."+extension;
   }
  }
  const regions={};
  for(const id of ["title","selected","plants","monsters","actions"]){
   const value=body.regions[id];if(!value)continue;
   const x=Number(value.x)||0,y=Number(value.y)||0,scaleX=Number(value.scaleX)||1,scaleY=Number(value.scaleY)||1;
   if(![x,y,scaleX,scaleY].every(Number.isFinite)||Math.abs(x)>100||Math.abs(y)>100||scaleX<0.35||scaleX>3||scaleY<0.35||scaleY>3)return NextResponse.json({error:"قيم تخطيط غير صالحة للمنطقة "+id},{status:400});
   regions[id]={x,y,scaleX,scaleY};
  }
  const layout={version:1,regions,background,designWidth:Number(body.designWidth)||1600,designHeight:Number(body.designHeight)||900};
  await writeFile("web/public/assets/ui/choose-plants/layout.json",JSON.stringify(layout,null,2)+"\n","Save Choose Your Plants layout");
  const updatedRef=await github("/git/ref/heads/"+encodeURIComponent(branch()));
  return NextResponse.json({success:true,branch:branch(),headSha:updatedRef?.object?.sha||null,layout},{headers:{"Cache-Control":"no-store"}});
 }catch(error){
  console.error("[plant-selection-sync] Failed to synchronize the local draft.",error);
  return NextResponse.json({error:"تعذرت مزامنة مسودة «اختر نباتاتك!» إلى فرع Studio: "+(error?.message||"خطأ غير معروف")},{status:502});
 }
}
