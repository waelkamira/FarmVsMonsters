"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AtlasImportPanel from "../../fx-studio/AtlasImportPanel.jsx";
import "../studio.css";
import "../../fx-studio/fx-studio.css";
import "../../fx-studio/fx-studio-additions.css";
import "./atlas-import-legacy.css";

export default function AtlasImportPage() {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [token, setToken] = useState("");
  const [assets, setAssets] = useState([]);
  const [assetsReady, setAssetsReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refreshAssets = useCallback(async () => {
    const response = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تحميل سجل الأصول.");
    setAssets(data.assets || []);
    setAssetsReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const response = await fetch("/api/studio/session", { cache: "no-store", credentials: "same-origin" });
        if (response.status === 401) return;
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر التحقق من جلسة Studio.");
        if (!active) return;
        setAuthenticated(true);
        try {
          await refreshAssets();
        } catch (error) {
          if (active) setMessage(error.message || "تعذر تحميل سجل الأصول.");
        }
      } catch (error) {
        if (active) setMessage(error.message || "تعذر التحقق من جلسة Studio.");
      } finally {
        if (active) setChecking(false);
      }
    }
    checkSession();
    return () => { active = false; };
  }, [refreshAssets]);

  async function connect(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/studio/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ token })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "فشل تسجيل الدخول.");
      setAuthenticated(true);
      setToken("");
      await refreshAssets();
    } catch (error) {
      setMessage(error.message || "تعذر تحميل سجل الأصول.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      const response = await fetch("/api/studio/session", { method: "DELETE", credentials: "same-origin" });
      if (!response.ok) throw new Error("تعذر إنهاء جلسة Studio.");
      setAuthenticated(false);
      setAssets([]);
      setAssetsReady(false);
      setMessage("تم تسجيل الخروج.");
    } catch (error) {
      setMessage(error.message || "تعذر تسجيل الخروج.");
    } finally {
      setBusy(false);
    }
  }

  if (checking) return <main className="fx-standalone fx-atlas-import-page" dir="rtl"><p>جارٍ التحقق من جلسة Studio…</p></main>;

  if (!authenticated) return <main className="fx-standalone fx-atlas-import-page" dir="rtl">
    <header className="fx-standalone-head">
      <div><small>FARM VS MONSTERS · STUDIO / ASSET IMPORT</small><h1>استيراد Atlas</h1><p>إضافة أطالس النباتات والوحوش إلى مكتبة أصول الاستديو.</p></div>
      <nav><Link href="/fx-studio">FX Studio ↗</Link><Link href="/studio">الاستديو الرئيسي ↗</Link></nav>
    </header>
    <form className="fx-login" onSubmit={connect}>
      <h2>تسجيل الدخول</h2>
      <p>استخدم رمز الدخول نفسه الخاص بـ Studio لاستيراد الأصول.</p>
      <label>رمز الدخول<input type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="current-password" required /></label>
      <button disabled={busy}>{busy ? "جارٍ الدخول…" : "دخول إلى Studio"}</button>
      {message && <p role="alert">{message}</p>}
    </form>
  </main>;

  return <main className="fx-standalone fx-atlas-import-page" dir="rtl">
    <header className="fx-standalone-head">
      <div><small>FARM VS MONSTERS · STUDIO / ASSET IMPORT</small><h1>استيراد Atlas</h1><p>استيراد فردي أو جماعي إلى مكتبة الاستديو، مع معاينة الحركات وحفظ ملفات Atlas الأصلية.</p></div>
      <nav>
        <Link href="/fx-studio">FX Studio ↗</Link>
        <Link href="/studio">الاستديو الرئيسي ↗</Link>
        <button type="button" onClick={logout} disabled={busy}>تسجيل الخروج</button>
      </nav>
    </header>
    {!assetsReady
      ? <section className="fx-panel" role="status">
          <p>{message || "جارٍ تحميل سجل الأصول…"}</p>
          <button type="button" onClick={() => refreshAssets().catch((error) => setMessage(error.message || "تعذر تحميل سجل الأصول."))} disabled={busy}>إعادة المحاولة</button>
        </section>
      : <AtlasImportPanel assets={assets} busy={busy} onImported={refreshAssets} />}
    {message && assetsReady && <p className="fx-global-message" role="status" aria-live="polite">{message}</p>}
  </main>;
}
