"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import "./release.css";
import { clearBattleHudDraft, loadBattleHudDraft } from "../../../game/studio/battleHudDraftStore.mjs";
const statusText={queued:"في الانتظار",in_progress:"جارٍ التنفيذ",completed:"اكتمل",success:"نجح",failure:"فشل",cancelled:"أُلغي",timed_out:"انتهت المهلة"};
const categoryOrder=["محتوى Studio","المراحل","الواجهة","ملفات وأصول","الكود والإعدادات"];
function date(value){return value?new Date(value).toLocaleString("ar",{dateStyle:"medium",timeStyle:"short"}):"—";}
export default function ReleaseCenterClient(){
 const [data,setData]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{setError("");try{const response=await fetch("/api/studio/release-center",{cache:"no-store",credentials:"same-origin"});const result=await response.json();if(!response.ok)throw Error(result.error||"تعذر تحميل المركز");setData(result);}catch(e){setError(e.message);}finally{setLoading(false);}},[]);
 useEffect(()=>{let active=true;(async()=>{try{const response=await fetch("/api/studio/release-center",{cache:"no-store",credentials:"same-origin"});const result=await response.json();if(!response.ok)throw Error(result.error||"تعذر تحميل المركز");if(active)setData(result);}catch(e){if(active)setError(e.message);}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[]);
 async function syncLocalDrafts(){
  if(busy)return;
  setBusy(true);setError("");setNotice("");
  try{
   const draft=await loadBattleHudDraft();
   if(!draft?.layouts||!draft.headSha)throw Error("لا توجد مسودة HUD محلية جاهزة للمزامنة. احفظ التصميم بعد المعاينة أولاً.");
   const changedStages=Array.isArray(draft.changedStages)&&draft.changedStages.length?draft.changedStages:Object.keys(draft.layouts);const changedLayouts=Object.fromEntries(changedStages.filter(key=>draft.layouts[key]).map(key=>[key,draft.layouts[key]]));const response=await fetch("/api/studio/battle-hud",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({operation:"sync-local-draft",layouts:changedLayouts,headSha:draft.headSha||data?.source?.sha||null})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(result.error||"تعذرت مزامنة مسودة شاشة المعركة");
   await clearBattleHudDraft();
   setNotice("تمت مزامنة مسودة شاشة المعركة إلى فرع Studio ("+result.syncedStages+" مرحلة، "+result.syncedFiles+" صورة). لم تُنشر للاعبين؛ استخدم زر النشر بعد مراجعة التغييرات.");
   await load();
  }catch(e){setError(e.message||"تعذرت مزامنة المسودة المحلية.");}finally{setBusy(false);}
 }
 async function start(operation,targetSha=""){
  if(busy)return;
  const message=operation==="publish"?"سيتم أخذ آخر تعديلات studio/assets ودمجها فوق نسخة اللاعبين الحالية، ثم التحقق منها ونشرها مباشرة إذا نجحت الاختبارات والبناء. هل تريد النشر؟":"سيتم استعادة الإصدار المختار بعد التحقق والبناء. هل تريد المتابعة؟";
  if(!window.confirm(message))return;
  setBusy(true);setError("");setNotice("");
  try{const response=await fetch("/api/studio/release-center",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({operation,sourceSha:data?.source?.sha,targetSha})});const result=await response.json();if(!response.ok)throw Error(result.error||"تعذر بدء العملية");setNotice(result.message);await load();}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const grouped=categoryOrder.map(category=>({category,items:(data?.changes||[]).filter(item=>item.category===category)})).filter(group=>group.items.length);
 const latestRun=data?.runs?.[0];
 return <main className="release-center" dir="rtl">
  <header className="rc-header"><div><small>FARM VS MONSTERS · STUDIO</small><h1>مركز الإصدار</h1><p>انشر آخر تعديلات Studio للاعبين مباشرة بعد التحقق التلقائي.</p></div><Link href="/studio">العودة إلى Studio</Link></header>
  {loading&&!data?<div className="rc-panel">جارٍ قراءة الفروع والإصدارات…</div>:null}
  {error&&<div className="rc-error">{error}</div>}
  <button className="rc-secondary" disabled={busy} onClick={syncLocalDrafts}>{busy?"جارٍ مزامنة المسودة…":"مزامنة مسودة شاشة المعركة المحفوظة محلياً"}</button>
  {data&&<>
   <section className="rc-branches">
    <article><small>نسخة اللاعبين · main</small><b>{data.production.sha.slice(0,12)}</b><span>الإصدار الحالي</span></article>
    <article><small>تغييرات Studio · studio/assets</small><b>{data.source.sha.slice(0,12)}</b><span>{data.ahead} commits متقدمة · {data.behind} متأخرة</span></article>
    <article><small>آخر تحقق</small><b>{latestRun?statusText[latestRun.status]||latestRun.status:"لا توجد عمليات"}</b><span>{latestRun?date(latestRun.createdAt):"—"}</span></article>
   </section>
   <section className="rc-panel"><div className="rc-heading"><div><small>01 · CHANGE SUMMARY</small><h2>ماذا سيتغير للاعبين؟</h2></div><strong>{data.changes.length} ملف</strong></div>
    {grouped.length?grouped.map(group=><div className="rc-group" key={group.category}><h3>{group.category} <span>{group.items.length}</span></h3>{group.items.map(item=><div className="rc-file" key={item.path}><span>{item.status==="added"?"إضافة":item.status==="removed"?"حذف":item.status==="renamed"?"نقل":"تعديل"}</span><code>{item.path}</code><small>+{item.additions} / −{item.deletions}</small></div>)}</div>):<p className="rc-empty">لا توجد تغييرات بين studio/assets وmain حالياً.</p>}
   </section>
   <section className="rc-panel"><div className="rc-heading"><div><small>02 · VALIDATION GATE</small><h2>التحقق التلقائي</h2></div><span className="rc-note">يُنفذ في GitHub Actions قبل ترقية main</span></div>
    <p>عند النشر يأخذ النظام آخر commit من studio/assets، ويدمجه فوق main الحالي دون حذف تحديثاته، ثم يشغّل الاختبارات وLint وBuild. أي فشل يمنع وصول التغييرات للاعبين.</p>
    {latestRun&&<div className="rc-run"><b>{statusText[latestRun.status]||latestRun.status} · {latestRun.conclusion?statusText[latestRun.conclusion]||latestRun.conclusion:"بانتظار النتيجة"}</b><span>{date(latestRun.createdAt)}</span><a href={latestRun.url} target="_blank" rel="noreferrer">تفاصيل التحقق</a></div>}
    <button disabled={busy||loading||data.ahead===0||data.changes.length===0} onClick={()=>start("publish")}>{busy?"جارٍ الإرسال…":"نشر آخر التعديلات للاعبين"}</button>
    <small className="rc-hint">احفظ التصميم محلياً وعاينه أولاً، ثم نفّذ المزامنة هنا. لا تصل أي تغييرات إلى اللاعبين إلا بعد تشغيل بوابة الاختبار والبناء بنجاح.</small>
    {data.ahead===0&&<small className="rc-hint">لا توجد commits جديدة لإصدارها.</small>}
   </section>
   <section className="rc-panel"><div className="rc-heading"><div><small>03 · RELEASE HISTORY</small><h2>آخر إصدار والاستعادة</h2></div></div>
    {data.releases.length?data.releases.map((release,index)=><div className="rc-release" key={release.id}><div><b>{release.name}</b><span>{release.tag} · {date(release.publishedAt)}</span></div>{index>0&&release.target&&<button className="rc-secondary" disabled={busy} onClick={()=>start("rollback",release.target)}>استعادة هذا الإصدار</button>}<a href={release.url} target="_blank" rel="noreferrer">التفاصيل</a></div>):<p className="rc-empty">لا توجد إصدارات مسجلة بعد. سيُنشأ سجل إصدار تلقائياً بعد أول نشر ناجح.</p>}
   </section>
  </>}
  {notice&&<div className="rc-success">{notice}</div>}
  <footer>التقرير يعرض الملفات المتغيرة بين main وstudio/assets. وقت الفحص: {date(data?.checkedAt)}</footer>
 </main>;
}
