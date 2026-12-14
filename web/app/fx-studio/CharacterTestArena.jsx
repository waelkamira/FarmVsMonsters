"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { REQUIRED_PLANT_TEST_SCENARIOS, computePlantTestConfigHash, isPlantTestRecordValidFor } from "../../game/studio/plantTestLifecycle.mjs";

const COMMANDS = ["idle", "attack", "hit", "death", "spawn"];
const LABELS = { idle:"خمول", attack:"هجوم", hit:"إصابة", death:"موت", spawn:"ظهور" };

export default function CharacterTestArena({ asset, onEventsChange, managedTest = false, onAssetUpdated }) {
  const iframeRef = useRef(null);
  const instanceId = useId();
  const [frameKey, setFrameKey] = useState(0);
  const [ready, setReady] = useState(false);
  const [events, setEvents] = useState([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [message, setMessage] = useState("");
  const managedPlantTest = managedTest && asset.type === "plant";
  const plantTestProfile = asset.plantTestProfile || {};
  const currentConfigHash = managedPlantTest ? computePlantTestConfigHash(asset) : "";
  const activeSession = plantTestProfile.activeTestSession;
  const sessionMatchesConfig = Boolean(
    managedPlantTest && plantTestProfile.configHash === currentConfigHash &&
    activeSession?.configHash === currentConfigHash && activeSession?.id
  );
  const generatedSessionId = useMemo(() => (instanceId + "-" + frameKey).replace(/[^a-zA-Z0-9_-]/g, ""), [instanceId, frameKey]);
  const sessionId = managedPlantTest
    ? (sessionMatchesConfig ? activeSession.id : "")
    : generatedSessionId;
  const testPassed = managedPlantTest && isPlantTestRecordValidFor(plantTestProfile.testRecord, asset);
  const observedScenarios = sessionMatchesConfig && Array.isArray(activeSession.observedScenarios)
    ? activeSession.observedScenarios
    : [];
  const canRecord = REQUIRED_PLANT_TEST_SCENARIOS.every((scenario) => observedScenarios.includes(scenario));
  const iframeUrl = useMemo(() => "/game?" + new URLSearchParams({
    studioPlaytest:"1",
    studioTestType:asset.type,
    studioTestId:asset.id,
    studioTestSession:sessionId,
    testFrame:String(frameKey)
  }).toString(), [asset.type, asset.id, sessionId, frameKey]);

  async function updateTest(operation) {
    if (!managedPlantTest) return;
    setActionBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: asset.id, operation, ...(operation === "record-test" ? { sessionId } : {}) })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حفظ جلسة اختبار النبات.");
      setReady(false);
      setEvents([]);
      setFrameKey((value) => value + 1);
      setMessage(operation === "record-test" ? "حُفظت نتيجة اختبار النبات في سجل Studio." : "بدأت جلسة اختبار جديدة مرتبطة بإعدادات النبات الحالية.");
      await onAssetUpdated?.(asset.id);
    } catch (error) {
      setMessage(error.message || "تعذر تحديث اختبار النبات.");
    } finally {
      setActionBusy(false);
    }
  }

  useEffect(() => {
    function onMessage(event) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || data.assetId !== asset.id || data.sessionId !== sessionId || (data.entityType && data.entityType !== asset.type)) return;
      if (data.type === "farm-studio-test-ready" || data.type === "farm-monster-test-ready" || data.type === "farm-monster-test-monster-ready") {
        setReady(true);
      }
      if (data.type !== "farm-studio-test-event") return;
      if (!managedPlantTest) {
        setEvents((current) => [...current, data].slice(-30));
        onEventsChange?.(data);
        return;
      }
      const scenario = String(data.event || "");
      if (!REQUIRED_PLANT_TEST_SCENARIOS.includes(scenario)) return;
      if (["idle", "attack"].includes(scenario) && data.detail?.played !== true) {
        setMessage("لم يؤكد محرك اللعبة تشغيل الحركة المطلوبة؛ لن تُحتسب هذه المحاولة.");
        return;
      }
      void (async () => {
        try {
          const response = await fetch("/api/studio/assets", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ id: asset.id, operation: "record-test-scenario", sessionId, scenario, detail: data.detail })
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error || "تعذر تسجيل سيناريو النبات.");
          setEvents((current) => [...current, data].slice(-30));
          setMessage("");
          await onAssetUpdated?.(asset.id);
        } catch (error) {
          setMessage(error.message || "تعذر تسجيل سيناريو النبات.");
        }
      })();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [asset.id, asset.type, sessionId, managedPlantTest, onEventsChange, onAssetUpdated]);

  function send(command) {
    if (command === "spawn" && asset.type === "monster") {
      restart();
      return;
    }
    iframeRef.current?.contentWindow?.postMessage({
      type:"farm-studio-test-command",
      entityType:asset.type,
      assetId:asset.id,
      sessionId,
      command
    }, window.location.origin);
  }

  function restart() {
    setReady(false);
    setEvents([]);
    onEventsChange?.(null);
    if (managedPlantTest) {
      void updateTest("begin-test-session");
      return;
    }
    setFrameKey((value) => value + 1);
  }

  return <section className="fx-character-test-arena" style={{ marginTop:18, padding:16, border:"1px solid #ffffff24", borderRadius:14, background:"#10271c" }}>
    <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, flexWrap:"wrap" }}>
      <div><small style={{ opacity:.7 }}>REAL BATTLESCENE · STUDIO TEST</small><h3 style={{ margin:"4px 0" }}>اختبار الشخصية داخل محرك اللعبة</h3></div>
      <span role="status">{testPassed ? "اجتاز الاختبار" : ready ? "جاهز للاختبار" : sessionId || !managedPlantTest ? "جارٍ تشغيل ساحة الاختبار…" : "الجلسة غير موجودة أو أُبطلت بتغيير الإعدادات"}</span>
    </div>
    <p style={{ opacity:.8 }}>هذه معاينة من BattleScene الفعلية، وليست رسماً منفصلاً. أحداث الاختبار تُحفظ في سجل Studio وترتبط ببصمة الإعدادات الحالية.</p>
    {managedPlantTest && !testPassed && !sessionId ? <div className="monster-test-gate">
      <p>ابدأ جلسة جديدة على الإعدادات الحالية. لن يُقبل أي اختبار سابق بعد تغيّر ملف النبات.</p>
      <button type="button" disabled={actionBusy || asset.status !== "testing"} onClick={() => updateTest("begin-test-session")}>{actionBusy ? "جارٍ بدء الجلسة…" : "بدء جلسة اختبار خادمية"}</button>
    </div> : null}
    {(!managedPlantTest || (sessionId && !testPassed)) && <>
      <iframe
        ref={iframeRef}
        key={frameKey}
        title={`اختبار ${asset.name || asset.id}`}
        src={iframeUrl}
        allow="autoplay"
        style={{ display:"block", width:"100%", height:360, border:"1px solid #ffffff24", borderRadius:10, background:"#0c1d15" }}
      />
      <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginTop:12 }}>
        {COMMANDS.map((command) => <button key={command} type="button" disabled={!ready || actionBusy} onClick={() => send(command)}>{LABELS[command]}</button>)}
        <button type="button" disabled={actionBusy} onClick={restart}>{managedPlantTest ? "بدء اختبار جديد" : "إعادة تشغيل الساحة"}</button>
      </div>
      {managedPlantTest && <div className="fx-atlas-plant-test-gate">
        <span role="status">{REQUIRED_PLANT_TEST_SCENARIOS.filter((scenario) => observedScenarios.includes(scenario)).length} / {REQUIRED_PLANT_TEST_SCENARIOS.length} أحداث محفوظة خادمياً</span>
        <button type="button" disabled={!canRecord || actionBusy || !ready} onClick={() => updateTest("record-test")}>{actionBusy ? "جارٍ حفظ النتيجة…" : "حفظ نتيجة الاختبار"}</button>
      </div>}
    </>}
    {testPassed && <div className="fx-atlas-plant-test-gate" role="status"><strong>اجتاز النبات السيناريوهات المطلوبة؛ النتيجة محفوظة لهذا الإصدار من الإعدادات.</strong></div>}
    <div aria-live="polite" style={{ marginTop:12 }}>
      <strong>سجل الأحداث ({events.length})</strong>
      {events.length ? <ol style={{ maxHeight:140, overflowY:"auto", marginBottom:0 }}>
        {events.map((event,index) => <li key={`${event.observedAt}-${index}`}>{event.event} · {new Date(event.observedAt).toLocaleTimeString()}</li>)}
      </ol> : <p style={{ opacity:.65 }}>لم تُسجّل أحداث بعد.</p>}
    </div>
    {message && <p role="status" aria-live="polite">{message}</p>}
  </section>;
}
