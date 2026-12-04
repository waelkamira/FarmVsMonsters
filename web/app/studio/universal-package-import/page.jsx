"use client";
import { useState } from "react";
import Link from "next/link";

export default function UniversalPackageImportPage() {
  const [file, setFile] = useState(null);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);

  async function importPackage(event) {
    event.preventDefault();
    if (!file) return setMessage("Choose a universal package ZIP.");
    setBusy(true); setMessage("Validating manifest, resources, components, and capabilities...");
    setResult(null);
    try {
      const form = new FormData();
      form.append("packageZip", file);
      form.append("replace", String(replace));
      const response = await fetch("/api/studio/universal-package-import", { method: "POST", credentials: "same-origin", body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Universal package import failed.");
      setResult(data);
      setMessage(data.message || "Imported.");
    } catch (error) {
      setMessage(error.message || "Universal package import failed.");
    } finally {
      setBusy(false);
    }
  }

  return <main dir="ltr" style={{ maxWidth: 900, margin: "0 auto", padding: 32 }}>
    <header><small>FARM VS MONSTERS · UNIVERSAL CONTENT</small><h1>Universal package import</h1><nav><Link href="/studio/plant-package-import">Plant packages</Link>{" · "}<Link href="/studio/cutout-import">Cutout monsters</Link>{" · "}<Link href="/fx-studio">FX Studio</Link></nav></header>
    <section style={{ border: "1px solid #ffffff24", borderRadius: 16, padding: 20, background: "#142b20" }}>
      <p>Imports versioned JSON manifests and data-only components. Package JavaScript and executable code are never loaded or executed.</p>
      <form onSubmit={importPackage}>
        <label>Package ZIP<input type="file" accept=".zip,application/zip" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
        <label><input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} /> Replace an existing asset ID as a versioned update</label>
        <button type="submit" disabled={busy || !file}>{busy ? "Validating…" : "Import draft"}</button>
      </form>
      {message && <p role="status">{message}</p>}
      {result?.unknownFiles?.length > 0 && <p>Unknown/unexecutable files reported safely: {result.unknownFiles.join(", ")}</p>}
      {result?.asset && <p>Imported {result.asset.id} as {result.asset.status}; revision {result.asset.revision || 1}. Not published.</p>}
    </section>
  </main>;
}
