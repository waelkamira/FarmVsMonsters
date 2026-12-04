"use client";
import {useEffect,useMemo,useRef,useState} from "react";

const BASE={monster:[["walk","المشي"],["run","الركض"],["jump","القفز"],["idle","الخمول"],["attack","الهجوم"],["hit","الإصابة"],["death","الموت"]],plant:[["idle","الخمول"],["attack","الهجوم"],["hit","الإصابة"],["death","الموت"]]};
const slug=s=>String(s||"state").trim().toLowerCase().replace(/[^a-z0-9-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,48)||"custom-state";
const defaultLoop=id=>["walk","run","idle"].includes(id);
function inferExactSpriteGrid(width,height,frameCount){
 let best={rows:1,columns:frameCount,score:Infinity};
 for(let rows=1;rows<=frameCount;rows++){
  if(frameCount%rows!==0)continue;
  const columns=frameCount/rows,aspect=(width/columns)/(height/rows),score=Math.abs(Math.log(aspect));
  if(score<best.score)best={rows,columns,score};
 }
 return {rows:best.rows,columns:best.columns};
}

function AnimationPreview({state,playing}){
 const canvasRef=useRef(null);
 useEffect(()=>{
  const canvas=canvasRef.current,src=state?.previewUrl||state?.path;
  if(!canvas||!src)return;
  let active=true,frame=0,timer=null;
  const image=new Image();
  image.onload=()=>{
   if(!active)return;
   const rows=Math.max(1,Math.floor(Number(state.rows)||1)),columns=Math.max(1,Math.floor(Number(state.columns)||1));
   const count=Math.max(1,Math.min(rows*columns,Math.floor(Number(state.frameCount)||rows*columns)));
   // Keep source cell geometry fractional: flooring here used to shave pixels off
   // every frame and could leak a neighbouring frame into the preview.
   const frameWidth=image.naturalWidth/columns,frameHeight=image.naturalHeight/rows;
   if(!Number.isFinite(frameWidth)||!Number.isFinite(frameHeight)||frameWidth<=0||frameHeight<=0||count>rows*columns)return;
   const canvasWidth=Math.max(1,Math.ceil(frameWidth)),canvasHeight=Math.max(1,Math.ceil(frameHeight));
   canvas.width=canvasWidth;canvas.height=canvasHeight;
   canvas.dataset.sheetWidth=String(image.naturalWidth);canvas.dataset.sheetHeight=String(image.naturalHeight);
   canvas.dataset.frameWidth=String(frameWidth);canvas.dataset.frameHeight=String(frameHeight);
   const ctx=canvas.getContext("2d");
   ctx.imageSmoothingEnabled=false;
   const draw=()=>{if(!active)return;const x=(frame%columns)*frameWidth,y=Math.floor(frame/columns)*frameHeight;ctx.clearRect(0,0,canvasWidth,canvasHeight);ctx.drawImage(image,x,y,frameWidth,frameHeight,0,0,canvasWidth,canvasHeight);};
   draw();
   if(playing&&count>1)timer=window.setInterval(()=>{frame=state.loop===false?Math.min(count-1,frame+1):(frame+1)%count;draw();},Math.max(33,1000/Math.max(1,Math.min(30,Number(state.fps)||10))));
  };
  image.onerror=()=>{if(active){const ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height);}};
  image.src=src;
  return()=>{active=false;if(timer)window.clearInterval(timer);image.onload=null;image.onerror=null;};
 },[state?.previewUrl,state?.path,state?.rows,state?.columns,state?.frameCount,state?.fps,state?.loop,playing]);
 return <canvas ref={canvasRef} className="studio-animation-live-canvas" role="img" aria-label={"معاينة حركة "+(state?.name||"الشخصية")}/>;
}

export default function CharacterAnimationStates({asset,onSaved,readOnly=false}){
 const [name,setName]=useState(""),[extra,setExtra]=useState([]),[busy,setBusy]=useState(""),[message,setMessage]=useState(""),[needsReload,setNeedsReload]=useState(false),[search,setSearch]=useState(""),[previewId,setPreviewId]=useState(""),[playing,setPlaying]=useState(true),[drafts,setDrafts]=useState({}),[tab,setTab]=useState("basic");
 const defaults=BASE[asset.type]||BASE.plant,saved=Array.isArray(asset.animationStates)?asset.animationStates:[];
 const rows=useMemo(()=>{const map=new Map(saved.map(x=>[x.id,x]));return [...defaults.map(([id,label])=>({id,name:label,...(map.get(id)||{})})),...saved.filter(x=>!defaults.some(([id])=>id===x.id)),...extra.filter(x=>!saved.some(y=>y.id===x.id))].map(s=>({...s,...(drafts[s.id]||{})}))},[asset.type,asset.animationStates,extra,drafts]);
 const isBasicState=s=>defaults.some(([id])=>id===s.id);
 const tabRows=tab==="basic"?rows.filter(isBasicState):rows.filter(s=>!isBasicState(s));
 const visibleRows=tabRows.filter(s=>(s.name+" "+s.id).toLocaleLowerCase("ar").includes(search.trim().toLocaleLowerCase("ar")));
 const selectedPreview=rows.find(s=>s.id===previewId&&s.path)||rows.find(s=>s.path)||null;
 function updateDraft(id,patch){setDrafts(current=>({...current,[id]:{...(current[id]||{}),...patch}}))}
 async function updateFrameCount(state,value){
  const frameCount=Math.max(1,Math.min(24,Number(value)||1)),patch={frameCount},src=state.previewUrl||state.path;
  if(src){
   try{
    const image=new Image();
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("تعذر قراءة أبعاد صورة الحركة."));image.src=src;});
    Object.assign(patch,inferExactSpriteGrid(image.naturalWidth,image.naturalHeight,frameCount));
   }catch(error){setMessage(error.message);return;}
  }
  updateDraft(state.id,patch);
 }
 async function upload(state,file){
  if(readOnly||!file)return;setBusy(state.id);setMessage("");
  try{
   const settings={...state,...(drafts[state.id]||{})},frameCount=Math.max(1,Math.min(24,Number(settings.frameCount)||9)),bitmap=await createImageBitmap(file),grid=inferExactSpriteGrid(bitmap.width,bitmap.height,frameCount);bitmap.close();
   const f=new FormData();
   f.set("id",asset.id);f.set("expectedRevision",String(asset.revision||1));f.set("stateId",state.id);f.set("stateName",settings.name);f.set("rows",String(grid.rows));f.set("columns",String(grid.columns));f.set("frameCount",String(frameCount));f.set("fps",String(settings.fps||10));f.set("loop",String(settings.loop??defaultLoop(state.id)));f.set("file",file);
   const r=await fetch("/api/studio/character-states",{method:"POST",credentials:"same-origin",body:f}),d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||"تعذر حفظ الحالة."),{code:d.code});
   onSaved?.(d.asset);setNeedsReload(false);setPreviewId(state.id);setDrafts(current=>{const next={...current};delete next[state.id];return next;});setMessage("تم رفع وحفظ حركة "+settings.name+" مع الشخصية.");
  }catch(e){setNeedsReload(e.code==="STUDIO_REVISION_CONFLICT");setMessage(e.message)}finally{setBusy("")}
 }
 async function uploadBatch(fileList){
  if(readOnly)return;
  const files=Array.from(fileList||[]);
  if(!files.length)return;
  setBusy("batch");setMessage("");
  try{
   const uploads=[],used=new Set();
   for(const file of files){
    const base=file.name.replace(/\\.[^.]+$/,"").trim().toLocaleLowerCase("ar").replace(/(?:[-_ ]?(?:sprite)?sheet)$/i,"");
    const state=rows.find(item=>item.id.toLocaleLowerCase("ar")===base||String(item.name||"").trim().toLocaleLowerCase("ar")===base);
    if(!state)throw Error("اسم الملف «"+file.name+"» لا يطابق حالة معروفة. استخدم معرف الحركة مثل idle.png أو walk.png أو death.png.");
    if(used.has(state.id))throw Error("تم اختيار أكثر من ملف للحالة «"+state.name+"».");
    if(!["image/png","image/webp"].includes(file.type))throw Error("ملف «"+file.name+"» يجب أن يكون PNG أو WebP.");
    used.add(state.id);
    const bitmap=await createImageBitmap(file);
    const frameCount=Math.max(1,Math.min(24,Number(state.frameCount)||9)),grid=inferExactSpriteGrid(bitmap.width,bitmap.height,frameCount);
    bitmap.close();
    uploads.push({state,file,grid,frameCount});
   }
   const form=new FormData();
   form.set("id",asset.id);form.set("type",asset.type);form.set("expectedRevision",String(asset.revision||1));
   form.set("batchStates",JSON.stringify(uploads.map(({state,grid,frameCount})=>({id:state.id,name:String(state.name||state.id),rows:grid.rows,columns:grid.columns,frameCount,fps:Math.max(1,Math.min(30,Number(state.fps)||10)),loop:state.loop??defaultLoop(state.id)}))));
   for(const item of uploads)form.append("file:"+item.state.id,item.file);
   const response=await fetch("/api/studio/character-states",{method:"POST",credentials:"same-origin",body:form}),data=await response.json();
   if(!response.ok)throw Object.assign(Error(data.error||"تعذر رفع الحركات دفعة واحدة."),{code:data.code});
   onSaved?.(data.asset);setNeedsReload(false);setPreviewId(uploads[0]?.state.id||"");
   setMessage("تم رفع "+uploads.length+" حالة دفعة واحدة وحفظها ضمن إصدار واحد للشخصية.");
  }catch(error){setNeedsReload(error.code==="STUDIO_REVISION_CONFLICT");setMessage(error.message||"فشل رفع الحركات دفعة واحدة.");}
  finally{setBusy("");}
 }
 async function saveSettings(){
  if(readOnly)return;
  setBusy("settings");setMessage("");
  try{
   const payload=rows.map(s=>{const frameCount=Math.max(1,Math.min(24,Number(s.frameCount)||9)),grid={rows:Number(s.rows)||1,columns:Number(s.columns)||frameCount};return {id:s.id,name:String(s.name||s.id).trim(),fps:Math.max(1,Math.min(30,Number(s.fps)||10)),frameCount,rows:grid.rows,columns:grid.columns,loop:s.loop??defaultLoop(s.id)}});
   const r=await fetch("/api/studio/character-states",{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:asset.id,expectedRevision:asset.revision||1,states:payload})}),d=await r.json();
   if(!r.ok)throw Object.assign(Error(d.error||"تعذر حفظ إعدادات الحركات."),{code:d.code});
   onSaved?.(d.asset);setNeedsReload(false);setExtra([]);setDrafts({});setMessage("تم حفظ إعدادات الحركات وربطها بإصدار الشخصية "+(d.asset?.revision||"الجديد")+".");
  }catch(e){setNeedsReload(e.code==="STUDIO_REVISION_CONFLICT");setMessage(e.message)}finally{setBusy("")}
 }
 async function remove(state){
  if(readOnly)return;
  if(!window.confirm("حذف حالة "+state.name+" وملفها؟"))return;setBusy(state.id);
  try{const r=await fetch("/api/studio/character-states",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:asset.id,stateId:state.id,expectedRevision:asset.revision||1})}),d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||"تعذر الحذف."),{code:d.code});onSaved?.(d.asset);setNeedsReload(false);setExtra(v=>v.filter(x=>x.id!==state.id));setMessage("تم حذف الحالة وملفها.");}
  catch(e){setNeedsReload(e.code==="STUDIO_REVISION_CONFLICT");setMessage(e.message)}finally{setBusy("")}
 }
 function add(){const n=name.trim();if(!n){setMessage("اكتب اسم الحالة.");return}const baseId=slug(n);let id=baseId,suffix=1;while(rows.some(x=>x.id===id))id=baseId+"-"+suffix++;setExtra(v=>[...v,{id,name:n,custom:true,fps:10,loop:false}]);setName("");setMessage("أضيفت الحالة. اضغط حفظ الإعدادات لتسجيلها مع الشخصية، ثم ارفع Sprite Sheet لها.")}
 return <section className="studio-detail-panel studio-animation-states" data-testid="character-animation-states">
  <div className="studio-workbench-heading"><div><small>CHARACTER ANIMATION STATES</small><h2>حالات حركة الشخصية</h2></div><span>{defaults.length} حالات أساسية</span></div>
  <p className="studio-detail-muted">معاينة فعلية لإطارات كل حركة، مع إعداد السرعة والتكرار. الوحوش: 7 حالات، النباتات: 4 حالات. كل تعديل محفوظ في سجل إصدارات الشخصية نفسها.</p>
  <div className="studio-animation-tabs" role="tablist" aria-label="أقسام الحركات">
   <button type="button" role="tab" aria-selected={tab==="basic"} className={tab==="basic"?"selected":""} onClick={()=>setTab("basic")}>الحركات الأساسية</button>
   <button type="button" role="tab" aria-selected={tab==="custom"} className={tab==="custom"?"selected":""} onClick={()=>setTab("custom")}>الحالات المخصصة</button>
  </div>
  <section className="studio-animation-preview-stage" aria-label="معاينة الحركات الأساسية">
   <div className="studio-animation-preview-heading"><div><small>LIVE MOTION PREVIEW</small><b>شاشة معاينة الحركات الأساسية</b><span>عرض الإطار منفرداً بعد تقسيم الصورة وفق شبكة Sprite Sheet الفعلية</span></div>
    <label>الحركة<select value={selectedPreview?.id||""} onChange={e=>setPreviewId(e.target.value)}>{rows.filter(s=>s.path).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   </div>
   {selectedPreview?<><div className="studio-animation-preview-canvas"><AnimationPreview key={selectedPreview.id+"-"+selectedPreview.path} state={selectedPreview} playing={playing}/></div><div className="studio-animation-preview-controls"><div><b>{selectedPreview.name}</b><span>{selectedPreview.frameCount||1} إطار</span><span>{selectedPreview.rows||1} صف × {selectedPreview.columns||1} أعمدة</span><span>{selectedPreview.fps||10} FPS</span></div><button type="button" onClick={()=>setPlaying(v=>!v)}>{playing?"إيقاف المعاينة":"تشغيل المعاينة"}</button></div></>:<div className="studio-animation-preview-empty"><b>لا توجد حركة جاهزة للمعاينة</b><span>ارفع Sprite Sheet لحالة واحدة على الأقل، وستظهر هنا بالحجم المقصوص لكل إطار.</span></div>}
  </section>
  <div className="studio-animation-batch-upload">
   <label>رفع جميع الحركات دفعة واحدة
    <input type="file" accept="image/png,image/webp" multiple disabled={readOnly||!!busy} onChange={e=>{const files=e.target.files;e.target.value="";uploadBatch(files)}}/>
   </label>
   <small>اختر عدة ملفات معاً. يجب أن يطابق اسم كل ملف معرّف الحركة: idle.png، walk.png، run.png، attack.png، hit.png، death.png. للحالات المخصصة استخدم معرّفها المحفوظ.</small>
  </div>
  <div className="studio-animation-list-toolbar"><label>بحث عن حركة<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="المشي، الهجوم، الموت…"/></label><span>{visibleRows.length} / {rows.length} حالات</span></div>
  <div className="studio-animation-state-list" role="list" aria-label="قائمة حالات الحركة">
   {visibleRows.map((s,i)=><article className="studio-animation-state-row" key={s.id}>
    <b className="studio-animation-state-number">{String(i+1).padStart(2,"0")}</b>
    <div className="studio-animation-state-preview">{s.previewUrl||s.path?<img src={s.previewUrl||s.path} alt={"معاينة "+s.name}/>:<span>لم ترفع صورة</span>}</div>
    <div className="studio-animation-state-info"><b>{s.name}</b><small>{s.path?(s.frameCount||1)+" إطار": "لم ترفع صورة بعد"}</small>{s.path&&<small className="studio-animation-state-path">{s.filename||s.path.split("/").pop()}</small>}</div>
    <div className="studio-animation-state-actions">
     <label className="studio-animation-upload">إضافة / استبدال Sprite Sheet<input type="file" accept="image/png,image/webp" disabled={readOnly||!!busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";upload(s,f)}}/></label>
     <label className="studio-animation-setting">سرعة الحركة (FPS)<input type="number" min="1" max="30" value={s.fps??10} disabled={readOnly||!!busy} onChange={e=>updateDraft(s.id,{fps:Math.max(1,Math.min(30,Number(e.target.value)||1))})}/></label>
     <label className="studio-animation-setting">عدد الإطارات<input type="number" min="1" max="24" value={s.frameCount??9} disabled={readOnly||!!busy} onChange={e=>updateFrameCount(s,Math.max(1,Math.min(24,Number(e.target.value)||1)))}/></label>
     <label className="studio-animation-loop"><input type="checkbox" checked={s.loop??defaultLoop(s.id)} disabled={readOnly||!!busy} onChange={e=>updateDraft(s.id,{loop:e.target.checked})}/> تكرار مستمر</label>
     {(s.path||s.custom)&&<button type="button" className="studio-animation-delete" disabled={readOnly||!!busy} onClick={()=>s.path?remove(s):setExtra(v=>v.filter(x=>x.id!==s.id))}>حذف الحالة</button>}
    </div>
    {busy===s.id&&<small>جارٍ رفع الحركة…</small>}
   </article>)}
   {!visibleRows.length&&<p className="studio-animation-empty">لا توجد حركة تطابق البحث.</p>}
  </div>
  {tab==="custom"&&<div className="studio-animation-add"><label>اسم حالة جديدة<input value={name} onChange={e=>setName(e.target.value)} placeholder="مثلاً: الدفاع أو الاحتفال" disabled={readOnly}/></label><button type="button" onClick={add} disabled={readOnly||!!busy}>إضافة حالة جديدة</button></div>}
  <div className="studio-animation-save-row"><span>زر الحفظ يسجل أسماء الحالات وسرعتها وإعدادات التكرار مع نفس الشخصية؛ رفع الصورة يحفظ ملف الحركة ويربطه بها.</span><button type="button" className="studio-animation-save" onClick={saveSettings} disabled={readOnly||!!busy}>{busy==="settings"?"جارٍ الحفظ…":"حفظ إعدادات الحركات"}</button></div>
  {message&&<p className="studio-message" role="status">{message}</p>}
  {needsReload&&<button type="button" onClick={()=>{if(window.confirm("إعادة تحميل أحدث إصدار؟ ستُفقد التعديلات المحلية غير المحفوظة."))window.location.reload();}}>إعادة تحميل أحدث إصدار</button>}
 </section>
}
