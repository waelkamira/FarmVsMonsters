"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const STATE_LABELS = {
  idle: "Idle",
  walk: "Walk",
  run: "Run",
  attack: "Attack",
  hit: "Hit",
  death: "Death",
  spawn: "Spawn"
};

function createSessionId() {
  if (typeof window !== "undefined" && window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `review-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function CutoutAnimationReview({ asset, onSaved, readOnly = false }) {
  const iframeRef = useRef(null);
  const [sessionId, setSessionId] = useState("");
  const [frameKey, setFrameKey] = useState(0);
  const [listenerReady, setListenerReady] = useState(false);
  const [monsterReady, setMonsterReady] = useState(false);
  const [previewed, setPreviewed] = useState({});
  const [confirmed, setConfirmed] = useState({});
  const [selectedAnimation, setSelectedAnimation] = useState("");
  const [busyAnimation, setBusyAnimation] = useState("");
  const [message, setMessage] = useState("");

  const profile = asset?.cutoutRigProfile;
  const pending = Array.isArray(profile?.needsReview) ? profile.needsReview : [];
  const available = Array.isArray(profile?.availableAnimations) ? profile.availableAnimations : [];
  const previewablePending = pending.filter((animationId) => available.includes(animationId));
  const audit = Array.isArray(profile?.animationReviewAudit) ? profile.animationReviewAudit : [];
  const reviewContentKey = JSON.stringify({ rig: profile?.rig, available });
  const iframeUrl = useMemo(() => {
    if (!listenerReady || !sessionId || !asset?.id || previewablePending.length === 0) return "";
    const params = new URLSearchParams({
      studioPlaytest: "1",
      monsterId: asset.id,
      testSession: sessionId,
      testFrame: String(frameKey),
      cutoutReview: "1"
    });
    return `/game?${params.toString()}`;
  }, [asset?.id, frameKey, listenerReady, previewablePending.length, sessionId]);

  useEffect(() => {
    setSessionId(createSessionId());
  }, [asset?.id]);

  useEffect(() => {
    setMonsterReady(false);
    setPreviewed({});
    setConfirmed({});
    setSelectedAnimation("");
    setMessage("");
  }, [frameKey, sessionId]);

  useEffect(() => {
    setPreviewed({});
    setConfirmed({});
  }, [reviewContentKey]);

  useEffect(() => {
    setMonsterReady(false);
  }, [asset?.revision]);

  useEffect(() => {
    if (!sessionId) {
      setListenerReady(false);
      return undefined;
    }
    function handleMessage(event) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || data.assetId !== asset?.id || data.sessionId !== sessionId) return;
      if (data.type === "farm-monster-test-monster-ready") {
        setMonsterReady(true);
      } else if (data.type === "farm-monster-cutout-animation-previewed" && typeof data.animationId === "string") {
        setPreviewed((current) => ({ ...current, [data.animationId]: true }));
        setSelectedAnimation(data.animationId);
        setMessage(`Preview started for ${data.animationId}.`);
      }
    }
    window.addEventListener("message", handleMessage);
    setListenerReady(true);
    return () => {
      window.removeEventListener("message", handleMessage);
      setListenerReady(false);
    };
  }, [asset?.id, sessionId]);

  if (!profile || pending.length === 0 && audit.length === 0) return null;

  function restartPreview() {
    setListenerReady(false);
    setSessionId(createSessionId());
    setFrameKey((value) => value + 1);
  }

  function previewAnimation(animationId) {
    if (!available.includes(animationId) || !monsterReady || !iframeRef.current?.contentWindow) return;
    setSelectedAnimation(animationId);
    setMessage(`Loading preview for ${animationId}…`);
    iframeRef.current.contentWindow.postMessage({
      type: "farm-monster-test-command",
      assetId: asset.id,
      sessionId,
      command: `cutout-animation:${animationId}`
    }, window.location.origin);
  }

  async function approveAnimation(animationId) {
    if (!previewed[animationId] || !confirmed[animationId] || readOnly) return;
    setBusyAnimation(animationId);
    setMessage(`Saving approval for ${animationId}…`);
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: asset.id,
          operation: "approve-cutout-animation",
          animationId,
          previewConfirmed: true,
          expectedRevision: asset.revision || 1
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Could not approve ${animationId}.`);
      setMessage(data.alreadyReviewed ? `${animationId} was already approved.` : `${animationId} approved and recorded in the audit trail.`);
      setConfirmed((current) => ({ ...current, [animationId]: false }));
      await onSaved?.();
    } catch (error) {
      setMessage(error.message || "Animation approval failed.");
      if (error.message?.includes("تغيّرت بيانات الوحش")) await onSaved?.();
    } finally {
      setBusyAnimation("");
    }
  }

  return <section style={{ marginTop: 18, padding: 16, border: "1px solid #d5a64a88", borderRadius: 12, background: "#182b21" }}>
    <h3 style={{ marginTop: 0 }}>Cutout animation review</h3>
    {pending.length > 0 ? <>
      <p>Preview each pending clip in an isolated Studio test scene. Approval is recorded only after the preview acknowledgement and your explicit confirmation. These pending clips remain unavailable to normal gameplay until approved.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
        {pending.map((animationId) => <div key={animationId} style={{ border: "1px solid #ffffff24", borderRadius: 10, padding: 12 }}>
          <strong>{STATE_LABELS[animationId] || animationId}</strong>
          {available.includes(animationId) ? <>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              <button type="button" disabled={!monsterReady || Boolean(busyAnimation)} onClick={() => previewAnimation(animationId)}>
                {selectedAnimation === animationId ? "Replay preview" : "Preview"}
              </button>
            </div>
          </> : <p style={{ color: "#e7bd72", fontSize: 13 }}>Rig clip data is missing. Add this animation to the Cutout package before it can be previewed or approved.</p>}
          {previewed[animationId] && <>
            <label style={{ display: "block", marginTop: 10, fontSize: 13 }}>
              <input type="checkbox" checked={Boolean(confirmed[animationId])} disabled={Boolean(busyAnimation) || readOnly} onChange={(event) => setConfirmed((current) => ({ ...current, [animationId]: event.target.checked }))} />{" "}
              I reviewed this motion and confirm it is correct
            </label>
            <button type="button" disabled={Boolean(busyAnimation) || readOnly || !confirmed[animationId]} onClick={() => approveAnimation(animationId)}>
              {busyAnimation === animationId ? "Approving…" : "Approve animation"}
            </button>
          </>}
        </div>)}
      </div>
      {previewablePending.length > 0 ? <>
        <div style={{ marginTop: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <strong>{monsterReady ? "Test monster ready" : "Loading isolated test scene…"}</strong>
          <button type="button" onClick={restartPreview} disabled={Boolean(busyAnimation)}>Restart preview scene</button>
        </div>
      </> : <p>No pending animation currently has rig data available for preview. Add the missing clips before approval.</p>}
      {iframeUrl && <iframe
        key={`${asset.id}-${asset.revision || 1}-${frameKey}-${sessionId}`}
        ref={iframeRef}
        title={`Cutout animation review for ${asset.id}`}
        src={iframeUrl}
        allow="autoplay"
        style={{ display: "block", width: "100%", height: 360, marginTop: 12, border: "1px solid #ffffff30", borderRadius: 10, background: "#102019" }}
      />}
      {readOnly && <p>This Studio storage is read-only. You can preview clips, but approval must be saved from the local Studio environment.</p>}
    </> : <p>All available Cutout animations have been reviewed.</p>}
    {message && <p role="status" aria-live="polite">{message}</p>}
    {audit.length > 0 && <details style={{ marginTop: 12 }}>
      <summary>Approval audit trail ({audit.length})</summary>
      <ol>
        {[...audit].reverse().map((entry) => <li key={entry.id || `${entry.animationId}-${entry.reviewedAt}`}>
          <strong>{entry.animationId}</strong> — {entry.action} — {entry.reviewedAt}
          {entry.reviewer?.sessionId ? <span> — session {entry.reviewer.sessionId}</span> : null}
        </li>)}
      </ol>
    </details>}
  </section>;
}
