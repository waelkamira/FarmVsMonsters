"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";

function conflictReason(reason) {
  if (reason === "baseline_missing") return "This older record has no saved producer baseline.";
  if (reason === "both_changed") return "Studio and the incoming package changed this same field.";
  return "This field needs an explicit choice.";
}

export default function UniversalPackageImportPage() {
  const [file, setFile] = useState(null);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);
  const [conflicts, setConflicts] = useState([]);
  const [resolutions, setResolutions] = useState({});
  const [conflictFingerprint, setConflictFingerprint] = useState("");
  const [previewData, setPreviewData] = useState(null);
  const [previewError, setPreviewError] = useState(null);
  const [standalonePreview, setStandalonePreview] = useState(null);
  const [standaloneBusy, setStandaloneBusy] = useState(false);
  const [standaloneError, setStandaloneError] = useState("");
  const [standaloneSessionId, setStandaloneSessionId] = useState("");
  const [standaloneStartup, setStandaloneStartup] = useState(null);
  const [standaloneDiagnostics, setStandaloneDiagnostics] = useState([]);
  const [standaloneEvents, setStandaloneEvents] = useState([]);
  const previewRegistryRef = useRef(new Map());
  const standaloneFrameRef = useRef(null);
  const standalonePayloadRef = useRef(null);
  const standaloneRequestGenerationRef = useRef(0);
  const standaloneTargetRef = useRef(null);

  function invalidateStandalonePreviewRequest() {
    standaloneRequestGenerationRef.current += 1;
    setStandaloneBusy(false);
    setStandalonePreview(null);
    setStandaloneError("");
    setStandaloneStartup(null);
    setStandaloneDiagnostics([]);
    setStandaloneEvents([]);
    standalonePayloadRef.current = null;
    standaloneTargetRef.current = null;
  }

  async function previewPackage() {
    if (!file) {
      setMessage("Choose a universal package ZIP.");
      return;
    }
    invalidateStandalonePreviewRequest();
    setBusy(true);
    setResult(null);
    setConflicts([]);
    setResolutions({});
    setConflictFingerprint("");
    setPreviewData(null);
    setPreviewError(null);
    setStandalonePreview(null);
    setStandaloneError("");
    setStandaloneEvents([]);
    standalonePayloadRef.current = null;
    previewRegistryRef.current.clear();
    setMessage("Validating package and building a temporary in-memory preview...");
    try {
      const form = new FormData();
      form.append("packageZip", file);
      const response = await fetch("/api/studio/universal-package-preview", {
        method: "POST",
        credentials: "same-origin",
        body: form
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setPreviewError({
          code: data.code || "UNIVERSAL_PREVIEW_FAILED",
          message: data.error || "Universal package preview failed.",
          validation: data.validation || null,
          conflicts: Array.isArray(data.conflicts) ? data.conflicts : []
        });
        throw new Error(data.error || "Universal package preview failed.");
      }
      const asset = data.temporaryRegistry?.assets?.[0];
      if (!asset || !data.preview?.dataUrl) throw new Error("Preview response did not contain a usable temporary asset.");
      const resources = new Map((data.resources || []).map((resource) => [resource.id, resource]));
      previewRegistryRef.current.set(asset.id, { asset, resources });
      setPreviewData(data);
      setPreviewError(null);
      setMessage(data.message || "Temporary preview ready. Nothing was imported.");
    } catch (error) {
      setPreviewError((current) => current || {
        code: "PREVIEW_REQUEST_FAILED",
        message: error.message || "Universal package preview failed.",
        validation: null,
        conflicts: []
      });
      setMessage(error.message || "Universal package preview failed.");
    } finally {
      setBusy(false);
    }
  }

  async function openStandalonePreview() {
    if (!file) return;
    const requestGeneration = ++standaloneRequestGenerationRef.current;
    setStandaloneBusy(true);
    setStandaloneError("");
    setStandalonePreview(null);
    setStandaloneStartup({ status:"preparing", message:"Preparing the temporary BattleScene runtime..." });
    setStandaloneDiagnostics([]);
    setStandaloneEvents([]);
    standalonePayloadRef.current = null;
    standaloneTargetRef.current = null;
    try {
      const form = new FormData();
      form.append("packageZip", file);
      const response = await fetch("/api/studio/universal-package-preview?includeRuntime=1", {
        method: "POST",
        credentials: "same-origin",
        body: form
      });
      if (requestGeneration !== standaloneRequestGenerationRef.current) return;
      const data = await response.json().catch(() => ({}));
      if (requestGeneration !== standaloneRequestGenerationRef.current) return;
      if (!response.ok) throw new Error(data.error || "Standalone BattleScene preview could not be prepared.");
      const asset = data.temporaryRegistry?.assets?.[0];
      if (!asset || !Array.isArray(data.runtimeResources) || data.runtimeResources.length === 0) {
        throw new Error("The preview endpoint did not return the validated runtime resources.");
      }
      const sessionId = "studio-" + asset.id + "-" + Date.now();
      const payload = { version:1, asset, runtimeResources:data.runtimeResources, sessionId };
      standalonePayloadRef.current = payload;
      standaloneTargetRef.current = { assetId:asset.id, sessionId };
      setStandaloneStartup({ status:"starting", message:"Waiting for BattleScene to create the requested character..." });
      setStandaloneSessionId(sessionId);
      setStandalonePreview({ asset, resourceCount:data.runtimeResources.length });
    } catch (error) {
      if (requestGeneration === standaloneRequestGenerationRef.current) {
        setStandaloneError(error.message || "Standalone BattleScene preview failed.");
      }
    } finally {
      if (requestGeneration === standaloneRequestGenerationRef.current) setStandaloneBusy(false);
    }
  }

  function sendStandalonePayload() {
    const target = standaloneFrameRef.current?.contentWindow;
    const payload = standalonePayloadRef.current;
    if (!target || !payload || !standaloneSessionId) return;
    target.postMessage({ type:"fvm-standalone-preview-load", sessionId:standaloneSessionId, payload }, window.location.origin);
    setStandaloneStartup({ status:"starting", message:"Waiting for BattleScene to create the requested character..." });
  }

  function sendStandaloneCommand(command) {
    const asset = standalonePreview?.asset;
    const target = standaloneFrameRef.current?.contentWindow;
    if (!asset || !target || !standaloneSessionId) return;
    target.postMessage({ type:"farm-studio-test-command", entityType:asset.type, assetId:asset.id, sessionId:standaloneSessionId, command }, window.location.origin);
  }

  useEffect(() => {
    function onStandaloneEvent(event) {
      if (event.origin !== window.location.origin || event.source !== standaloneFrameRef.current?.contentWindow) return;
      const data = event.data;
      const target = standaloneTargetRef.current;
      if (!target || data?.assetId !== target.assetId || data?.sessionId !== target.sessionId) return;
      if (data.type === "farm-studio-test-ready") {
        setStandaloneStartup({ status:"ready", message:"BattleScene created the requested character." });
      } else if (data.type === "farm-studio-test-error") {
        setStandaloneStartup({ status:"error", message:data.message || "BattleScene could not start the requested character.", code:data.code || "STUDIO_TEST_START_FAILED", detail:data.detail || {} });
      } else if (data.type === "farm-studio-test-diagnostic") {
        setStandaloneDiagnostics((current) => [...current, data].slice(-20));
      } else if (data.type === "farm-studio-test-event") {
        setStandaloneEvents((current) => [...current, data].slice(-30));
      }
    }
    window.addEventListener("message", onStandaloneEvent);
    return () => window.removeEventListener("message", onStandaloneEvent);
  }, []);

  useEffect(() => {
    if (standaloneStartup?.status !== "starting" || !standaloneSessionId) return;
    const sessionId = standaloneSessionId;
    const timer = window.setTimeout(() => {
      if (standaloneTargetRef.current?.sessionId !== sessionId) return;
      setStandaloneStartup((current) => current?.status === "starting" ? {
        status:"error",
        message:"BattleScene did not report whether the requested character started.",
        code:"STUDIO_TEST_START_TIMEOUT"
      } : current);
    }, 30000);
    return () => window.clearTimeout(timer);
  }, [standaloneStartup?.status, standaloneSessionId]);

  async function sendImport(applyResolutions = false) {
    if (!file) {
      setMessage("Choose a universal package ZIP.");
      return;
    }
    if (applyResolutions && (!conflictFingerprint || conflicts.length === 0 || conflicts.some((item) => !resolutions[item.field]))) {
      setMessage("Choose which value to keep for every conflict before applying the import.");
      return;
    }

    invalidateStandalonePreviewRequest();
    setBusy(true);
    setMessage(applyResolutions
      ? "Rechecking the asset and applying your conflict choices..."
      : "Validating manifest, resources, components, and capabilities...");
    setResult(null);
    setPreviewData(null);
    setPreviewError(null);
    setStandalonePreview(null);
    setStandaloneError("");
    setStandaloneEvents([]);
    standalonePayloadRef.current = null;
    previewRegistryRef.current.clear();

    try {
      const form = new FormData();
      form.append("packageZip", file);
      form.append("replace", String(replace));
      if (applyResolutions) {
        form.append("conflictResolutions", JSON.stringify(resolutions));
        form.append("expectedConflictFingerprint", conflictFingerprint);
      }
      const response = await fetch("/api/studio/universal-package-import", {
        method: "POST",
        credentials: "same-origin",
        body: form
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (data.code === "STUDIO_WRITE_CONFLICT") {
          setConflicts(Array.isArray(data.conflicts) ? data.conflicts : []);
          setConflictFingerprint(data.conflictFingerprint || "");
          setResolutions({});
          setMessage(data.error || "Review the conflicts before importing.");
          return;
        }
        if (data.code === "STUDIO_CONFLICT_STALE") {
          setConflicts([]);
          setResolutions({});
          setConflictFingerprint("");
          setMessage(data.error || "The asset changed. Upload again to review the latest conflicts.");
          return;
        }
        throw new Error(data.error || "Universal package import failed.");
      }

      setResult(data);
      setConflicts([]);
      setResolutions({});
      setConflictFingerprint("");
      setMessage(data.message || "Imported.");
    } catch (error) {
      setMessage(error.message || "Universal package import failed.");
    } finally {
      setBusy(false);
    }
  }

  function importPackage(event) {
    event.preventDefault();
    void sendImport(false);
  }

  function applyConflictChoices() {
    void sendImport(true);
  }

  function updateFile(nextFile) {
    invalidateStandalonePreviewRequest();
    setFile(nextFile);
    setResult(null);
    setPreviewData(null);
    setPreviewError(null);
    setStandalonePreview(null);
    setStandaloneError("");
    setStandaloneEvents([]);
    standalonePayloadRef.current = null;
    previewRegistryRef.current.clear();
    setConflicts([]);
    setResolutions({});
    setConflictFingerprint("");
    setMessage("");
  }

  const allConflictsResolved = conflicts.length > 0 &&
    conflicts.every((item) => resolutions[item.field] === "studio" || resolutions[item.field] === "producer");

  return <main dir="ltr" style={{ maxWidth: 900, margin: "0 auto", padding: 32 }}>
    <header>
      <small>FARM VS MONSTERS · UNIVERSAL CONTENT</small>
      <h1>Universal package import</h1>
      <nav>
        <Link href="/studio/plant-package-import">Plant packages</Link>{" · "}
        <Link href="/studio/cutout-import">Cutout monsters</Link>{" · "}
        <Link href="/fx-studio">FX Studio</Link>
      </nav>
    </header>

    <section style={{ border: "1px solid #ffffff24", borderRadius: 16, padding: 20, background: "#142b20" }}>
      <p>Imports versioned JSON manifests and data-only components. Package JavaScript and executable code are never loaded or executed.</p>
      <form onSubmit={importPackage}>
        <label>
          Package ZIP
          <input type="file" accept=".zip,application/zip" disabled={busy} onChange={(event) => updateFile(event.target.files?.[0] || null)} />
        </label>
        <label style={{ display: "block", marginTop: 12 }}>
          <input type="checkbox" checked={replace} disabled={busy || conflicts.length > 0} onChange={(event) => setReplace(event.target.checked)} />{" "}
          Replace an existing asset ID as a versioned update
        </label>
        <div style={{ display:"flex", gap:10, flexWrap:"wrap", marginTop:14 }}>
          <button type="button" disabled={busy || !file} onClick={previewPackage}>
            {busy ? "Working…" : "Preview without importing"}
          </button>
          <button type="submit" disabled={busy || !file || conflicts.length > 0}>
            {busy ? "Importing…" : "Import draft"}
          </button>
        </div>
      </form>

      {message && <p role="status" aria-live="polite">{message}</p>}

      {previewError && <section role="alert" aria-labelledby="preview-error-heading" style={{ marginTop:16, border:"1px solid #d97777aa", borderRadius:12, padding:16, background:"#321d1d" }}>
        <h2 id="preview-error-heading">Preview could not be created</h2>
        <p>{previewError.message}</p>
        <p><strong>Error code:</strong> {previewError.code}</p>
        {previewError.validation?.errors?.length > 0 && <>
          <h3>Validation errors</h3>
          <ul>{previewError.validation.errors.map((item, index) => <li key={`${item.code || "error"}-${item.path || "package"}-${index}`}>
            <strong>{item.code || "VALIDATION_ERROR"}</strong>{item.path ? ` · ${item.path}` : ""} — {item.message || "No additional details."}
          </li>)}</ul>
        </>}
        {["missing_resources","unsupported_formats","unsupported_capabilities","incompatible_versions","security_violations","correctable_errors"].map((category) => {
          const entries = previewError.validation?.[category];
          return Array.isArray(entries) && entries.length > 0 ? <div key={category}>
            <h3>{category.replaceAll("_"," ")}</h3>
            <ul>{entries.map((entry,index) => <li key={`${category}-${index}`}>{typeof entry === "string" ? entry : JSON.stringify(entry)}</li>)}</ul>
          </div> : null;
        })}
        {previewError.conflicts.length > 0 && <>
          <h3>Package conflicts</h3>
          <ul>{previewError.conflicts.map((item,index) => <li key={`${item.field || "conflict"}-${index}`}><strong>{item.field || "Unknown field"}</strong> — {item.reason || "Needs review"}</li>)}</ul>
        </>}
      </section>}

      {previewData && <section aria-labelledby="temporary-preview-heading" style={{ marginTop:20, border:"1px solid #78c99588", borderRadius:14, padding:16, background:"#10271c" }} data-preview-storage="memory-only">
        <h2 id="temporary-preview-heading">Temporary package preview — not imported</h2>
        <p>This is the incoming package view; Studio-owned field merges are not applied here. The asset is held only in the temporary in-memory preview registry for this page. No registry entry or public asset file was created.</p>
        <div style={{ display:"grid", gridTemplateColumns:"minmax(180px, 280px) minmax(0, 1fr)", gap:18, alignItems:"start" }}>
          <Image src={previewData.preview.dataUrl} alt={previewData.temporaryRegistry.assets[0].name || previewData.temporaryRegistry.assets[0].id} width={280} height={280} unoptimized style={{ width:"100%", height:"auto", objectFit:"contain", borderRadius:10, background:"#0a1710" }} />
          <div>
            <h3>{previewData.temporaryRegistry.assets[0].name}</h3>
            <p><strong>ID:</strong> {previewData.temporaryRegistry.assets[0].id}</p>
            <p><strong>Type:</strong> {previewData.temporaryRegistry.assets[0].type}</p>
            <p><strong>Components:</strong> {previewData.temporaryRegistry.assets[0].universalPackage.manifest.components.length}</p>
            <p><strong>Resources:</strong> {previewData.resources.length}</p>
            <p><strong>Capabilities:</strong> {previewData.temporaryRegistry.assets[0].universalPackage.manifest.capabilities.length}</p>
            <p><strong>Validation:</strong> {previewData.validation.valid ? "Valid" : "Invalid"}</p>
          </div>
        </div>
        <h3>Package components</h3>
        <ul>{previewData.temporaryRegistry.assets[0].universalPackage.manifest.components.map((component) => <li key={component.id}>{component.id} · {component.type}</li>)}</ul>
        <h3>Temporary resource registry</h3>
        <ul>{previewData.resources.map((resource) => <li key={resource.id}>{resource.id} · {resource.type} · {resource.format} · {resource.size} bytes · {resource.previewDataAvailable ? "preview bytes in memory" : "metadata only"}</li>)}</ul>
        <details>
          <summary>Resolved capabilities and validation report</summary>
          <pre style={{ whiteSpace:"pre-wrap", overflowWrap:"anywhere", maxHeight:260, overflow:"auto" }}>{JSON.stringify({ capabilities:previewData.capabilities, validation:previewData.validation }, null, 2)}</pre>
        </details>
        <div style={{ marginTop:16, borderTop:"1px solid #ffffff24", paddingTop:14 }}>
          <h3>Run the actual BattleScene</h3>
          <p>Build a temporary runtime payload and run this character inside the same BattleScene used by the game. The package remains in memory and is not imported.</p>
          <button type="button" disabled={busy || standaloneBusy} onClick={openStandalonePreview}>{standaloneBusy ? "Preparing BattleScene…" : "Open standalone BattleScene preview"}</button>
          {standaloneError && <p role="alert">{standaloneError}</p>}
          {standalonePreview && <div style={{ marginTop:12 }}>
            {standaloneStartup && <div role={standaloneStartup.status === "error" ? "alert" : "status"} aria-live="polite">
              <p><strong>BattleScene:</strong> {standaloneStartup.message}</p>
              {standaloneStartup.code && <p><strong>Diagnostic:</strong> {standaloneStartup.code}</p>}
              {standaloneStartup.detail && Object.keys(standaloneStartup.detail).length > 0 && <details>
                <summary>Startup details</summary>
                <pre style={{ whiteSpace:"pre-wrap", overflowWrap:"anywhere" }}>{JSON.stringify(standaloneStartup.detail, null, 2)}</pre>
              </details>}
            </div>}
            {standaloneDiagnostics.length > 0 && <ul aria-label="BattleScene diagnostics">
              {standaloneDiagnostics.map((diagnostic,index) => <li key={`${diagnostic.code || "diagnostic"}-${index}`}>
                <strong>{diagnostic.code || "STUDIO_TEST_DIAGNOSTIC"}</strong> — {diagnostic.message}
                {diagnostic.detail && Object.keys(diagnostic.detail).length > 0 && <pre style={{ whiteSpace:"pre-wrap", overflowWrap:"anywhere" }}>{JSON.stringify(diagnostic.detail, null, 2)}</pre>}
              </li>)}
            </ul>}
            <iframe
              ref={standaloneFrameRef}
              title="Standalone FarmVsMonsters BattleScene preview"
              src={"/studio-preview.html?embedded=1&previewSession=" + encodeURIComponent(standaloneSessionId)}
              onLoad={sendStandalonePayload}
              allow="autoplay"
              style={{ display:"block", width:"100%", height:520, border:"1px solid #ffffff30", borderRadius:12, background:"#09170f" }}
            />
            <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginTop:10 }}>
              {(standalonePreview.asset.type === "monster" ? ["idle","walk","run","attack","hit","death","spawn"] : ["idle","attack","hit","death","spawn"]).map((command) => <button key={command} type="button" disabled={standaloneStartup?.status !== "ready" && !(standaloneStartup?.status === "error" && command === "spawn")} onClick={() => sendStandaloneCommand(command)}>{command}</button>)}
            </div>
            <details style={{ marginTop:10 }}><summary>Observed BattleScene events ({standaloneEvents.length})</summary>
              <ol>{standaloneEvents.map((event,index) => <li key={event.event + "-" + index}>{event.event} · {JSON.stringify(event.detail || {})}</li>)}</ol>
            </details>
          </div>}
        </div>
      </section>}

      {conflicts.length > 0 && <section aria-labelledby="conflict-heading" style={{ marginTop: 20, border: "1px solid #d6a64a88", borderRadius: 12, padding: 16, background: "#392f1c" }}>
        <h2 id="conflict-heading">Review import conflicts</h2>
        <p>Nothing has been saved. For each field, compare the current Studio value with the incoming package value and choose which one to keep. The asset is checked again before your choices are applied.</p>
        <div style={{ display: "grid", gap: 14 }}>
          {conflicts.map((conflict) => <fieldset key={conflict.field} style={{ border: "1px solid #ffffff30", borderRadius: 10, padding: 12, minWidth: 0 }}>
            <legend style={{ fontWeight: 700, padding: "0 6px" }}>{conflict.field}</legend>
            <p>{conflictReason(conflict.reason)}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
              <div>
                <strong>Current Studio value</strong>
                <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 180, overflow: "auto", padding: 10, borderRadius: 8, background: "#101c17" }}>{conflict.studioValue || "(not available)"}</pre>
              </div>
              <div>
                <strong>Incoming package value</strong>
                <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 180, overflow: "auto", padding: 10, borderRadius: 8, background: "#101c17" }}>{conflict.packageValue || "(not available)"}</pre>
              </div>
            </div>
            <label style={{ display: "block", marginTop: 10 }}>
              Resolution
              <select
                value={resolutions[conflict.field] || ""}
                disabled={busy}
                onChange={(event) => setResolutions((current) => ({ ...current, [conflict.field]: event.target.value }))}
              >
                <option value="">Choose a value…</option>
                <option value="studio">Keep the current Studio value</option>
                <option value="producer">Use the incoming package value</option>
              </select>
            </label>
          </fieldset>)}
        </div>
        <button type="button" onClick={applyConflictChoices} disabled={busy || !allConflictsResolved} style={{ marginTop: 14 }}>
          {busy ? "Applying…" : "Apply choices and import"}
        </button>
      </section>}

      {result?.unknownFiles?.length > 0 && <p>Unknown/unexecutable files reported safely: {result.unknownFiles.join(", ")}</p>}
      {result?.asset && <p>Imported {result.asset.id} as {result.asset.status}; revision {result.asset.revision || 1}. Not published.</p>}
    </section>
  </main>;
}
