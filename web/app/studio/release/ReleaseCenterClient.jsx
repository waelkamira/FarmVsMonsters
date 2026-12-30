"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import "./release.css";
import { loadBattleHudDraft, clearBattleHudDraft } from "../../../game/studio/battleHudDraftStore.mjs";
import { loadPlantSelectionDraft, savePlantSelectionDraft, clearPlantSelectionDraft } from "../../../game/studio/plantSelectionDraftStore.mjs";

const statusText={queued:"في الانتظار",in_progress:"جارٍ التنفيذ",completed:"اكتمل",success:"نجح",failure:"فشل",cancelled:"أُلغي",timed_out:"انتهت المهلة"};
const categoryOrder=["محتوى Studio","المراحل","الواجهة","ملفات وأصول","الكود والإعدادات"];
function date(value){return value?new Date(value).toLocaleString("ar",{dateStyle:"medium",timeStyle:"short"}):"—";}
export default function ReleaseCenterClient(){
 const [data,setData]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[dispatchPending,setDispatchPending]=useState(false);
 const autoPublishStarted=useRef(false);
 const releaseInProgress=dispatchPending||["queued","in_progress","requested","waiting","pending"].includes(data?.runs?.[0]?.status);
 const load=useCallback(async()=>{setError("");try{const response=await fetch("/api/studio/release-center",{cache:"no-store",credentials:"same-origin"});const result=await response.json();if(!response.ok)throw Error(result.error||"تعذر تحميل المركز");setData(result);}catch(e){setError(e.message);}finally{setLoading(false);}},[]);
 useEffect(()=>{let active=true;(async()=>{try{const response=await fetch("/api/studio/release-center",{cache:"no-store",credentials:"same-origin"});const result=await response.json();if(!response.ok)throw Error(result.error||"تعذر تحميل المركز");if(active)setData(result);}catch(e){if(active)setError(e.message);}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[]);

 const start=useCallback(async(operation,targetSha="",options={})=>{
  if(busy)return;
  if(operation==="publish"&&releaseInProgress){setError("هناك إصدار قيد التنفيذ. انتظر اكتماله ثم حدّث الصفحة لمتابعة النشر.");return;}
  const message=operation==="publish"?"سيزامن النظام مسودات شاشة المعركة واختيار النباتات وصورهما إلى مساحة Studio، ثم ملفات Studio المحلية وإعدادات المراحل والشبكة، وبعدها يراجع نسخة المصدر ويشغّل الاختبارات والبناء. لن تصل التغييرات للاعبين إذا فشلت أي بوابة. هل تريد المتابعة؟":"سيتم استعادة الإصدار المختار بعد التحقق والبناء. هل تريد المتابعة؟";
  if(!options.skipConfirm&&!window.confirm(message))return;
  setBusy(true);setError("");setNotice(options.stageId?"جارٍ تجهيز نشر المرحلة "+options.stageId+" عبر مركز الإصدار…":"");
  try{
   if(operation==="publish"){
    if(!data?.localDraftSyncAvailable)throw Error("النشر من المسودات المحلية يتطلب فتح Studio من بيئة التطوير المحلية.");
    // Sync the HUD draft before source-sync: the HUD writer validates its
    // captured studio/assets headSha, while source-sync advances that branch.
    const draft=await loadBattleHudDraft();
    let studioHeadSha=null;
    const savedStageKeys=Array.isArray(draft?.changedStages)?[...new Set(draft.changedStages.map(String))]:[];
    const changedStages=savedStageKeys.length?savedStageKeys:Object.keys(draft?.layouts||{});
    if(changedStages.length){
     const layouts=Object.fromEntries(changedStages.filter(key=>draft?.layouts?.[key]).map(key=>[key,draft.layouts[key]]));
     if(Object.keys(layouts).length!==changedStages.length)throw Error("مسودة شاشة المعركة المحلية غير مكتملة. لم يبدأ النشر وبقيت المسودة محفوظة.");
     const hudSync=await fetch("/api/studio/battle-hud",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({operation:"sync-local-draft",layouts,baseLayouts:draft.baseLayouts,headSha:draft.headSha})});
     const hudResult=await hudSync.json().catch(()=>({}));
     if(!hudSync.ok)throw Error(hudResult.error||"تعذرت مزامنة مسودة شاشة المعركة. بقيت المسودة المحلية محفوظة.");
     studioHeadSha=hudResult.headSha||null;
     await clearBattleHudDraft();
    }
    const plantSelectionDraft=await loadPlantSelectionDraft();
    if(plantSelectionDraft){
     const selectionSync=await fetch("/api/studio/plant-selection",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({...plantSelectionDraft,headSha:studioHeadSha||plantSelectionDraft.headSha})});
     const selectionResult=await selectionSync.json().catch(()=>({}));
     if(!selectionSync.ok)throw Error(selectionResult.error||"تعذرت مزامنة مسودة «اختر نباتاتك!». بقيت المسودة المحلية محفوظة.");
     await savePlantSelectionDraft({...plantSelectionDraft,headSha:selectionResult.headSha||plantSelectionDraft.headSha,baseLayout:selectionResult.layout||plantSelectionDraft.baseLayout});
    }
    const sourceSync=await fetch("/api/studio/source-sync",{method:"POST",credentials:"same-origin"});
    const sourceResult=await sourceSync.json().catch(()=>({}));
    if(!sourceSync.ok)throw Error(sourceResult.error||"تعذرت مزامنة ملفات مساحة العمل المحلية. بقيت المسودات المحلية محفوظة؛ المسودات التي تمت مزامنتها محفوظة على فرع Studio.");
    if(plantSelectionDraft)await clearPlantSelectionDraft();
   }
   const response=await fetch("/api/studio/release-center",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({operation,targetSha})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||"تعذر بدء العملية");
   setDispatchPending(true);
   setNotice(options.stageId?"تم إرسال المرحلة "+options.stageId+" إلى مسار الإصدار. "+(result.message||""):result.message);await load();
  }catch(e){setError(e.message);}finally{setBusy(false);}
 },[busy,data,load,releaseInProgress]);
 useEffect(()=>{
  if(!data||loading||busy||releaseInProgress||autoPublishStarted.current)return;
  const params=new URLSearchParams(window.location.search);
  if(params.get("stagePublish")!=="1")return;
  const stageId=params.get("stage")||"";
  let request=null;
  try{request=JSON.parse(window.sessionStorage.getItem("fvm:stage-publish-request")||"null");}catch{}
  if(!request||String(request.stageId)!==String(stageId)||!Number.isFinite(request.createdAt)||Date.now()-request.createdAt>60000)return;
  autoPublishStarted.current=true;
  try{window.sessionStorage.removeItem("fvm:stage-publish-request");}catch{}
  window.history.replaceState(window.history.state,"","/studio/release");
  void Promise.resolve().then(()=>start("publish","",{skipConfirm:true,stageId}));
 },[data,loading,busy,releaseInProgress,start]);
 const grouped=categoryOrder.map(category=>({category,items:(data?.changes||[]).filter(item=>item.category===category)})).filter(group=>group.items.length);
 const latestRun=data?.runs?.[0];
 return <main className="release-center" dir="rtl">
  <header className="rc-header"><div><small>FARM VS MONSTERS · STUDIO</small><h1>مركز الإصدار</h1><p>انشر آخر تعديلات Studio للاعبين مباشرة بعد التحقق التلقائي.</p></div><Link href="/studio">العودة إلى Studio</Link></header>
  {loading&&!data?<div className="rc-panel">جارٍ قراءة الفروع والإصدارات…</div>:null}
  {error&&<div className="rc-error">{error}</div>}
  {releaseInProgress&&<div className="rc-error">هناك إصدار قيد التنفيذ. انتظر اكتماله ثم حدّث الصفحة لمتابعة النشر.</div>}
  {data&&<>
   <section className="rc-branches">
    <article><small>نسخة اللاعبين · main</small><b>{data.production.sha.slice(0,12)}</b><span>الإصدار الحالي</span></article>
    <article><small>تغييرات Studio · studio/assets</small><b>{data.source.sha.slice(0,12)}</b><span>{data.ahead} commits متقدمة · {data.behind} متأخرة</span></article>
    <article><small>آخر تحقق</small><b>{latestRun?statusText[latestRun.status]||latestRun.status:"لا توجد عمليات"}</b><span>{latestRun?date(latestRun.createdAt):"—"}</span></article>
   </section>
   <section className="rc-panel"><div className="rc-heading"><div><small>01 · CHANGE SUMMARY</small><h2>ماذا سيتغير للاعبين؟</h2></div><strong>{data.changes.length} ملف</strong></div>
    {grouped.length?grouped.map(group=><div className="rc-group" key={group.category}><h3>{group.category} <span>{group.items.length}</span></h3>{group.items.map(item=><div className="rc-file" key={item.path}><span>{item.status==="added"?"إضافة":item.status==="removed"?"حذف":item.status==="renamed"?"نقل":"تعديل"}</span><code>{item.path}</code><small>+{item.additions} / −{item.deletions}</small></div>)}</div>):<p className="rc-empty">لا توجد تغييرات تمت مزامنتها بعد بين studio/assets وmain. إذا كانت لديك مسودات محلية، فسيضيفها زر النشر إلى نسخة المصدر قبل التحقق.</p>}
   </section>
   <section className="rc-panel"><div className="rc-heading"><div><small>02 · VALIDATION GATE</small><h2>التحقق التلقائي</h2></div><span className="rc-note">يُنفذ في GitHub Actions قبل ترقية main</span></div>
    <p>عند النشر يأخذ النظام آخر commit من studio/assets، ويدمجه فوق main الحالي دون حذف تحديثاته، ثم يشغّل الاختبارات وLint وBuild. أي فشل يمنع وصول التغييرات للاعبين.</p>
    {latestRun&&<div className="rc-run"><b>{statusText[latestRun.status]||latestRun.status} · {latestRun.conclusion?statusText[latestRun.conclusion]||latestRun.conclusion:"بانتظار النتيجة"}</b><span>{date(latestRun.createdAt)}</span><a href={latestRun.url} target="_blank" rel="noreferrer">تفاصيل التحقق</a></div>}
    <button disabled={busy||loading||releaseInProgress||!data.localDraftSyncAvailable} onClick={()=>start("publish")}>{busy?"جارٍ الإرسال…":"نشر آخر التعديلات للاعبين"}</button>
    <small className="rc-hint">يحفظ كل محرر محلياً فقط. هذا الزر وحده يزامن ملفات مساحة العمل ومسودة HUD ثم يطلب الإصدار بعد نجاح بوابة الاختبار والبناء.</small>
    {!data.localDraftSyncAvailable&&<small className="rc-hint">مركز الإصدار يحتاج بيئة Studio المحلية حتى يلتقط المسودات المحلية قبل النشر.</small>}
   </section>
   <section className="rc-panel"><div className="rc-heading"><div><small>03 · RELEASE HISTORY</small><h2>آخر إصدار والاستعادة</h2></div></div>
    {data.releases.length?data.releases.map((release,index)=><div className="rc-release" key={release.id}><div><b>{release.name}</b><span>{release.tag} · {date(release.publishedAt)}</span></div>{index>0&&release.target&&<button className="rc-secondary" disabled={busy||releaseInProgress} onClick={()=>start("rollback",release.target)}>استعادة هذا الإصدار</button>}<a href={release.url} target="_blank" rel="noreferrer">التفاصيل</a></div>):<p className="rc-empty">لا توجد إصدارات مسجلة بعد. سيُنشأ سجل إصدار تلقائياً بعد أول نشر ناجح.</p>}
   </section>
  </>}
  {notice&&<div className="rc-success">{notice}</div>}
  <footer>التقرير يعرض الملفات المتغيرة بين main وstudio/assets. وقت الفحص: {date(data?.checkedAt)}</footer>
 </main>;
}
