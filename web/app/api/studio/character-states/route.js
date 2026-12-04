import {NextResponse} from "next/server";
import {access,mkdir,unlink} from "node:fs/promises";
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
async function update(id,fn,expectedRevision){
 return withLocalStudioStateLock(async()=>{
  const snap=await readLocalRegistrySnapshot(REG),reg=snap.registry,index=reg.assets.findIndex(a=>a.id===id);
  if(index<0)return NextResponse.json({error:"الشخصية غير موجودة."},{status:404});
  const current=reg.assets[index];
  if(expectedRevision!=null&&Number(expectedRevision)!==Number(current.revision||1))return NextResponse.json({error:"This character changed after it was loaded. Reload the latest revision before saving.",code:"STUDIO_REVISION_CONFLICT",asset:current},{status:409});
  if(!["plant","monster"].includes(current.type))return NextResponse.json({error:"هذا الأصل لا يدعم حالات الحركة."},{status:400});
  const change=await fn(current);
  if(change instanceof Response)return change;
  const updated=createStudioAssetRevision(current,{...current,animationStates:change.states,updatedAt:new Date().toISOString(),status:"draft",releaseRequest:null,publishedAt:null,testingAt:null});
  const written=[];
  try{
   for(const item of change.writeFiles||[]){
    const target=path.join(process.cwd(),"public",item.path.slice(1));
    await mkdir(path.dirname(target),{recursive:true});
    let existed=true;try{await access(target)}catch{existed=false;}
    await atomicWriteFile(target,item.bytes);
    if(!existed)written.push(target);
   }
   reg.assets[index]=updated;
   await writeLocalRegistryAtomically(REG,reg,snap.sha);
  }catch(error){
   await Promise.all(written.map(target=>unlink(target).catch(()=>{})));
   throw error;
  }
  // Replaced and removed sheets remain on disk because the previous revision references them.
  return NextResponse.json({success:true,asset:updated,storage:"local",uploadedStates:(change.writeFiles||[]).length});
 });
}

export async function POST(req){
 if(!auth(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(!canWriteStudioStorage())return NextResponse.json({error:"رفع الحالات متاح من بيئة التطوير المحلية فقط."},{status:403});
 let f;try{f=await req.formData()}catch{return NextResponse.json({error:"طلب رفع غير صالح."},{status:400})}
 const id=String(f.get("id")||""),batchRaw=f.get("batchStates"),assetType=String(f.get("type")||"");
 if(batchRaw!==null){
  let batch;try{batch=JSON.parse(String(batchRaw))}catch{return NextResponse.json({error:"قائمة الحركات المرفوعة غير صالحة."},{status:400})}
  if(!STUDIO_ID_PATTERN.test(id)||!["plant","monster"].includes(assetType)||!Array.isArray(batch)||batch.length<1||batch.length>12)return NextResponse.json({error:"اختر من 1 إلى 12 حركة لرفعها دفعة واحدة."},{status:400});
  const seen=new Set(),uploads=[];let totalBytes=0;
  for(const item of batch){
   const sid=String(item?.id||""),name=String(item?.name||"").trim(),fps=Number(item?.fps||10),rows=Number(item?.rows),columns=Number(item?.columns),frameCount=Number(item?.frameCount),loop=item?.loop!==false,file=f.get("file:"+sid);
   if(!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(sid)||!name||name.length>64||seen.has(sid))return NextResponse.json({error:"اسم أو معرّف إحدى الحركات غير صالح أو مكرر."},{status:400});
   seen.add(sid);
   if(!file||typeof file.arrayBuffer!=="function"||file.size<1||file.size>STUDIO_MAX_UPLOAD_BYTES||!["image/png","image/webp"].includes(file.type))return NextResponse.json({error:"ملف الحركة "+name+" يجب أن يكون PNG أو WebP حتى 8 MB."},{status:415});
   totalBytes+=file.size;if(totalBytes>32*1024*1024)return NextResponse.json({error:"إجمالي حجم دفعة الحركات يتجاوز 32 MB."},{status:413});
   if(!Number.isInteger(fps)||fps<1||fps>30||!Number.isInteger(rows)||!Number.isInteger(columns)||!Number.isInteger(frameCount)||rows<1||columns<1||frameCount<1||frameCount>24||rows*columns!==frameCount)return NextResponse.json({error:"تقسيم Sprite Sheet أو سرعة الحركة غير صحيحة للحالة "+name+"."},{status:400});
   const bytes=Buffer.from(await file.arrayBuffer()),check=validateStudioAssetBytes(file.type,bytes);
   if(!check.valid)return NextResponse.json({error:name+": "+check.reason},{status:415});
   const extension=file.type==="image/png"?".png":".webp";
   const relative=createImmutableAssetPath("character-states/"+(assetType==="monster"?"monsters":"plants"),id+"-"+sid,extension,bytes);
   uploads.push({id:sid,name,rows,columns,frameCount,fps,loop,path:"/assets/"+relative,filename:path.basename(relative),bytes});
  }
  return update(id,async current=>{
   if(current.type!==assetType)return NextResponse.json({error:"فئة الشخصية لا تطابق بيانات رفع الحركات."},{status:409});
   const states=Array.isArray(current.animationStates)?[...current.animationStates]:[],removePaths=[];
   for(const upload of uploads){
    const index=states.findIndex(state=>state.id===upload.id),old=index>=0?states[index]:null;
    if(old?.path&&old.path!==upload.path)removePaths.push(old.path);
    const {bytes,...record}=upload,next={...record,spriteSheet:true,updatedAt:new Date().toISOString()};
    if(index>=0)states[index]=next;else states.push(next);
   }
   return {states,removePaths,writeFiles:uploads.map(upload=>({path:upload.path,bytes:upload.bytes}))};
  },f.get("expectedRevision"));
 }
 const sid=String(f.get("stateId")||""),name=String(f.get("stateName")||"").trim(),file=f.get("file");if(!valid(id,sid)||!name||name.length>64)return NextResponse.json({error:"تحقق من اسم الحالة ومعرّفاتها."},{status:400});if(!file||typeof file.arrayBuffer!=="function"||file.size<1||file.size>STUDIO_MAX_UPLOAD_BYTES||!["image/png","image/webp"].includes(file.type))return NextResponse.json({error:"ارفع PNG أو WebP حتى 8 MB."},{status:415});const bytes=Buffer.from(await file.arrayBuffer()),check=validateStudioAssetBytes(file.type,bytes);if(!check.valid)return NextResponse.json({error:check.reason},{status:415});const rows=Number(f.get("rows")||1),columns=Number(f.get("columns")||1),frameCount=Number(f.get("frameCount")||1),fps=Number(f.get("fps")||10),loop=String(f.get("loop")??"true")==="true";if(!Number.isInteger(fps)||fps<1||fps>30)return NextResponse.json({error:"سرعة الحركة يجب أن تكون بين 1 و30 FPS."},{status:400});if(!Number.isInteger(rows)||!Number.isInteger(columns)||!Number.isInteger(frameCount)||rows<1||columns<1||frameCount<1||frameCount>24||rows*columns!==frameCount)return NextResponse.json({error:"تقسيم Sprite Sheet غير صحيح؛ يجب أن يطابق عدد الإطارات حاصل الصفوف × الأعمدة."},{status:400});const ext=file.type==="image/png"?".png":".webp";return update(id,async current=>{const rel=createImmutableAssetPath("character-states/"+(current.type==="monster"?"monsters":"plants"),id+"-"+sid,ext,bytes),assetPath="/assets/"+rel,states=Array.isArray(current.animationStates)?[...current.animationStates]:[],idx=states.findIndex(s=>s.id===sid),old=idx>=0?states[idx]:null;const next={id:sid,name,path:assetPath,filename:path.basename(rel),rows,columns,frameCount,fps,loop,spriteSheet:true,updatedAt:new Date().toISOString()};if(idx>=0)states[idx]=next;else states.push(next);return {states,removePath:old?.path&&old.path!==assetPath?old.path:null,writeFiles:[{path:assetPath,bytes}]};},f.get("expectedRevision"));}
export async function PATCH(req){
 if(!auth(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(!canWriteStudioStorage())return NextResponse.json({error:"حفظ إعدادات الحالات متاح من بيئة التطوير المحلية فقط."},{status:403});
 let body;try{body=await req.json()}catch{return NextResponse.json({error:"بيانات الحفظ غير صالحة."},{status:400})}
 const id=String(body.id||"");if(!STUDIO_ID_PATTERN.test(id)||!Array.isArray(body.states)||body.states.length>32)return NextResponse.json({error:"تحقق من الشخصية وقائمة الحركات."},{status:400});
 return update(id,async current=>{
  const existing=Array.isArray(current.animationStates)?current.animationStates:[];
  const next=[];const seen=new Set();
  for(const item of body.states){
   const stateId=String(item?.id||""),name=String(item?.name||"").trim(),fps=Number(item?.fps??10),previous=existing.find(state=>state.id===stateId),frameCount=Number(item?.frameCount??previous?.frameCount??9),rows=Number(item?.rows??previous?.rows??1),columns=Number(item?.columns??previous?.columns??frameCount);
   if(!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(stateId)||!name||name.length>64||!Number.isInteger(fps)||fps<1||fps>30||!Number.isInteger(frameCount)||frameCount<1||frameCount>24||!Number.isInteger(rows)||!Number.isInteger(columns)||rows<1||columns<1||rows*columns!==frameCount||seen.has(stateId))return NextResponse.json({error:"اسم أو معرّف أو سرعة أو شبكة إطارات إحدى الحركات غير صالحة."},{status:400});
   seen.add(stateId);
   next.push({...previous,id:stateId,name,fps,rows,columns,frameCount,loop:item.loop!==false,updatedAt:new Date().toISOString()});
  }
  for(const state of existing)if(!seen.has(state.id))next.push(state);
  return {states:next};
 },body.expectedRevision);
}
export async function DELETE(req){if(!auth(req))return NextResponse.json({error:"Unauthorized."},{status:401});if(!canWriteStudioStorage())return NextResponse.json({error:"حذف الحالات متاح من بيئة التطوير المحلية فقط."},{status:403});let b;try{b=await req.json()}catch{return NextResponse.json({error:"طلب حذف غير صالح."},{status:400})}const id=String(b.id||""),sid=String(b.stateId||"");if(!valid(id,sid))return NextResponse.json({error:"معرّف غير صالح."},{status:400});return update(id,async current=>{const states=Array.isArray(current.animationStates)?current.animationStates:[],target=states.find(s=>s.id===sid);if(!target)return NextResponse.json({error:"الحالة غير موجودة."},{status:404});return {states:states.filter(s=>s.id!==sid),removePath:target.path||null};},b.expectedRevision);}