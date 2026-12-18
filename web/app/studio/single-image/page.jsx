"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import StudioAssetThumbnail from "../../components/StudioAssetThumbnail.jsx";
import AtlasAnimationPreview from "../../fx-studio/AtlasImportAnimationPreview.jsx";
import FxProjectileLibrary from "../../fx-studio/FxProjectileLibrary.jsx";
import UnifiedMonsterCombatEditor from "../../fx-studio/UnifiedMonsterCombatEditor.jsx";
import { mergeAtlasWorkspaceCombatSettings } from "../../fx-studio/atlasWorkspaceCombatSettings.mjs";
import { sortStudioAssetsByLibraryOrder } from "../../../game/studio/studioAssetOrdering.mjs";
import { getAtlasAudioStates } from "../../../game/studio/atlasAudioCues.mjs";
import "../studio.css";
import "../../fx-studio/fx-studio.css";
import "../../fx-studio/fx-studio-additions.css";
import "./single-image.css";

async function studioRequest(body) {
  const response = await fetch("/api/studio/assets", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "تعذر حفظ إعدادات الشخصية.");
    error.code = result.code;
    throw error;
  }
  return result;
}

function AtlasImportedMonsterEditor({ asset, assets, onSaved, readOnly }) {
  const [workspaceOverrides, setWorkspaceOverrides] = useState(null);
  const activeWorkspaceOverrides = workspaceOverrides?.assetId === asset.id ? workspaceOverrides : null;
  const savedCombatSettings = {
    behavior: asset.combat?.mode || "melee",
    hp: asset.combat?.hp ?? 150,
    energyCost: asset.combat?.energyCost ?? 60,
    damage: asset.combat?.damage ?? 30,
    cooldownMs: asset.combat?.cooldownMs ?? 1800,
    range: asset.combat?.range ?? 500,
    energyAmount: asset.combat?.energyAmount ?? 15,
    energyIntervalMs: asset.combat?.energyIntervalMs ?? 12000,
    statusEffectId: asset.combat?.statusEffectId || ""
  };
  const displayName = activeWorkspaceOverrides?.name ?? (asset.name || asset.id);
  const scalePercent = activeWorkspaceOverrides?.scalePercent ?? Math.max(100, Math.min(1000, Number(asset.combat?.sizePercent) || 100));
  const combatSettings = activeWorkspaceOverrides?.combatSettings ?? savedCombatSettings;
  const setDisplayName = (value) => setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: asset.id, name: value }));
  const setScalePercent = (value) => setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: asset.id, scalePercent: value }));
  const setCombatSettings = (value) => setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: asset.id, combatSettings: value }));
  const [audioFiles, setAudioFiles] = useState(() => Array.isArray(asset.atlasAudio) ? asset.atlasAudio : []);
  useEffect(() => {
    // The audio cue list is a local editable mirror of the canonical saved asset.
    // Refresh it when another shared editor publishes a new asset revision.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAudioFiles(Array.isArray(asset.atlasAudio) ? asset.atlasAudio : []);
  }, [asset.id, asset.revision, asset.atlasAudio]);
  const [busyAction, setBusyAction] = useState("");
  const [message, setMessage] = useState("");
  const [audioState, setAudioState] = useState("walk");
  const [replaceAudioId, setReplaceAudioId] = useState("");


  async function saveWorkspaceSettings() {
    setBusyAction("workspace"); setMessage("");
    try {
      const result = await studioRequest({
        id: asset.id,
        operation: "set-monster-workspace-settings",
        expectedRevision: asset.revision || 1,
        settings: { name: asset.name || asset.id, scale: scalePercent / 100, combatSettings: mergeAtlasWorkspaceCombatSettings(combatSettings, asset.combat || {}) }
      });
      await onSaved(asset.id);
      setWorkspaceOverrides((current) => {
        if (!current || current.assetId !== asset.id) return current;
        const next = { ...current };
        delete next.scalePercent;
        delete next.combatSettings;
        return Object.keys(next).length > 1 ? next : null;
      });
      setMessage(result.message || "تم حفظ إعدادات الوحش.");
    } catch (error) { setMessage(error.message); }
    finally { setBusyAction(""); }
  }

  async function saveWorkspaceIdentity() {
    if (!displayName.trim() || displayName.trim() === (asset.name || asset.id)) return;
    setBusyAction("identity"); setMessage("");
    try {
      const result = await studioRequest({
        id: asset.id,
        operation: "set-asset-name",
        expectedRevision: asset.revision || 1,
        name: displayName.trim()
      });
      await onSaved(asset.id);
      setWorkspaceOverrides((current) => {
        if (!current || current.assetId !== asset.id) return current;
        const next = { ...current };
        delete next.name;
        return Object.keys(next).length > 1 ? next : null;
      });
      setMessage(result.message || "تم حفظ اسم الوحش.");
    } catch (error) { setMessage(error.message); }
    finally { setBusyAction(""); }
  }

  async function manageAudioFile(file, operation, assetId = "") {
    if (!file && operation !== "remove") return;
    setBusyAction("audio"); setMessage("");
    try {
      const form = new FormData();
      form.set("id", asset.id);
      form.set("expectedRevision", String(asset.revision || 1));
      form.set("atlasAudioOperation", operation);
      if (assetId) form.set("assetId", assetId);
      if (operation !== "remove") {
        form.set("file", file);
        form.set("state", audioState);
      }
      const response = await fetch("/api/studio/assets", { method: "POST", credentials: "same-origin", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "تعذرت إدارة ملف الصوت.");
      await onSaved(asset.id);
      setReplaceAudioId("");
      setMessage(result.message || "تم تحديث ملفات الصوت.");
    } catch (error) { setMessage(error.message); }
    finally { setBusyAction(""); }
  }

  const audioManagement = <section className="fx-atlas-audio-management" aria-label="إدارة ملفات صوت الوحش">
    <strong>إضافة واستبدال ملفات الصوت</strong>
    <label>الحركة المرتبطة
      <select value={audioState} onChange={(event) => setAudioState(event.target.value)} disabled={readOnly || Boolean(busyAction)}>
        {getAtlasAudioStates("monster").map((state) => <option key={state} value={state}>{state}</option>)}
      </select>
    </label>
    <label>استبدال ملف موجود (اختياري)
      <select value={replaceAudioId} onChange={(event) => { const selected = audioFiles.find((entry) => entry.assetId === event.target.value); setReplaceAudioId(event.target.value); if (selected?.state) setAudioState(selected.state); }} disabled={readOnly || Boolean(busyAction)}>
        <option value="">إضافة ملف جديد</option>
        {audioFiles.map((entry) => <option key={entry.assetId} value={entry.assetId}>{entry.name || entry.filename || entry.assetId}</option>)}
      </select>
    </label>
    <label>ملف الصوت
      <input type="file" accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4" disabled={readOnly || Boolean(busyAction)} onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void manageAudioFile(file, replaceAudioId ? "replace" : "add", replaceAudioId);
        event.target.value = "";
      }} />
    </label>
    <p className="fx-help">الصيغ المدعومة MP3 وWAV وOGG وM4A، بحد أقصى 8 MB لكل ملف.</p>
  </section>;

  async function changeAudioFiles(update) {
    const next = typeof update === "function" ? update(audioFiles) : update;
    const normalized = Array.isArray(next) ? next : [];
    setAudioFiles(normalized); setMessage(""); setBusyAction("audio");
    try {
      const result = await studioRequest({
        id: asset.id,
        operation: "set-atlas-audio-cues",
        expectedRevision: asset.revision || 1,
        audioCues: normalized.filter(entry => entry.assetId).map(entry => ({
          assetId: entry.assetId, state: entry.state,
          frameIndex: entry.frameIndex == null ? null : Number(entry.frameIndex),
          atMs: Number(entry.atMs ?? 0), loop: entry.loop === true,
          volume: entry.volume, rate: entry.rate, weight: entry.weight,
          probability: entry.probability, priority: entry.priority,
          cooldownMs: entry.cooldownMs, durationMs: entry.durationMs, group: entry.group
        }))
      });
      await onSaved(asset.id); setMessage(result.message || "تم حفظ إعدادات الصوت.");
    } catch (error) {
      setAudioFiles(Array.isArray(asset.atlasAudio) ? asset.atlasAudio : []);
      setMessage(error.message || "تعذر حفظ إعدادات الصوت.");
    } finally { setBusyAction(""); }
  }

  const identityChanged = displayName.trim() !== (asset.name || asset.id);
  const workspaceSettingsChanged = scalePercent !== Math.max(100, Math.min(1000, Number(asset.combat?.sizePercent) || 100))
    || JSON.stringify(combatSettings) !== JSON.stringify(savedCombatSettings);

  const identityFields = <section className="fx-atlas-identity-fields" aria-label="هوية الشخصية">
    <label>نوع الشخصية
      <select value="monster" disabled aria-label="نوع الشخصية"><option value="monster">وحش</option></select>
    </label>
    <label>اسم الشخصية
      <input type="text" dir="auto" lang="ar" inputMode="text" autoComplete="off" spellCheck={false} maxLength={80} value={displayName} disabled={readOnly || Boolean(busyAction)} onChange={event => setDisplayName(event.target.value)} />
    </label>
    <button type="button" className="fx-atlas-import-save" disabled={readOnly || Boolean(busyAction) || !displayName.trim() || !identityChanged} onClick={saveWorkspaceIdentity}>
      {busyAction === "identity" ? "جارٍ حفظ الاسم…" : "حفظ اسم الشخصية"}
    </button>
  </section>;

  const characterCombatSettings = {
    type: "monster",
    value: combatSettings,
    onChange: setCombatSettings,
    projectileEditorManaged: true,
    disabled: readOnly || Boolean(busyAction),
    onSave: saveWorkspaceSettings,
    saving: busyAction === "workspace"
  };

  const belowFrameLibrary = <details id="atlas-projectile-link" className="fx-atlas-dashboard-accordion fx-atlas-dashboard-card">
    <summary><span><small>إعدادات الهجوم</small><strong>ربط قذيفة بالشخصية</strong></span></summary>
    <section className="fx-panel fx-atlas-character-loadout fx-atlas-dashboard-card fx-atlas-dashboard-projectile" aria-label="ربط قذيفة بالشخصية">
      <p className="fx-help">القذائف مكتبة مشتركة؛ ربطها بالوحش لا ينشئ نسخة إضافية منها. إعدادات الهجوم والمدى والتوقيت تُحرر في المحرك الموحد أدناه.</p>
      <FxProjectileLibrary key={asset.id + ":" + (asset.revision || 1) + ":projectiles"} asset={asset} onSaved={() => onSaved(asset.id)} disabled={readOnly || Boolean(busyAction)} />
      <UnifiedMonsterCombatEditor key={asset.id + ":" + (asset.revision || 1) + ":combat"} asset={asset} assets={assets} onSaved={onSaved} disabled={readOnly || Boolean(busyAction)} />
    </section>
  </details>;

  return <div className="fx-atlas-monster-editor">
    <details open>
      <summary>معاينة الإطارات والأنيميشن</summary>
      <AtlasAnimationPreview
      key={asset.id + ":" + (asset.revision || 1) + ":atlas"}
      asset={asset}
      onSaved={onSaved}
      audioFiles={audioFiles}
      onAudioFilesChange={changeAudioFiles}
      gameScalePercent={scalePercent}
      onGameScaleChange={setScalePercent}
      onSaveGameScale={saveWorkspaceSettings}
      characterCombatSettings={characterCombatSettings}
      identityFields={identityFields}
      workspaceDisabled={readOnly || Boolean(busyAction)}
      audioManagement={audioManagement}
      onRemoveAudioFile={(audioId) => { if (window.confirm("سيتم حذف ملف الصوت المملوك وفصله عن الوحش. هل تريد المتابعة؟")) void manageAudioFile(null, "remove", audioId); }}
      audioManagementBusy={busyAction === "audio"}
      belowFrameLibrary={belowFrameLibrary}
      />
    </details>
    {busyAction === "audio" && <p className="fx-help" role="status">جارٍ حفظ إعدادات الصوت…</p>}
    {message && <p className="fx-global-message" role="status" aria-live="polite">{message}</p>}
  </div>;
}

export default function SingleImageStudioPage() {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [storage, setStorage] = useState("");
  const [token, setToken] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [assets, setAssets] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async (preferredId = "") => {
    const response = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تحميل مكتبة Studio.");
    const allAssets = data.assets || [];
    setAssets(allAssets);
    setSelectedId(current => {
      const next = preferredId || current;
      if (next && allAssets.some(asset => asset.id === next && asset.type === "monster" && asset.status !== "archived")) return next;
      return current && allAssets.some(asset => asset.id === current && asset.type === "monster" && asset.status !== "archived")
        ? current : (allAssets.find(asset => asset.type === "monster" && asset.status !== "archived")?.id || "");
    });
    return allAssets;
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const response = await fetch("/api/studio/session", { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) return;
        const session = await response.json();
        if (!active) return;
        setStorage(session.storage || "");
        setAuthenticated(true);
        await refresh(new URLSearchParams(window.location.search).get("asset") || "");
      } catch (error) {
        if (active) setMessage(error.message || "تعذر تحميل Studio.");
      } finally { if (active) setChecking(false); }
    }
    checkSession();
    return () => { active = false; };
  }, [refresh]);

  const monsters = useMemo(() => sortStudioAssetsByLibraryOrder(assets.filter(asset => asset.type === "monster" && asset.status !== "archived")), [assets]);
  const filtered = useMemo(() => monsters.filter(asset => ((asset.name || "") + " " + asset.id).toLowerCase().includes(search.toLowerCase())), [monsters, search]);
  const selected = monsters.find(asset => asset.id === selectedId) || null;
  const isAtlasMonster = Boolean(selected?.atlasFormat && Array.isArray(selected.atlasFrames) && selected.atlasAnimations);

  async function login(event) {
    event.preventDefault(); setLoginBusy(true); setMessage("");
    try {
      const response = await fetch("/api/studio/session", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ token }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "تعذر تسجيل الدخول.");
      setStorage(result.storage || ""); setAuthenticated(true); setToken("");
      await refresh(new URLSearchParams(window.location.search).get("asset") || "");
    } catch (error) { setMessage(error.message || "تعذر تسجيل الدخول."); }
    finally { setLoginBusy(false); }
  }

  if (checking) return <main className="fx-standalone fx-atlas-import-page" dir="rtl"><p>جارٍ التحقق من جلسة Studio…</p></main>;

  if (!authenticated) return <main className="fx-standalone fx-atlas-import-page" dir="rtl">
    <header className="fx-standalone-head"><div><small>FARM VS MONSTERS · STUDIO / MONSTER EDITOR</small><h1>تحرير الوحوش</h1><p>محرر Atlas الموحد — نفس بنية الاستيراد، مع تحميل بيانات الوحش المحفوظة.</p></div></header>
    <form className="fx-login" onSubmit={login}><h2>تسجيل الدخول</h2><label>رمز Studio<input type="password" autoComplete="current-password" value={token} onChange={event => setToken(event.target.value)} required /></label><button type="submit" disabled={loginBusy}>{loginBusy ? "جارٍ الدخول…" : "دخول إلى Studio"}</button>{message && <p role="alert">{message}</p>}</form>
  </main>;

  return <main className="fx-standalone fx-atlas-import-page fx-atlas-monster-page" dir="rtl">
    <header className="fx-standalone-head">
      <div><small>FARM VS MONSTERS · STUDIO / UNIFIED ATLAS EDITOR</small><h1>تحرير الوحوش</h1><p>مسار تحرير واحد: الهوية، الإطارات والحركات، الحجم، إعدادات القتال، الأصوات، القذائف وسلوك المعركة.</p></div>
      <nav><Link href="/studio">الاستديو الرئيسي ↗</Link><Link href="/studio/atlas-import">استيراد شخصية جديدة عبر Atlas ↗</Link></nav>
    </header>
    <div className="fx-atlas-monster-layout">
      <aside className="fx-atlas-monster-library">
        <div className="fx-panel-heading"><div><small>STUDIO LIBRARY</small><h2>مكتبة الوحوش</h2></div><b>{monsters.length}</b></div>
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="ابحث عن وحش…" aria-label="البحث في مكتبة الوحوش" />
        <div className="fx-atlas-monster-list">
          {filtered.map(asset => <button type="button" key={asset.id} className={selectedId === asset.id ? "is-selected" : ""} onClick={() => setSelectedId(asset.id)}>
            <StudioAssetThumbnail asset={asset} src={asset.previewUrl || asset.path} fallbackSrc={asset.previewUrl && asset.previewUrl !== asset.path ? asset.path : ""} alt="" decorative className="single-library-thumb" />
            <span><b>{asset.name || asset.id}</b><small>{asset.id}</small></span>
            <em>{asset.status === "published" ? "منشور" : asset.status === "testing" ? "اختبار" : "مسودة"}</em>
          </button>)}
          {!filtered.length && <p className="fx-help">لا توجد وحوش مطابقة للبحث.</p>}
        </div>
      </aside>
      <section className="fx-atlas-monster-workspace">
        {selected
          ? isAtlasMonster
            ? <AtlasImportedMonsterEditor key={selected.id + ":" + (selected.revision || 1)} asset={selected} assets={assets} onSaved={refresh} readOnly={storage === "github"} />
            : <section className="fx-panel"><h2>هذا الوحش لا يحتوي بيانات Atlas</h2><p className="fx-help">لا توجد واجهة تحرير ثانية. استورد نسخة Atlas جديدة من المسار الموحد، ثم افتحها هنا لتحرير جميع خصائصها.</p><Link href="/studio/atlas-import">الانتقال إلى استيراد Atlas ↗</Link></section>
          : <section className="fx-panel"><h2>لا توجد وحوش في المكتبة</h2><p className="fx-help">ابدأ باستيراد وحش عبر Atlas؛ سيظهر تلقائياً هنا بعد حفظه.</p><Link href="/studio/atlas-import">استيراد وحش عبر Atlas ↗</Link></section>}
        {message && <p className="fx-global-message" role="status">{message}</p>}
      </section>
    </div>
  </main>;
}
