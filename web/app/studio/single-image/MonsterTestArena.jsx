"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {getRequiredMonsterTestScenarios} from "../../../game/studio/monsterLifecycle.mjs";

const LABELS={idle:"الخمول",walk:"المشي",run:"الركض",jump:"القفز",attack:"الهجوم",projectile:"إطلاق القذيفة",hurt:"الإصابة","hurt-heavy":"إصابة قوية",death:"الموت",spawn:"الظهور",land:"الهبوط","projectile-impact":"اصطدام القذيفة",explosion:"الانفجار","status-burn":"الحرق","status-freeze":"التجمّد","status-poison":"التسمّم","status-electric-shock":"الصعق الكهربائي","status-stun-stars":"الذهول",
 "status-effect-electric":"الصعق الكهربائي","status-effect-chill":"التبريد","status-effect-freeze":"التجمّد التراكمي","status-effect-burn":"الحرق","status-effect-poison":"التسمّم","status-effect-fume":"الغاز السام","status-effect-butter":"الشلل بالزبدة","status-effect-sap":"الصمغ اللزج","status-effect-hypno":"التنويم المغناطيسي","status-effect-shrink":"التصغير","status-effect-knock":"الارتداد","status-effect-splash":"الرذاذ","status-effect-explode":"الانفجار","status-effect-squash":"السحق","status-effect-mine":"القذف للأعلى","status-effect-chomp":"البلع","status-effect-blow":"النفخ","status-effect-magnet":"السحب المغناطيسي","status-effect-spikes":"الأشواك","status-effect-stun":"الذهول","status-effect-laser":"الليزر","status-effect-plasma":"البلازما","status-effect-tangle":"التشابك"};
const AUTO_SCENARIOS=new Set(["spawn","projectile","projectile-impact","land"]);
const STAGES={draft:"مسودة",preparing:"قيد التجهيز","ready-to-test":"جاهز للاختبار","passed-test":"اجتاز الاختبار","ready-to-publish":"جاهز للنشر",published:"منشور داخل اللعبة"};

function MonsterTestArenaContent({asset,onAssetUpdated,readOnly=false}){
 const [frameKey,setFrameKey]=useState(0);
 const [iframeReady,setIframeReady]=useState(false);
 const [monsterReady,setMonsterReady]=useState(false);
 const [combatDebug,setCombatDebug]=useState(null);
 const [combatHit,setCombatHit]=useState(null);
 const [observed,setObserved]=useState({});
 const [busy,setBusy]=useState("");
 const [message,setMessage]=useState("");
 const stage=asset?.monsterProductionProfile?.lifecycle?.stage||"draft";
 const configHash=asset?.monsterProductionProfile?.configHash||"";
 const session=asset?.monsterProductionProfile?.activeTestSession||null;
 const sessionId=session?.configHash===configHash?session.id:"";
 const required=useMemo(()=>getRequiredMonsterTestScenarios({singleImageProfile:asset?.singleImageProfile||{},monsterBehavior:asset?.monsterProductionProfile?.behavior||asset?.monsterBehavior||{},monsterStatusEffects:asset?.monsterStatusEffects||asset?.monsterProductionProfile?.monsterStatusEffects||{},combat:asset?.combat||null,fxProfile:asset?.fxProfile||null}),[asset]);
 const completed=required.filter(id=>observed[id]===true).length;
 const prepared=asset?.status==="testing"&&stage==="ready-to-test";
 const passed=stage==="passed-test"||stage==="ready-to-publish"||stage==="published";
 const iframeUrl="/game?studioPlaytest=1&monsterId="+encodeURIComponent(asset?.id||"")+"&testFrame="+frameKey+"&configHash="+encodeURIComponent(configHash)+"&testSession="+encodeURIComponent(sessionId);

 useEffect(()=>{
  const listener=event=>{
   const frame=document.getElementById("monster-production-test-frame");
   if(event.origin!==window.location.origin||!frame?.contentWindow||event.source!==frame.contentWindow)return;
   const data=event.data||{};
   if(data.assetId!==asset.id||data.sessionId!==sessionId)return;
   if(data.type==="farm-monster-test-ready")setIframeReady(true);
   if(data.type==="farm-monster-test-monster-ready")setMonsterReady(true);
   if(data.type==="farm-monster-combat-debug")setCombatDebug(data);
   if(data.type==="farm-monster-combat-hit")setCombatHit(data);
   if(data.type==="farm-monster-test-scenario"){
    const scenario=String(data.scenario||"");
    if(!required.includes(scenario))return;
    void (async()=>{
     try{
      const response=await fetch("/api/studio/assets",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({id:asset.id,operation:"record-test-scenario",sessionId,scenario})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"تعذر تسجيل سيناريو الاختبار.");
      setObserved(current=>({...current,[scenario]:true}));
      if(scenario==="idle")setMonsterReady(true);
     }catch(error){setMessage(error.message||"تعذر تسجيل سيناريو الاختبار.");}
    })();
   }
  };
  window.addEventListener("message",listener);
  return()=>window.removeEventListener("message",listener);
 },[asset?.id,configHash,frameKey,sessionId,required]);

 async function action(operation,extra={}){
  if(readOnly){setMessage("وضع المستودع البعيد للقراءة فقط؛ نفّذ الاختبار من بيئة التطوير المحلية.");return;}
  setBusy(operation);setMessage("");
  try{
   const response=await fetch("/api/studio/assets",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({id:asset.id,operation,...(operation==="record-test"?{sessionId}:{}),...extra})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر تنفيذ العملية.");
   if(operation==="record-test"){
    setMessage(data.passed?"اجتاز الوحش سيناريوهات الاختبار الأساسية. انتقل إلى فحص الجاهزية.":"لم يجتز الوحش جميع السيناريوهات. راجع الحالات الناقصة وأعد الاختبار.");
   }else if(operation==="approve-readiness")setMessage("اجتاز فحص الجاهزية وأصبح جاهزاً لطلب النشر.");
   else if(operation==="request-publish")setMessage(data.message||"تم تسجيل طلب النشر في مركز الإصدار.");
   else setMessage("تم تجهيز الوحش للاختبار داخل محرك المعركة.");
   await onAssetUpdated?.(asset.id);
  }catch(error){setMessage(error.message||"تعذر تنفيذ العملية.");}
  finally{setBusy("");}
 }
 function send(command){
  const frame=document.getElementById("monster-production-test-frame");
  const actualCommand=command==="projectile-impact"?"projectile":command;
  frame?.contentWindow?.postMessage({type:"farm-monster-test-command",assetId:asset.id,sessionId,command:actualCommand},window.location.origin);
 }
 function restart(){
  setObserved({});setCombatDebug(null);setCombatHit(null);setMonsterReady(false);setIframeReady(false);setFrameKey(value=>value+1);
 }
 const canRecord=required.every(id=>observed[id]===true);
 return <section className="single-card monster-test-arena">
  <div className="single-section-head"><div><small>REAL BATTLESCENE TEST · SAME GAME RUNTIME</small><h3>ساحة الاختبار الحقيقية</h3></div><span>{STAGES[stage]||stage}</span></div>
  <p className="single-note">هذه ليست معاينة رسومية منفصلة؛ إنها نسخة اختبار من BattleScene نفسها، وتستخدم محرك الحركة والأحداث والمؤثرات والصوت والقذائف الفعلي.</p>
  {stage==="draft"||stage==="preparing"?<div className="monster-test-gate"><p>يجب تجهيز سجل الوحش أولاً. لن يتم نشره للاعبين عند هذه الخطوة.</p><button type="button" disabled={readOnly||Boolean(busy)} onClick={()=>action("prepare-test")}>{busy==="prepare-test"?"جارٍ التجهيز…":"تجهيز الوحش للاختبار"}</button></div>:null}
  {prepared&&!sessionId&&<div className="monster-test-gate"><p>ابدأ جلسة اختبار جديدة مرتبطة بإعدادات الوحش الحالية قبل تنفيذ السيناريوهات.</p><button type="button" disabled={readOnly||Boolean(busy)} onClick={()=>action("begin-test-session")}>{busy==="begin-test-session"?"جارٍ بدء جلسة الاختبار…":"بدء جلسة اختبار جديدة"}</button></div>}
  {prepared&&sessionId&&<>
   <p className="single-note" aria-live="polite">
    مقياس العرض: {Math.round((Number(asset?.monsterProfile?.widthScale)||1)*100)}% عرض × {Math.round((Number(asset?.monsterProfile?.heightScale)||1)*100)}% ارتفاع ·
    الاتجاه: {asset?.flipX?"معكوس":"أصلي"}
   </p>
   <div className="monster-test-frame-wrap"><iframe id="monster-production-test-frame" key={frameKey} title="ساحة اختبار الوحش داخل BattleScene" src={iframeUrl} allow="autoplay" /></div>
   {combatDebug&&<div className="monster-atlas-combat-debug" aria-live="polite">
    <b>تشخيص قتال Atlas</b>
    <span>الحالة: {combatDebug.state}</span>
    <span>الهدف المقفول: {combatDebug.lockedTarget||"—"}</span>
    <span>التبريد: {combatDebug.cooldownRemainingMs}ms</span>
    <span>سرعة المشي: {combatDebug.walkSpeed}px/s · دورة المشي: {(combatDebug.walkCycleDurationMs/1000).toFixed(2)}s</span>
    <span>الضربة عند الموضع {combatDebug.hitFrame} · {(combatDebug.hitTimeMs/1000).toFixed(2)}s</span>
    <div className="monster-atlas-hit-track" aria-label={"موضع الضربة في تسلسل الهجوم، الإطار " + combatDebug.hitFrame}>
     <i style={{left:(combatDebug.hitFrame/Math.max(1,combatDebug.attackFrameCount-1)*100)+"%"}}/>
     <b style={{left:(combatDebug.hitFrame/Math.max(1,combatDebug.attackFrameCount-1)*100)+"%"}}>HIT</b>
    </div>
    <small>موضع الحركة الحالي: {combatDebug.currentFramePosition==null?"—":combatDebug.currentFramePosition}</small>
    <small>إطار Atlas الحالي: {combatDebug.currentAtlasFrameIndex==null?"—":combatDebug.currentAtlasFrameIndex}{combatDebug.currentAtlasFrameName?" · "+combatDebug.currentAtlasFrameName:""}</small>
   </div>}
   {combatHit&&<div className="monster-atlas-hit-notice" role="status" aria-live="assertive">
    طُبّق الضرر الآن: {combatHit.damage} عند موضع attack {combatHit.hitFrame} ·
    إطار Atlas {combatHit.atlasFrameIndex==null?"—":combatHit.atlasFrameIndex}
    {combatHit.atlasFrameName?" · "+combatHit.atlasFrameName:""} ·
    {(combatHit.hitTimeMs/1000).toFixed(3)} ثانية
   </div>}
   <div className="monster-test-controls">
    <div className="monster-test-toolbar"><b>اختبار السيناريوهات الفعلية</b><button type="button" onClick={restart}>إعادة تشغيل الساحة</button></div>
    <div className="monster-test-actions">{required.map((id,index)=><button type="button" key={id} onClick={()=>send(id)} disabled={readOnly||!monsterReady||Boolean(busy)||AUTO_SCENARIOS.has(id)||required.slice(0,index).some(previous=>observed[previous]!==true)} data-passed={observed[id]===true}>{observed[id]?"✓ ":""}{LABELS[id]||id}{AUTO_SCENARIOS.has(id)?" · تلقائي":""}</button>)}</div>
    <div className="monster-test-progress"><span>{completed} / {required.length} سيناريوهات تم تنفيذها</span><div><i style={{width:(completed/required.length*100)+"%"}}/></div></div>
    <button type="button" className="monster-test-record" disabled={readOnly||!canRecord||Boolean(busy)} onClick={()=>action("record-test")}>{busy==="record-test"?"جارٍ حفظ نتيجة الاختبار…":"تسجيل نتيجة الاختبار الفعلية"}</button>
    <small>{!iframeReady?"جارٍ تشغيل BattleScene…":!monsterReady?"جارٍ ظهور الوحش داخل الساحة…":canRecord?"اكتملت جميع السيناريوهات ويمكن تسجيل النتيجة.":"نفّذ جميع السيناريوهات المطلوبة؛ بعض الحالات تُسجّل تلقائياً عند حدوثها فعلياً داخل المعركة."}</small>
   </div>
  </>}
  {passed&&<div className="monster-test-gate"><p>تم تسجيل اجتياز الاختبار. لا تُعاد صلاحية الاختبار إلا إذا تغيّرت إعدادات الوحش.</p>{stage==="passed-test"&&<button type="button" disabled={readOnly||Boolean(busy)} onClick={()=>action("approve-readiness")}>{busy==="approve-readiness"?"جارٍ فحص الجاهزية…":"فحص جاهزية الوحش للنشر"}</button>}{stage==="ready-to-publish"&&<><b>{asset?.releaseRequest?.state==="queued-local"?"تم حفظ طلب النشر في مركز الإصدار":"جاهز لطلب النشر"}</b>{asset?.releaseRequest?.state!=="queued-local"&&<button type="button" disabled={readOnly||Boolean(busy)} onClick={()=>action("request-publish")}>طلب النشر عبر مركز الإصدار</button>}<Link href="/studio/release">فتح مركز الإصدار ↗</Link></>}{stage==="published"&&<b>هذا الوحش منشور داخل اللعبة.</b>}</div>}
  {message&&<p className="single-note" role="status">{message}</p>}
 </section>;
}

export default function MonsterTestArena(props){
 const configHash=props.asset?.monsterProductionProfile?.configHash||"";
 const sessionId=props.asset?.monsterProductionProfile?.activeTestSession?.id||"";
 const identity=(props.asset?.id||"monster")+":"+configHash+":"+sessionId;
 return <MonsterTestArenaContent key={identity} {...props}/>;
}
