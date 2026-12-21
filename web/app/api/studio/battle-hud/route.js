import {NextResponse} from "next/server";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const FILE="web/game/data/battleHudLayouts.json";
const authorized=req=>verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",req.cookies.get(COOKIE)?.value||"");
const stageOf=value=>Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=100?Number(value):0;
const branch=()=>process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
const repo=()=>process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters";
const headers=()=>({Authorization:"Bearer "+(process.env.STUDIO_GITHUB_TOKEN||""),Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"});
async function readAll(){
 if(!process.env.STUDIO_GITHUB_TOKEN)throw new Error("STUDIO_GITHUB_TOKEN is required to persist battle HUD layouts.");
 const response=await fetch("https://api.github.com/repos/"+repo()+"/contents/"+FILE+"?ref="+encodeURIComponent(branch()),{headers:headers(),cache:"no-store"});
 if(response.status===404)return {layouts:{},sha:null};
 if(!response.ok)throw new Error("GitHub layout read failed ("+response.status+").");
 const data=await response.json();
 return {layouts:JSON.parse(Buffer.from(data.content||"","base64").toString("utf8")),sha:data.sha};
}
export async function GET(req){
 const stage=stageOf(new URL(req.url).searchParams.get("stage")||1);
 if(!stage)return NextResponse.json({error:"رقم المرحلة غير صالح."},{status:400});
 try{const state=await readAll();return NextResponse.json({layout:state.layouts[String(stage)]||{version:1,stage,canvas:{width:1120,height:700},elements:[]},sha:state.sha},{headers:{"Cache-Control":"no-store"}});}
 catch(error){return NextResponse.json({error:error.message||"تعذر قراءة تصميم شاشة المعركة."},{status:503});}
}
export async function PUT(req){
 if(!authorized(req))return NextResponse.json({error:"يلزم تسجيل الدخول إلى Studio."},{status:401});
 try{
  const body=await req.json(),stage=stageOf(body.stage),layout=body.layout;
  if(!stage||!layout||!Array.isArray(layout.elements)||layout.elements.length>100)return NextResponse.json({error:"بيانات التصميم غير صالحة."},{status:400});
  if(layout.background!==undefined&&layout.background!==""&&(typeof layout.background!=="string"||!layout.background.startsWith("data:image/")||layout.background.length>12_000_000))return NextResponse.json({error:"صورة خلفية المرحلة غير صالحة أو حجمها كبير."},{status:413});
  for(const item of layout.elements){
   if(!item||typeof item.id!=="string"||item.id.length>120||![item.x,item.y,item.width,item.height,item.rotation,item.z,item.opacity].every(Number.isFinite)||item.width<1||item.height<1||item.width>4000||item.height>4000||item.x<0||item.x>1120||item.y<0||item.y>700||item.opacity<0||item.opacity>1||typeof item.visible!=="boolean")return NextResponse.json({error:"يوجد عنصر بقيم موضع أو حجم غير صالحة."},{status:400});
   if(typeof item.asset==="string"&&item.asset.length>5_000_000)return NextResponse.json({error:"حجم الصورة المضمنة كبير جداً."},{status:413});
   if(item.id.startsWith("custom-button-")&&!["pause","settings","speed","audio","journal","inventory","plants","phases","monsters"].includes(item.action))return NextResponse.json({error:"وظيفة الزر غير مدعومة."},{status:400});
  }
  const current=await readAll();
  if((body.sha||null)!==current.sha)return NextResponse.json({error:"تغير التصميم على فرع Studio. أعد تحميله قبل الحفظ."},{status:409});
  const layouts={...current.layouts,[String(stage)]:{...layout,stage,version:1}};
  const response=await fetch("https://api.github.com/repos/"+repo()+"/contents/"+FILE,{method:"PUT",headers:headers(),cache:"no-store",body:JSON.stringify({message:"studio: update battle HUD layout for stage "+stage,content:Buffer.from(JSON.stringify(layouts,null,2)+"\\n","utf8").toString("base64"),...(current.sha?{sha:current.sha}:{}),branch:branch()})});
  if(response.status===409||response.status===422)return NextResponse.json({error:"تعارض في حفظ تصميم شاشة المعركة. أعد تحميل التصميم."},{status:409});
  if(!response.ok)return NextResponse.json({error:"فشل حفظ التصميم على فرع Studio ("+response.status+")."},{status:502});
  const result=await response.json();
  return NextResponse.json({ok:true,stage,sha:result.content?.sha||null,commitSha:result.commit?.sha||null});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ تصميم شاشة المعركة."},{status:503});}
}
