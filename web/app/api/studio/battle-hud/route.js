import {NextResponse} from "next/server";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const root=()=>path.join(process.cwd(),"public/assets/studio-battle-hud");
const authorized=req=>verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",req.cookies.get(COOKIE)?.value||"");
const stageOf=value=>Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=100?Number(value):0;
const fallback=stage=>({version:1,stage,canvas:{width:1120,height:700},elements:[]});
export async function GET(req){
 const stage=stageOf(new URL(req.url).searchParams.get("stage")||1);
 if(!stage)return NextResponse.json({error:"رقم المرحلة غير صالح."},{status:400});
 try{const layout=JSON.parse(await readFile(path.join(root(),"stage-"+stage+".json"),"utf8"));return NextResponse.json({layout},{headers:{"Cache-Control":"no-store"}});}
 catch(error){if(error.code==="ENOENT")return NextResponse.json({layout:fallback(stage)},{headers:{"Cache-Control":"no-store"}});return NextResponse.json({error:"تعذر قراءة تصميم شاشة المعركة."},{status:500});}
}
export async function PUT(req){
 if(!authorized(req))return NextResponse.json({error:"يلزم تسجيل الدخول إلى Studio."},{status:401});
 try{
  const body=await req.json(),stage=stageOf(body.stage),layout=body.layout;
  if(!stage||!layout||!Array.isArray(layout.elements)||layout.elements.length>100)return NextResponse.json({error:"بيانات التصميم غير صالحة."},{status:400});
  for(const item of layout.elements){
   if(!item||typeof item.id!=="string"||item.id.length>120||![item.x,item.y,item.width,item.height,item.rotation,item.z,item.opacity].every(Number.isFinite)||item.width<1||item.height<1||item.width>4000||item.height>4000||item.x<0||item.x>1120||item.y<0||item.y>700||item.opacity<0||item.opacity>1||typeof item.visible!=="boolean")return NextResponse.json({error:"يوجد عنصر بقيم موضع أو حجم غير صالحة."},{status:400});
   if(typeof item.asset==="string"&&item.asset.length>5_000_000)return NextResponse.json({error:"حجم الصورة المضمنة كبير جداً."},{status:413});
  }
  await mkdir(root(),{recursive:true});await writeFile(path.join(root(),"stage-"+stage+".json"),JSON.stringify({...layout,stage,version:1}),"utf8");
  return NextResponse.json({ok:true,stage});
 }catch{return NextResponse.json({error:"تعذر حفظ تصميم شاشة المعركة."},{status:400});}
}
