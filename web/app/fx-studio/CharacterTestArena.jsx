"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

const COMMANDS = ["idle", "attack", "hit", "death", "spawn"];
const LABELS = { idle:"خمول", attack:"هجوم", hit:"إصابة", death:"موت", spawn:"ظهور" };

export default function CharacterTestArena({ asset, onEventsChange }) {
  const iframeRef = useRef(null);
  const instanceId = useId();
  const [frameKey, setFrameKey] = useState(0);
  const [ready, setReady] = useState(false);
  const [events, setEvents] = useState([]);
  const sessionId = useMemo(() => (instanceId + "-" + frameKey).replace(/[^a-zA-Z0-9_-]/g, ""), [instanceId, frameKey]);
  const iframeUrl = useMemo(() => "/game?" + new URLSearchParams({
    studioPlaytest:"1",
    studioTestType:asset.type,
    studioTestId:asset.id,
    studioTestSession:sessionId,
    testFrame:String(frameKey)
  }).toString(), [asset.type, asset.id, sessionId, frameKey]);

  useEffect(() => {
    function onMessage(event) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || data.assetId !== asset.id || data.sessionId !== sessionId || (data.entityType && data.entityType !== asset.type)) return;
      if (data.type === "farm-studio-test-ready" || data.type === "farm-monster-test-ready" || data.type === "farm-monster-test-monster-ready") {
        setReady(true);
      }
      if (data.type === "farm-studio-test-event") {
        setEvents((current) => [...current, data].slice(-30));
        onEventsChange?.(data);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [asset.id, asset.type, sessionId, onEventsChange]);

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
    setFrameKey((value) => value + 1);
  }

  return <section className="fx-character-test-arena" style={{ marginTop:18, padding:16, border:"1px solid #ffffff24", borderRadius:14, background:"#10271c" }}>
    <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, flexWrap:"wrap" }}>
      <div><small style={{ opacity:.7 }}>REAL BATTLESCENE · STUDIO TEST</small><h3 style={{ margin:"4px 0" }}>اختبار الشخصية داخل محرك اللعبة</h3></div>
      <span role="status">{ready ? "جاهز للاختبار" : "جارٍ تشغيل ساحة الاختبار…"}</span>
    </div>
    <p style={{ opacity:.8 }}>هذه معاينة من BattleScene الفعلية، وليست رسماً منفصلاً. الأحداث المرصودة تُرسل إلى سجل الاختبار.</p>
    <iframe
      ref={iframeRef}
      key={frameKey}
      title={`اختبار ${asset.name || asset.id}`}
      src={iframeUrl}
      allow="autoplay"
      style={{ display:"block", width:"100%", height:360, border:"1px solid #ffffff24", borderRadius:10, background:"#0c1d15" }}
    />
    <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginTop:12 }}>
      {COMMANDS.map((command) => <button key={command} type="button" disabled={!ready} onClick={() => send(command)}>{LABELS[command]}</button>)}
      <button type="button" onClick={restart}>إعادة تشغيل الساحة</button>
    </div>
    <div aria-live="polite" style={{ marginTop:12 }}>
      <strong>سجل الأحداث ({events.length})</strong>
      {events.length ? <ol style={{ maxHeight:140, overflowY:"auto", marginBottom:0 }}>
        {events.map((event,index) => <li key={`${event.observedAt}-${index}`}>{event.event} · {new Date(event.observedAt).toLocaleTimeString()}</li>)}
      </ol> : <p style={{ opacity:.65 }}>لم تُسجّل أحداث بعد.</p>}
    </div>
  </section>;
}
