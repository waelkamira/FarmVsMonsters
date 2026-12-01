import {NextResponse} from "next/server";
import {mkdir,unlink} from "node:fs/promises";
import path from "node:path";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
import {STUDIO_ID_PATTERN,STUDIO_MAX_UPLOAD_BYTES,validateStudioAssetBytes} from "../../../../game/studio/assetTypes.mjs";
import {createImmutableAssetPath} from "../../../../game/studio/immutableAssetPath.mjs";
import {readLocalRegistrySnapshot,writeLocalRegistryAtomically,withLocalStudioStateLock} from "../../../../game/studio/localRegistryStore.mjs";
import {createStudioAssetRevision} from "../../../../game/studio/assetVersions.mjs";
import {atomicWriteFile} from "../../../../game/studio/atomicFile.mjs";
import {canWriteStudioStorage} from "../../../../game/studio/storageDriver.mjs";
export const runtime="nodejs";export const dynamic="force-dynamic";
const REG=path.join(process.cwd(),"game/data/studioAssetRegistry.json"),COOKIE="fvm_studio_session";
const auth=req=>verifyStudioSession(process.env.STUDIO_SESSION_SECRET||"",req.cookies.get(COOKIE)?.value||"");
const valid=(id,sid)=>STUDIO_ID_PATTERN.test(id)&&/^[a-z0-9][a-z0-9_-]{0,47}$/.test(sid);
async function update(id,fn){return withLocalStudioStateLock(async()=>{const snap=await readLocalRegistrySnapshot(REG),reg=snap.registry,index=reg.assets.findIndex(a=>a.id===id);if(index<0)return NextResponse.json({error:"الشخصية غير موجودة."},{status:404});const current=reg.assets[index];if(!["plant","monster"].includes(current.type))return NextResponse.json({error:"هذا الأصل لا يدعم حالات الحركة."},{status:400});const change=await fn(current);if(change instanceof Response)return change;const updated=createStudioAssetRevision(current,{...current,animationStates:change.states,updatedAt:new Date().toISOString(),status:"draft",releaseRequest:null,publishedAt:null,testingAt:null});reg.assets[index]=updated;await writeLocalRegistryAtomically(REG,reg,snap.sha);if(change.removePath){try{await unlink(path.join(process.cwd(),"public",change.removePath.replace(/^\//,"")))}catch(e){if(e.code!=="ENOENT")throw e}}return NextResponse.json({success:true,asset:updated,storage:"local"});});}
export async function POST(req){if(!auth(req))return NextResponse.json({error:"Unauthorized."},{status:401});if(!canWriteStudioStorage())return NextResponse.json({error:"رفع الحالات متاح من بيئة التطوير المحلية فقط."},{status:403});let f;try{f=await req.formData()}catch{return NextResponse.json({error:"طلب رفع غير صالح."},{status:400})}const id=String(f.get("id")||""),sid=String(f.get("stateId")||""),name=String(f.get("stateName")||"").trim(),file=f.get("file");if(!valid(id,sid)||!name||name.length>64)return NextResponse.json({error:"تحقق من اسم الحالة ومعرّفاتها."},{status:400});if(!file||typeof file.arrayBuffer!=="function"||file.size<1||file.size>STUDIO_MAX_UPLOAD_BYTES||!["image/png","image/webp"].includes(file.type))return NextResponse.json({error:"ارفع PNG أو WebP حتى 8 MB."},{status:415});const bytes=Buffer.from(await file.arrayBuffer()),check=validateStudioAssetBytes(file.type,bytes);if(!check.valid)return NextResponse.json({error:check.reason},{status:415});const rows=Number(f.get("rows")||1),columns=Number(f.get("columns")||1),frameCount=Number(f.get("frameCount")||1),fps=Number(f.get("fps")||10),loop=String(f.get("loop")??"true")==="true";if(!Number.isInteger(fps)||fps<1||fps>30)return NextResponse.json({error:"سرعة الحركة يجب أن تكون بين 1 و30 FPS."},{status:400});if(!Number.isInteger(rows)||!Number.isInteger(columns)||!Number.isInteger(frameCount)||rows<1||columns<1||frameCount<1||frameCount>24||rows*columns!==frameCount)return NextResponse.json({error:"تقسيم Sprite Sheet غير صحيح؛ يجب أن يطابق عدد الإطارات حاصل الصفوف × الأعمدة."},{status:400});const ext=file.type==="image/png"?".png":".webp";return update(id,async current=>{const rel=createImmutableAssetPath("character-states/"+(current.type==="monster"?"monsters":"plants"),id+"-"+sid,ext,bytes),assetPath="/assets/"+rel,target=path.join(process.cwd(),"public/assets",rel),states=Array.isArray(current.animationStates)?[...current.animationStates]:[],idx=states.findIndex(s=>s.id===sid),old=idx>=0?states[idx]:null;await mkdir(path.dirname(target),{recursive:true});await atomicWriteFile(target,bytes);const next={id:sid,name,path:assetPath,filename:path.basename(rel),rows,columns,frameCount,fps,loop,spriteSheet:true,updatedAt:new Date().toISOString()};if(idx>=0)states[idx]=next;else states.push(next);return {states,removePath:old?.path&&old.path!==assetPath?old.path:null};});}
export async function PATCH(req){
 if(!auth(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(!canWriteStudioStorage())return NextResponse.json({error:"حفظ إعدادات الحالات متاح من بيئة التطوير المحلية فقط."},{status:403});
 let body;try{body=await req.json()}catch{return NextResponse.json({error:"بيانات الحفظ غير صالحة."},{status:400})}
 const id=String(body.id||"");if(!STUDIO_ID_PATTERN.test(id)||!Array.isArray(body.states)||body.states.length>32)return NextResponse.json({error:"تحقق من الشخصية وقائمة الحركات."},{status:400});
 return update(id,async current=>{
  const existing=Array.isArray(current.animationStates)?current.animationStates:[];
  const next=[];const seen=new Set();
  for(const item of body.states){
   const stateId=String(item?.id||""),name=String(item?.name||"").trim(),fps=Number(item?.fps??10);
   if(!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(stateId)||!name||name.length>64||!Number.isInteger(fps)||fps<1||fps>30||seen.has(stateId))return NextResponse.json({error:"اسم أو معرّف أو سرعة إحدى الحركات غير صالح."},{status:400});
   seen.add(stateId);const previous=existing.find(state=>state.id===stateId);
   next.push({...previous,id:stateId,name,fps,loop:item.loop!==false,updatedAt:new Date().toISOString()});
  }
  for(const state of existing)if(!seen.has(state.id))next.push(state);
  return {states:next};
 });
}
export async function DELETE(req){if(!auth(req))return NextResponse.json({error:"Unauthorized."},{status:401});if(!canWriteStudioStorage())return NextResponse.json({error:"حذف الحالات متاح من بيئة التطوير المحلية فقط."},{status:403});let b;try{b=await req.json()}catch{return NextResponse.json({error:"طلب حذف غير صالح."},{status:400})}const id=String(b.id||""),sid=String(b.stateId||"");if(!valid(id,sid))return NextResponse.json({error:"معرّف غير صالح."},{status:400});return update(id,async current=>{const states=Array.isArray(current.animationStates)?current.animationStates:[],target=states.find(s=>s.id===sid);if(!target)return NextResponse.json({error:"الحالة غير موجودة."},{status:404});return {states:states.filter(s=>s.id!==sid),removePath:target.path||null};});}