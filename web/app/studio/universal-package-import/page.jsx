"use client";
import { useState } from "react";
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

  async function sendImport(applyResolutions = false) {
    if (!file) {
      setMessage("Choose a universal package ZIP.");
      return;
    }
    if (applyResolutions && (!conflictFingerprint || conflicts.length === 0 || conflicts.some((item) => !resolutions[item.field]))) {
      setMessage("Choose which value to keep for every conflict before applying the import.");
      return;
    }

    setBusy(true);
    setMessage(applyResolutions
      ? "Rechecking the asset and applying your conflict choices..."
      : "Validating manifest, resources, components, and capabilities...");
    setResult(null);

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
    setFile(nextFile);
    setResult(null);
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
        <button type="submit" disabled={busy || !file || conflicts.length > 0}>
          {busy ? "Validating…" : "Import draft"}
        </button>
      </form>

      {message && <p role="status" aria-live="polite">{message}</p>}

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
