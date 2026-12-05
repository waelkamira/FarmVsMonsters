"use client";

import { useEffect, useId, useRef, useState } from "react";

const COMMANDS = [
  ["idle", "خمول"],
  ["attack", "هجوم"],
  ["hit", "إصابة"],
  ["death", "موت"],
  ["spawn", "ظهور"]
];

export default function StudioContentTestPanel({ asset }) {
  const iframeRef = useRef(null);
  const instanceId = useId();
  const [frameKey, setFrameKey] = useState(0);
  const [frameReady, setFrameReady] = useState(false);
  const [entityReady, setEntityReady] = useState(false);
  const [events, setEvents] = useState([]);
  const [testError, setTestError] = useState("");
  const sessionId = instanceId + "-" + frameKey;
  const validAsset = asset && ["plant", "monster"].includes(asset.type) &&
    ["draft", "testing"].includes(asset.status) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(asset.id || "");
  const iframeUrl = validAsset
    ? "/game?" + new URLSearchParams({
      studioPlaytest: "1",
      studioTestId: asset.id,
      studioTestType: asset.type,
      testSession: sessionId,
      testFrame: String(frameKey)
    }).toString()
    : "";

  useEffect(() => {
    function handleMessage(event) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || data.assetId !== asset?.id || data.sessionId !== sessionId) return;
      if (data.type === "farm-studio-test-ready") {
        setFrameReady(true);
      } else if (data.type === "farm-studio-test-entity-ready") {
        setEntityReady(true);
      } else if (data.type === "farm-studio-test-error") {
        setTestError(String(data.message || "تعذر تحميل الشخصية للاختبار."));
      } else if (data.type === "farm-studio-test-event") {
        setEvents((current) => [...current, {
          sequence: data.sequence,
          event: String(data.event || "unknown"),
          payload: data.payload && typeof data.payload === "object" ? data.payload : {},
          timestamp: Number(data.timestamp) || Date.now()
        }].slice(-40));
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [asset?.id, sessionId]);

  if (!validAsset) return null;

  function send(command) {
    if (!entityReady || !iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage({
      type: "farm-studio-test-command",
      assetId: asset.id,
      sessionId,
      command
    }, window.location.origin);
  }

  function restart() {
    setFrameReady(false);
    setEntityReady(false);
    setEvents([]);
    setTestError("");
    setFrameKey((value) => value + 1);
  }

  return <section className="fx-studio-content-test" aria-label="Studio content test mode">
    <div className="fx-studio-content-test-heading">
      <div>
        <small>REAL BATTLESCENE · ISOLATED TEST SESSION</small>
        <h3>اختبار الشخصية داخل محرك اللعبة</h3>
      </div>
      <button type="button" onClick={restart}>إعادة تشغيل الاختبار</button>
    </div>
    <p>هذه جلسة اختبار معزولة تستخدم BattleScene نفسها. أوامر الخمول والهجوم والإصابة والموت والظهور لا تحفظ بيانات ولا تغيّر تقدم اللاعب.</p>
    <div className="fx-studio-content-test-frame">
      <iframe
        ref={iframeRef}
        key={sessionId}
        title={asset.type === "plant" ? "اختبار النبتة داخل BattleScene" : "اختبار الوحش داخل BattleScene"}
        src={iframeUrl}
        allow="autoplay"
      />
    </div>
    <div className="fx-studio-content-test-actions">
      {COMMANDS.map(([command, label]) => (
        <button type="button" key={command} onClick={() => send(command)} disabled={!entityReady}>
          {label}
        </button>
      ))}
    </div>
    <p className="fx-studio-content-test-status" role="status">
      {testError || (!frameReady ? "جارٍ تشغيل BattleScene…" : !entityReady ? "جارٍ تحميل الشخصية داخل ساحة الاختبار…" : "الشخصية جاهزة. اختر أمراً لمعاينة الحركة.")}
    </p>
    <div className="fx-studio-content-test-log">
      <div><b>سجل أحداث الاختبار</b><span>{events.length} / 40</span></div>
      {events.length === 0
        ? <p>ستظهر هنا أحداث المحرك التي تصل من BattleScene.</p>
        : <ol>{events.slice().reverse().map((entry, index) => (
          <li key={entry.sequence ?? index}>
            <strong>{entry.event}</strong>
            <span>{entry.payload.state || entry.payload.eventId || entry.payload.trigger || entry.payload.source || ""}</span>
          </li>
        ))}</ol>}
    </div>
  </section>;
}
