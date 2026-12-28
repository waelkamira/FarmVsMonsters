"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import StudioAssetThumbnail from "../../components/StudioAssetThumbnail.jsx";
import AtlasAnimationPreview from "../../fx-studio/AtlasImportAnimationPreview.jsx";
import AtlasAudioFileManagement from "../../fx-studio/AtlasAudioFileManagement.jsx";
import FxProjectileLibrary from "../../fx-studio/FxProjectileLibrary.jsx";
import UnifiedMonsterCombatEditor from "../../fx-studio/UnifiedMonsterCombatEditor.jsx";
import { getAtlasWorkspaceCombatSettings, mergeAtlasWorkspaceCombatSettings, normalizeAtlasWorkspaceScalePercent } from "../../fx-studio/atlasWorkspaceCombatSettings.mjs";
import { sortStudioAssetsByLibraryOrder } from "../../../game/studio/studioAssetOrdering.mjs";
import "../studio.css";
import "../../fx-studio/fx-studio.css";
import "../../fx-studio/fx-studio-additions.css";
import "./single-image.css";
// Reuse the exact Atlas Import range-card layout in the saved-character editor.
import "../atlas-import/atlas-import-legacy.css";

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

function AtlasImportedCharacterEditor({ asset, assets, onSaved, readOnly }) {
  const [workspaceOverrides, setWorkspaceOverrides] = useState(null);
  const activeWorkspaceOverrides = workspaceOverrides?.assetId === asset.id ? workspaceOverrides : null;
  const savedCombatSettings = getAtlasWorkspaceCombatSettings(asset);
  const displayName = activeWorkspaceOverrides?.name ?? (asset.name || asset.id);
  const scalePercent = normalizeAtlasWorkspaceScalePercent(activeWorkspaceOverrides?.scalePercent ?? asset.combat?.sizePercent);
  const combatSettings = activeWorkspaceOverrides?.combatSettings ?? savedCombatSettings;
  const setDisplayName = (value) => setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: asset.id, name: value }));
  const setScalePercent = (value) => setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: asset.id, scalePercent: value }));
  const setCombatSettings = (value) => setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: asset.id, combatSettings: value }));
  const [audioFiles, setAudioFiles] = useState(() => Array.isArray(asset.atlasAudio) ? asset.atlasAudio : []);
  const [draftAtlas, setDraftAtlas] = useState({});
  const [unifiedCombatProfile, setUnifiedCombatProfile] = useState(null);
  const [projectileDraft, setProjectileDraft] = useState(null);
  useEffect(() => {
    // The audio cue list is a local editable mirror of the canonical saved asset.
    // Refresh it when another shared editor publishes a new asset revision.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAudioFiles(Array.isArray(asset.atlasAudio) ? asset.atlasAudio : []);
  }, [asset.id, asset.revision, asset.atlasAudio]);
  const [busyAction, setBusyAction] = useState("");
  const [message, setMessage] = useState("");


  async function saveAllCharacterSettings() {
    if (readOnly || busyAction) return;
    setBusyAction("workspace"); setMessage("");
    const name = String(displayName || "").trim();
    if (!name || name.length > 80) { setMessage("اسم الشخصية مطلوب ويجب ألا يتجاوز 80 حرفاً."); setBusyAction(""); return; }
    try {
      let latest = asset;
      async function patch(operation) {
        const result = await studioRequest({ id: asset.id, expectedRevision: latest.revision || 1, ...operation });
        if (result.asset) latest = result.asset;
      }
      if (projectileDraft?.fxProfile?.profile && projectileDraft?.projectileCombat) {
        await patch({
          operation: "set-projectile-loadout",
          profile: projectileDraft.fxProfile.profile,
          effects: projectileDraft.effects || [],
          combat: projectileDraft.projectileCombat
        });
      }
      const mergedCombatSettings = mergeAtlasWorkspaceCombatSettings(combatSettings, latest.combat || {});
      if (asset.type === "monster") {
        await patch({
          operation: "set-monster-workspace-settings",
          settings: { name, scale: scalePercent / 100, combatSettings: mergedCombatSettings }
        });
      } else {
        await patch({ operation: "set-character-combat-settings", settings: mergedCombatSettings });
        await patch({ operation: "set-character-scale", scale: scalePercent / 100 });
        if (name !== (latest.name || asset.id)) await patch({ operation: "set-asset-name", name });
      }
      if (draftAtlas.atlasAnimations || Object.hasOwn(draftAtlas, "atlasCombat")) {
        await patch({
          operation: "set-atlas-data",
          atlasAnimations: draftAtlas.atlasAnimations || latest.atlasAnimations || {},
          atlasCombat: Object.hasOwn(draftAtlas, "atlasCombat") ? draftAtlas.atlasCombat : (latest.atlasCombat ?? null)
        });
      }
      if (typeof draftAtlas.flipX === "boolean" && draftAtlas.flipX !== Boolean(latest.flipX)) {
        await patch({ operation: "set-facing-direction", flipX: draftAtlas.flipX });
      }
      await patch({
        operation: "set-atlas-audio-cues",
        audioCues: audioFiles.filter(entry => entry.assetId).map(entry => ({
          assetId: entry.assetId, state: entry.state,
          frameIndex: entry.frameIndex == null ? null : Number(entry.frameIndex),
          atMs: Number(entry.atMs ?? 0), loop: entry.loop === true,
          volume: entry.volume, rate: entry.rate, weight: entry.weight,
          probability: entry.probability, priority: entry.priority,
          cooldownMs: entry.cooldownMs, durationMs: entry.durationMs, group: entry.group
        }))
      });
      if (unifiedCombatProfile) await patch({ operation: "set-authoring-profile", profileType: "unifiedMonsterCombat", profile: unifiedCombatProfile });
      await onSaved(asset.id);
      setWorkspaceOverrides(null);
      setDraftAtlas({});
      setUnifiedCombatProfile(null);
      setProjectileDraft(null);
      setMessage(asset.type === "plant" ? "تم حفظ جميع إعدادات النبتة بنجاح." : "تم حفظ جميع إعدادات الوحش بنجاح.");
    } catch (error) {
      setMessage(error.message || "توقف الحفظ أثناء تنفيذ الخطوات؛ قد تكون بعض الإعدادات حُفظت بالفعل. بقيت المسودة كما هي لإكمال الحفظ.");
    } finally { setBusyAction(""); }
  }

  async function manageAudioFile(file, operation, assetId = "", selectedAudioState = "walk") {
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
        form.set("state", selectedAudioState);
      }
      const response = await fetch("/api/studio/assets", { method: "POST", credentials: "same-origin", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "تعذرت إدارة ملف الصوت.");
      await onSaved(asset.id);
      setMessage(result.message || "تم تحديث ملفات الصوت.");
    } catch (error) { setMessage(error.message); }
    finally { setBusyAction(""); }
  }

  const audioManagement = <AtlasAudioFileManagement
    key={asset.id + ":audio-files"}
    assetType={asset.type}
    audioFiles={audioFiles}
    disabled={readOnly}
    busy={Boolean(busyAction)}
    onManage={manageAudioFile}
  />;

  function changeAudioFiles(update) {
    const next = typeof update === "function" ? update(audioFiles) : update;
    setAudioFiles(Array.isArray(next) ? next : []);
    setMessage("تم تحديث مواضع الأصوات في المسودة. ستُحفظ مع بقية إعدادات الشخصية.");
  }

  const isPlant = asset.type === "plant";
  const characterLabel = isPlant ? "النبتة" : "الوحش";
  const identityFields = <section className="fx-atlas-identity-fields" aria-label="هوية الشخصية">
    <label>نوع الشخصية
      <select value={asset.type} disabled aria-label="نوع الشخصية"><option value="plant">نبتة</option><option value="monster">وحش</option></select>
    </label>
    <label>اسم {characterLabel}
      <input type="text" dir="auto" lang="ar" inputMode="text" autoComplete="off" spellCheck={false} maxLength={80} value={displayName} disabled={readOnly || Boolean(busyAction)} onChange={event => setDisplayName(event.target.value)} />
    </label>
    <small className="fx-help">يُحفظ الاسم مع بقية إعدادات الشخصية من الزر الموحد أسفل الصفحة.</small>
  </section>;

  const characterCombatSettings = {
    type: asset.type,
    value: combatSettings,
    onChange: setCombatSettings,
    projectileEditorManaged: true,
    disabled: readOnly || Boolean(busyAction),
    onSave: undefined,
    saving: busyAction === "workspace"
  };

  const belowFrameLibrary = <details id="atlas-projectile-link" className="fx-atlas-dashboard-accordion fx-atlas-dashboard-card" open>
    <summary><span><small>إعدادات الهجوم</small><strong>ربط قذيفة بالشخصية</strong></span></summary>
    <section className="fx-panel fx-atlas-character-loadout fx-atlas-dashboard-card fx-atlas-dashboard-projectile" aria-label="ربط قذيفة بالشخصية">
      <p className="fx-help">{isPlant ? "القذائف هنا من مكتبة قذائف النباتات، وتُحفظ إعدادات مسارها ومكان خروجها مع النبتة." : "القذائف مكتبة مشتركة؛ ربطها بالوحش لا ينشئ نسخة إضافية منها. إعدادات الهجوم والمدى والتوقيت تُحرر في المحرك الموحد أدناه."}</p>
      <FxProjectileLibrary key={asset.id + ":" + (asset.revision || 1) + ":projectiles"} asset={asset} draftMode onDraftChange={setProjectileDraft} disabled={readOnly || Boolean(busyAction)} />
      {asset.type === "monster" && <UnifiedMonsterCombatEditor key={asset.id + ":" + (asset.revision || 1) + ":combat"} asset={asset} assets={assets} draftMode onDraftChange={setUnifiedCombatProfile} disabled={readOnly || Boolean(busyAction)} />}
    </section>
  </details>;

  return <div className="fx-atlas-monster-editor">
    <details open>
      <summary>معاينة الإطارات والأنيميشن</summary>
      <AtlasAnimationPreview
      key={asset.id + ":" + (asset.revision || 1) + ":atlas"}
      asset={asset}
      onSaved={onSaved}
      deferSave
      onDraftChange={setDraftAtlas}
      audioFiles={audioFiles}
      onAudioFilesChange={changeAudioFiles}
      gameScalePercent={scalePercent}
      onGameScaleChange={setScalePercent}
      onSaveGameScale={undefined}
      characterCombatSettings={characterCombatSettings}
      identityFields={identityFields}
      workspaceDisabled={readOnly || Boolean(busyAction)}
      audioManagement={audioManagement}
      onRemoveAudioFile={(audioId) => { if (window.confirm("سيتم حذف ملف الصوت المملوك وفصله عن هذه الشخصية. هل تريد المتابعة؟")) void manageAudioFile(null, "remove", audioId); }}
      audioManagementBusy={busyAction === "audio"}
      belowFrameLibrary={belowFrameLibrary}
      />
    </details>
    <div className="fx-atlas-save-row fx-atlas-character-save-all"><span>زر واحد يحفظ الاسم والحجم والحركات والقتال والمدى والأصوات والقذائف.</span><button type="button" className="fx-atlas-import-save" disabled={readOnly || Boolean(busyAction) || !displayName.trim()} onClick={saveAllCharacterSettings}>{busyAction === "workspace" ? "جارٍ حفظ جميع الإعدادات…" : isPlant ? "✓ حفظ جميع إعدادات النبتة" : "✓ حفظ جميع إعدادات الوحش"}</button></div>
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
  const [activeType, setActiveType] = useState("monster");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async (preferredId = "") => {
    const response = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تحميل مكتبة Studio.");
    const allAssets = data.assets || [];
    setAssets(allAssets);
    const preferred = allAssets.find(asset => asset.id === preferredId && ["plant", "monster"].includes(asset.type) && asset.status !== "archived");
    const firstAvailable = preferred || allAssets.find(asset => asset.type === "monster" && asset.status !== "archived") || allAssets.find(asset => asset.type === "plant" && asset.status !== "archived");
    if (firstAvailable) {
      setActiveType(firstAvailable.type);
      setSelectedId(firstAvailable.id);
    } else {
      setSelectedId("");
    }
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

  const characters = useMemo(() => sortStudioAssetsByLibraryOrder(assets.filter(asset => asset.type === activeType && asset.status !== "archived")), [assets, activeType]);
  const filtered = useMemo(() => characters.filter(asset => ((asset.name || "") + " " + asset.id).toLowerCase().includes(search.toLowerCase())), [characters, search]);
  const selected = characters.find(asset => asset.id === selectedId) || null;
  const isAtlasCharacter = Boolean(selected?.atlasFormat && Array.isArray(selected.atlasFrames) && selected.atlasAnimations);
  const activeTypeLabel = activeType === "plant" ? "النباتات" : "الوحوش";
  function selectCharacterType(nextType) {
    setActiveType(nextType);
    const first = sortStudioAssetsByLibraryOrder(assets.filter(asset => asset.type === nextType && asset.status !== "archived"))[0];
    setSelectedId(first?.id || "");
    setSearch("");
  }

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
    <header className="fx-standalone-head"><div><small>FARM VS MONSTERS · STUDIO / CHARACTER EDITOR</small><h1>تحرير النباتات والوحوش</h1><p>محرر Atlas موحد؛ اختر نوع الشخصية ثم حرّر إعداداتها دون إنشاء محرر منفصل.</p></div></header>
    <form className="fx-login" onSubmit={login}><h2>تسجيل الدخول</h2><label>رمز Studio<input type="password" autoComplete="current-password" value={token} onChange={event => setToken(event.target.value)} required /></label><button type="submit" disabled={loginBusy}>{loginBusy ? "جارٍ الدخول…" : "دخول إلى Studio"}</button>{message && <p role="alert">{message}</p>}</form>
  </main>;

  return <main className="fx-standalone fx-atlas-import-page fx-atlas-monster-page" dir="rtl">
    <header className="fx-standalone-head">
      <div><small>FARM VS MONSTERS · STUDIO / UNIFIED ATLAS EDITOR</small><h1>تحرير النباتات والوحوش</h1><p>مسار تحرير واحد: الهوية، الإطارات والحركات، الحجم، إعدادات القتال، الأصوات والقذائف. تتغير أقسام القتال بحسب نوع الأصل.</p></div>
      <nav><Link href="/studio">الاستديو الرئيسي ↗</Link><Link href="/studio/atlas-import">استيراد شخصية جديدة عبر Atlas ↗</Link></nav>
    </header>
    <div className="fx-atlas-monster-layout">
      <aside className="fx-atlas-monster-library">
        <div className="fx-panel-heading"><div><small>STUDIO LIBRARY</small><h2>مكتبة {activeTypeLabel}</h2></div><b>{characters.length}</b></div>
        <div className="fx-atlas-character-type-switch" style={{display:"flex",gap:8,marginBottom:12}}>
          <button type="button" aria-pressed={activeType === "plant"} onClick={() => selectCharacterType("plant")}>🌱 النباتات</button>
          <button type="button" aria-pressed={activeType === "monster"} onClick={() => selectCharacterType("monster")}>👾 الوحوش</button>
        </div>
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={activeType === "plant" ? "ابحث عن نبتة…" : "ابحث عن وحش…"} aria-label={activeType === "plant" ? "البحث في مكتبة النباتات" : "البحث في مكتبة الوحوش"} />
        <div className="fx-atlas-monster-list">
          {filtered.map(asset => <button type="button" key={asset.id} className={selectedId === asset.id ? "is-selected" : ""} onClick={() => setSelectedId(asset.id)}>
            <StudioAssetThumbnail asset={asset} src={asset.previewUrl || asset.path} fallbackSrc={asset.previewUrl && asset.previewUrl !== asset.path ? asset.path : ""} alt="" decorative className="single-library-thumb" />
            <span><b>{asset.name || asset.id}</b><small>{asset.id}</small></span>
            <em>{asset.status === "published" ? "منشور" : asset.status === "testing" ? "اختبار" : "مسودة"}</em>
          </button>)}
          {!filtered.length && <p className="fx-help">لا توجد {activeType === "plant" ? "نباتات" : "وحوش"} مطابقة للبحث.</p>}
        </div>
      </aside>
      <section className="fx-atlas-monster-workspace">
        {selected
          ? isAtlasCharacter
            ? <AtlasImportedCharacterEditor key={selected.id} asset={selected} assets={assets} onSaved={refresh} readOnly={storage === "github"} />
            : <section className="fx-panel"><h2>هذه الشخصية لا تحتوي بيانات Atlas</h2><p className="fx-help">هذا الأصل قديم ولا يحتوي بنية Atlas المطلوبة للمحرر الموحد. افتحه من الاستديو الرئيسي لتحرير حقوله القديمة، أو استورد نسخة Atlas عند الرغبة بالتحويل.</p><Link href={"/studio?edit=" + encodeURIComponent(selected.id)}>فتح المحرر القديم لهذا الأصل ↗</Link></section>
          : <section className="fx-panel"><h2>لا توجد {activeType === "plant" ? "نباتات" : "وحوش"} في المكتبة</h2><p className="fx-help">استورد {activeType === "plant" ? "نبتة" : "وحش"} عبر Atlas؛ سيظهر هنا بعد حفظه.</p><Link href="/studio/atlas-import">استيراد عبر Atlas ↗</Link></section>}
        {message && <p className="fx-global-message" role="status">{message}</p>}
      </section>
    </div>
  </main>;
}
