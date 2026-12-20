"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { groupAtlasFolderFiles, expandAtlasZip, validateAtlasFiles, atlasValidationFailure, uploadAtlasFiles, isAtlasReimportConflict } from "./atlasImportClient.mjs";
import { getAtlasAudioValidationErrors } from "../../game/studio/atlasAudioCues.mjs";
import AtlasAnimationPreview from "./AtlasImportAnimationPreview.jsx";
import AtlasAudioFileManagement from "./AtlasAudioFileManagement.jsx";
import AtlasReimportConflictDialog from "./AtlasReimportConflictDialog.jsx";
import FxProjectileLibrary from "./FxProjectileLibrary.jsx";
import UnifiedMonsterCombatEditor from "./UnifiedMonsterCombatEditor.jsx";
import { getAtlasWorkspaceCombatSettings, mergeAtlasWorkspaceCombatSettings, normalizeAtlasWorkspaceScalePercent } from "./atlasWorkspaceCombatSettings.mjs";

// Browser APIs can reject with Event/MessageEvent objects rather than Error instances.
// Never pass those objects directly into React text children.
function displayText(value, fallback = "") {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value instanceof Error && typeof value.message === "string") return value.message;
  if (value && typeof value === "object") {
    if (typeof value.message === "string" && value.message) return value.message;
    if (typeof value.data === "string" && value.data) return value.data;
    if (typeof value.data?.message === "string" && value.data.message) return value.data.message;
  }
  return fallback;
}

function FolderCandidate({ candidate, assets = [], disabled, reviewAction, defaultPreviewOpen = false, onTypeChange, onNameChange, onAnimationsChange, onFacingDirectionChange, onGameScaleChange, onCombatSettingsChange, onReviewChange, onAudioFilesChange, onResolveConflict, onCancelConflict, onAssetSaved, onProjectileDraftChange, onAtlasCombatChange }) {
  const [previewOpen, setPreviewOpen] = useState(defaultPreviewOpen);
  const [selectedCharacterId, setSelectedCharacterId] = useState("");
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityMessage, setIdentityMessage] = useState("");
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceMessage, setWorkspaceMessage] = useState("");
  const [workspaceOverrides, setWorkspaceOverrides] = useState(null);
  const [selectionTouched, setSelectionTouched] = useState(false);
  const selectableCharacters = useMemo(() => assets.filter((asset) => ["plant", "monster"].includes(asset.type) && asset.status !== "archived"), [assets]);
  const matchingAssetId = candidate.result?.assetId || candidate.id;
  const defaultSelectedCharacterId = !selectionTouched &&
    selectableCharacters.some((asset) => asset.id === matchingAssetId)
    ? matchingAssetId
    : "";
  const activeSelectedCharacterId = selectedCharacterId || defaultSelectedCharacterId;
  const selectedCharacter = selectableCharacters.find((asset) => asset.id === activeSelectedCharacterId) || null;
  // Keep unsaved edits when another workspace section saves and increments the
  // asset revision. Overrides are scoped to the selected asset, not its revision.
  const activeWorkspaceOverrides = workspaceOverrides?.assetId === selectedCharacter?.id
    ? workspaceOverrides
    : null;
  const savedWorkspaceCombatSettings = selectedCharacter ? getAtlasWorkspaceCombatSettings(selectedCharacter) : candidate.combatSettings || {};
  const workspaceName = activeWorkspaceOverrides?.name ?? (selectedCharacter?.name || selectedCharacter?.id || candidate.name);
  const workspaceScalePercent = normalizeAtlasWorkspaceScalePercent(activeWorkspaceOverrides?.scalePercent ?? (selectedCharacter ? selectedCharacter.combat?.sizePercent : candidate.gameScalePercent));
  const workspaceCombatSettings = activeWorkspaceOverrides?.combatSettings ?? savedWorkspaceCombatSettings;
  const savedAudioFiles = selectedCharacter?.atlasAudio || [];
  function saveSavedAudioCues(update) {
    if (!selectedCharacter || workspaceBusy) return;
    const next = typeof update === "function" ? update(
      activeWorkspaceOverrides?.audioCues || savedAudioFiles
    ) : update;
    setWorkspaceOverrides((current) => ({
      ...(current || {}), assetId: selectedCharacter.id,
      audioCues: Array.isArray(next) ? next : []
    }));
    setWorkspaceMessage("تم تحديث مواضع الأصوات في المسودة. ستُحفظ مع بقية الإعدادات من الزر الموحد أسفل الصفحة.");
  }
  async function manageSavedAudio(file, operation, assetId = "", selectedAudioState = "walk") {
    if (!selectedCharacter || workspaceBusy || (!file && operation !== "remove")) return;
    setWorkspaceBusy(true); setWorkspaceMessage("");
    try {
      const form = new FormData();
      form.set("id", selectedCharacter.id);
      form.set("expectedRevision", String(selectedCharacter.revision || 1));
      form.set("atlasAudioOperation", operation);
      if (assetId) form.set("assetId", assetId);
      if (operation !== "remove") { form.set("file", file); form.set("state", selectedAudioState); }
      const response = await fetch("/api/studio/assets", { method: "POST", credentials: "same-origin", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "تعذرت إدارة ملف الصوت.");
      await onAssetSaved?.(selectedCharacter.id);
      setWorkspaceMessage(result.message || "تم تحديث ملفات الصوت.");
    } catch (error) { setWorkspaceMessage(error.message || "تعذرت إدارة ملف الصوت."); }
    finally { setWorkspaceBusy(false); }
  }
  const draftAudioFiles = Array.isArray(candidate.audioFiles) ? candidate.audioFiles : [];
  const draftAudioManagement = !selectedCharacter ? <AtlasAudioFileManagement
    key={candidate.key + ":draft-audio:" + candidate.type}
    assetType={candidate.type}
    audioFiles={draftAudioFiles}
    disabled={disabled}
    draftMode
    onDraftFilesChange={(next) => onAudioFilesChange(candidate.key, next)}
  /> : null;

  const savedAudioManagement = selectedCharacter ? <AtlasAudioFileManagement
    key={selectedCharacter.id + ":audio-files"}
    assetType={selectedCharacter.type}
    audioFiles={savedAudioFiles}
    disabled={disabled}
    busy={workspaceBusy}
    onManage={manageSavedAudio}
  /> : null;


  async function saveSavedWorkspaceSettings() {
    if (!selectedCharacter || workspaceBusy || disabled) return;
    const overrides = workspaceOverrides?.assetId === selectedCharacter.id ? workspaceOverrides : {};
    const name = String(overrides.name ?? selectedCharacter.name ?? selectedCharacter.id).trim();
    if (!name || name.length > 80) { setWorkspaceMessage("اسم الشخصية مطلوب ويجب ألا يتجاوز 80 حرفاً."); return; }
    setWorkspaceBusy(true); setWorkspaceMessage("");
    try {
      let latest = selectedCharacter;
      async function patch(operation) {
        const response = await fetch("/api/studio/assets", {
          method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
          body: JSON.stringify({ id: selectedCharacter.id, expectedRevision: latest.revision || 1, ...operation })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "تعذر حفظ جميع إعدادات الشخصية.");
        if (result.asset) latest = result.asset;
      }
      const settings = mergeAtlasWorkspaceCombatSettings(workspaceCombatSettings, selectedCharacter.combat || {});
      const scale = Number(workspaceScalePercent ?? 100) / 100;
      if (selectedCharacter.type === "monster") {
        await patch({ operation: "set-monster-workspace-settings", settings: { name, scale, combatSettings: settings } });
      } else {
        await patch({ operation: "set-character-combat-settings", settings });
        await patch({ operation: "set-character-scale", scale });
        if (name !== (selectedCharacter.name || selectedCharacter.id)) await patch({ operation: "set-asset-name", name });
      }
      if (overrides.atlasAnimations || Object.hasOwn(overrides, "atlasCombat")) {
        await patch({
          operation: "set-atlas-data",
          atlasAnimations: overrides.atlasAnimations || latest.atlasAnimations || {},
          atlasCombat: Object.hasOwn(overrides, "atlasCombat") ? overrides.atlasCombat : (latest.atlasCombat ?? null)
        });
      }
      if (typeof overrides.flipX === "boolean" && overrides.flipX !== Boolean(latest.flipX)) {
        await patch({ operation: "set-facing-direction", flipX: overrides.flipX });
      }
      if (Array.isArray(overrides.audioCues)) {
        await patch({ operation: "set-atlas-audio-cues", audioCues: overrides.audioCues.filter(entry => entry.assetId).map(entry => ({
          assetId: entry.assetId, state: entry.state,
          frameIndex: entry.frameIndex == null ? null : Number(entry.frameIndex),
          atMs: Number(entry.atMs ?? 0), loop: entry.loop === true,
          volume: entry.volume, rate: entry.rate, weight: entry.weight,
          probability: entry.probability, priority: entry.priority,
          cooldownMs: entry.cooldownMs, durationMs: entry.durationMs, group: entry.group
        })) });
      }
      if (overrides.unifiedCombatProfile) {
        await patch({ operation: "set-authoring-profile", profileType: "unifiedMonsterCombat", profile: overrides.unifiedCombatProfile });
      }
      if (overrides.projectileDraft?.fxProfile?.profile && overrides.projectileDraft?.projectileCombat) {
        await patch({
          operation: "set-projectile-loadout",
          profile: overrides.projectileDraft.fxProfile.profile,
          effects: overrides.projectileDraft.effects || [],
          combat: overrides.projectileDraft.projectileCombat
        });
      }
      await onAssetSaved?.(selectedCharacter.id);
      setWorkspaceOverrides(null);
      setWorkspaceMessage("تم حفظ جميع إعدادات الشخصية بنجاح.");
    } catch (error) {
      setWorkspaceMessage(error.message || "تعذر حفظ جميع إعدادات الشخصية. لم تُمسح التعديلات من المسودة.");
    } finally { setWorkspaceBusy(false); }
  }
  async function saveSavedIdentity() {
    if (!selectedCharacter || !String(workspaceName || "").trim() || savingIdentity || workspaceBusy || disabled) return;
    setSavingIdentity(true);
    setWorkspaceBusy(true);
    setIdentityMessage("");
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          id: selectedCharacter.id,
          operation: "set-asset-name",
          name: String(workspaceName).trim(),
          expectedRevision: selectedCharacter.revision || 1
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "تعذر حفظ اسم الشخصية.");
      await onAssetSaved?.(selectedCharacter.id);
      setWorkspaceOverrides((current) => {
        if (!current || current.assetId !== selectedCharacter.id) return current;
        const next = { ...current };
        delete next.name;
        return Object.keys(next).length > 1 ? next : null;
      });
      setIdentityMessage(result.message || "تم حفظ اسم الشخصية.");
    } catch (error) {
      setIdentityMessage(error.message || "تعذر حفظ اسم الشخصية.");
    } finally {
      setSavingIdentity(false);
      setWorkspaceBusy(false);
    }
  }

  const candidateFrameConfig = candidate.validation.parsed?.frameConfig || {};
  const candidateDraftAsset = {
    id: candidate.id,
    type: candidate.type,
    name: candidate.name,
    path: candidate.imagePreviewUrl,
    previewUrl: candidate.imagePreviewUrl,
    width: candidate.validation.actualDimensions?.width || 128,
    height: candidate.validation.actualDimensions?.height || 128,
    frameCount: candidate.validation.frameCount || candidate.validation.parsed?.frames?.length || 1,
    rows: candidateFrameConfig.rows || 1,
    columns: candidateFrameConfig.columns || candidate.validation.parsed?.frames?.length || 1,
    fps: candidate.validation.fps || candidateFrameConfig.fps || 10,
    atlasFrames: candidate.validation.parsed?.frames || [],
    atlasFrameConfig: candidateFrameConfig,
    atlasAnimations: candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {},
    atlasFormat: candidate.validation.parsed?.format || null,
    atlasCombat: candidate.validation.parsed?.atlasCombat || null,
    atlasAudio: candidate.atlasAudio || candidate.validation.parsed?.atlasAudio || [],
    flipX: candidate.flipX === true,
    // The preview and the shared editors must consume one complete draft asset.
    // Keeping a reduced preview-only object caused missing frame/combat/FX data
    // to fall back to defaults that differed from the saved editor.
    monsterBehavior: candidate.monsterBehavior || candidate.validation.parsed?.monsterBehavior || null,
    monsterProductionProfile: candidate.monsterProductionProfile || candidate.validation.parsed?.monsterProductionProfile || null,
    behavior: candidate.behavior || candidate.combatSettings?.behavior || candidate.validation.parsed?.combat?.mode || null,
    projectileTextureKey: candidate.projectileTextureKey || null,
    fxLoadoutProjectileTextureKey: candidate.fxLoadoutProjectileTextureKey || null,
    // Preserve the additional projectile profile fields consumed by
    // normalizeStudioMonsterProjectile when migrating a saved character.
    projectile: candidate.projectile || null,
    projectileImpactAnchor: candidate.projectileImpactAnchor || null,
    fxProfile: candidate.fxProfile || { version: 1, profile: {} },
    // Keep the exact saved attachment metadata available to the import serializer.
    // The projectile editor reads it from fxProfile, but the upload contract also
    // needs the top-level field so a no-op reimport cannot replace it with defaults.
    projectileAttachment: candidate.projectileAttachment || candidate.fxProfile?.profile?.projectileAttachment || null,
    combat: {
      ...(candidate.validation.parsed?.combat || {}),
      // Existing Studio combat is the canonical reimport baseline; the editable
      // workspace fields below then override it exactly as in the saved editor.
      ...(candidate.savedCombat || {}),
      ...(candidate.combatSettings || {}),
      ...(candidate.projectileCombat || {}),
      // Match the saved workspace contract: combat.sizePercent is stored as a percentage.
      // FxProjectileLibrary reads it to size the character in its trajectory preview.
      sizePercent: workspaceScalePercent,
      projectile: candidate.projectileAssetId
        ? { ...(candidate.projectileCombat?.projectile || candidate.validation.parsed?.combat?.projectile || {}), id: candidate.projectileAssetId }
        : candidate.projectileCombat?.projectile || candidate.validation.parsed?.combat?.projectile || null
    },
    unifiedCombatProfile: candidate.unifiedCombatProfile,
    effects: candidate.effects || []
  };
  const projectileLinkSection = <details id={"atlas-projectile-link-" + candidate.key} className="fx-atlas-dashboard-accordion fx-atlas-dashboard-card" open>
    <summary><span><small>إعدادات الهجوم</small><strong>ربط قذيفة بالشخصية</strong></span></summary>
    <section className="fx-panel fx-atlas-character-loadout fx-atlas-dashboard-card fx-atlas-dashboard-projectile" aria-label="ربط قذيفة بالشخصية">
      <label className="fx-atlas-character-picker">الشخصية
        <select value={selectedCharacter?.id || ""} disabled={disabled || workspaceBusy} onChange={(event) => { const nextId = event.target.value; setSelectionTouched(true); if (nextId !== selectedCharacter?.id) setWorkspaceOverrides(null); setSelectedCharacterId(nextId); }}>
          <option value="">اختر نبتة أو وحشاً</option>
          {selectableCharacters.map((asset) => <option key={asset.id} value={asset.id}>{asset.type === "monster" ? "وحش" : "نبتة"} · {asset.name || asset.id}</option>)}
        </select>
      </label>
      {selectedCharacter
        ? <>
          <FxProjectileLibrary key={selectedCharacter.id + ":" + (selectedCharacter.revision || 1)} asset={selectedCharacter} draftMode onDraftChange={(value) => setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: selectedCharacter.id, projectileDraft: value }))} disabled={disabled || workspaceBusy} />
          {selectedCharacter.type === "monster" && <UnifiedMonsterCombatEditor
            key={selectedCharacter.id + ":" + (selectedCharacter.revision || 1) + ":unified-combat"}
            asset={selectedCharacter}
            assets={assets}
            onSaved={() => onAssetSaved?.(selectedCharacter.id)}
            disabled={disabled || workspaceBusy}
          />}
        </>
        : <div className="fx-atlas-draft-workspace">
          <FxProjectileLibrary
            key={candidate.key + ":draft-projectile:" + candidate.type}
            asset={candidateDraftAsset}
            draftMode
            onDraftChange={(value) => onProjectileDraftChange?.(candidate.key, value)}
            disabled={disabled}
          />
          {candidate.type === "monster" && <UnifiedMonsterCombatEditor
            key={candidate.key + ":draft-unified-combat"}
            asset={candidateDraftAsset}
            assets={assets}
            draftMode
            onDraftChange={(value) => onProjectileDraftChange?.(candidate.key, { unifiedCombatProfile: value })}
            disabled={disabled}
          />}
        </div>}
    </section>
  </details>;
  return <article className="fx-atlas-folder-item">
    {candidate.imagePreviewUrl
      ? <Image src={candidate.imagePreviewUrl} alt="" width={84} height={84} unoptimized />
      : <div className="fx-atlas-folder-placeholder">?</div>}
    <div className="fx-atlas-folder-details">
      <strong>{candidate.name || "شخصية جديدة"}</strong>
      <span>{candidate.image?.name || "الصورة مفقودة"} · {candidate.metadata?.name || "ملف JSON مفقود"}</span>
      <p className={candidate.validation.valid ? "fx-help" : "fx-help fx-warning"} role={candidate.validation.valid ? "status" : "alert"}>
        {displayText(candidate.validation.category) && <strong>{displayText(candidate.validation.category)}: </strong>}{displayText(candidate.validation.message, "تعذر التحقق من هذه الشخصية.")}
      </p>
      {!candidate.validation.valid && candidate.validation.frameCount != null && <div>
        <p>{candidate.validation.format && <>الصيغة: {candidate.validation.format} · </>}
          معلن {candidate.validation.declaredDimensions?.width}×{candidate.validation.declaredDimensions?.height}
          {" "}· الصورة {candidate.validation.actualDimensions?.width}×{candidate.validation.actualDimensions?.height}
          {" "}· {candidate.validation.frameCount} إطاراً · {candidate.validation.stateCount} حالة · {candidate.validation.fps} FPS
        </p>
        <ul>{(candidate.validation.states || []).map((state) =>
          <li key={state.name}>{state.name}: {state.sequenceLength} موضعاً</li>
        )}</ul>
      </div>}
      {candidate.result && <p className={candidate.result.ok ? "fx-help" : "fx-help fx-warning"} role="status">{displayText(candidate.result.message, "اكتملت العملية دون رسالة نصية.")}</p>}
      <AtlasReimportConflictDialog
        conflict={candidate.pendingConflict}
        disabled={disabled}
        onResolve={(resolution) => onResolveConflict(candidate.key, resolution)}
        onCancel={() => onCancelConflict(candidate.key)}
      />

      {candidate.warnings?.length > 0 && <div className="fx-atlas-audio-errors" role="status">
        {candidate.warnings.map((warning, index) => <p key={index} className="fx-help fx-warning">{displayText(warning, "تم تجاهل ملف صوت غير مدعوم.")}</p>)}
      </div>}
      {candidate.audioErrors?.length > 0 && <div className="fx-atlas-audio-errors" role="alert">
        {candidate.audioErrors.map((error, index) => <p key={index} className="fx-help fx-warning">{displayText(error, "خطأ غير معروف في ملف الصوت.")}</p>)}
      </div>}
      {candidate.validation.valid && candidate.imagePreviewUrl && candidate.validation.parsed && <details open={previewOpen} onToggle={(event) => setPreviewOpen(event.currentTarget.open)}>
        <summary>معاينة الإطارات والأنيميشن</summary>
        {previewOpen && <AtlasAnimationPreview key={(selectedCharacter?.id || candidate.id) + ":" + (selectedCharacter?.revision || "draft")} identityFields={candidate.validation.valid ? <section className="fx-atlas-identity-fields" aria-label="هوية الشخصية">
        <label>نوع الشخصية<select value={selectedCharacter?.type || candidate.type} onChange={(event) => onTypeChange(candidate.key, event.target.value)} disabled={disabled || Boolean(selectedCharacter)}><option value="plant">نبات</option><option value="monster">وحش</option></select></label>
        <label>اسم الشخصية<input type="text" dir="auto" lang="ar" inputMode="text" autoComplete="off" spellCheck={false} value={selectedCharacter ? String(workspaceName || "") : (candidate.name || "")} maxLength={80} required onChange={(event) => { if (selectedCharacter) setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: selectedCharacter.id, name: event.target.value })); else onNameChange(candidate.key, event.target.value); setIdentityMessage(""); }} disabled={disabled || workspaceBusy || savingIdentity} /></label>
        {selectedCharacter && <small className="fx-help">يُحفظ الاسم مع بقية إعدادات الشخصية من الزر الموحد أسفل الصفحة.</small>}
        {identityMessage && <p className="fx-help" role="status">{identityMessage}</p>}{workspaceMessage && <p className="fx-help" role="status">{workspaceMessage}</p>}
      </section> : null} previewMode={selectedCharacter ? "workspace" : "import"} onSaved={onAssetSaved} onClose={() => setPreviewOpen(false)} reviewAction={reviewAction(() => setPreviewOpen(false))} audioFiles={selectedCharacter ? savedAudioFiles : (candidate.audioFiles || [])} onAudioFilesChange={selectedCharacter ? saveSavedAudioCues : (update) => onAudioFilesChange(candidate.key, update)} workspaceDisabled={disabled || workspaceBusy} audioManagement={selectedCharacter ? savedAudioManagement : draftAudioManagement} audioManagementBusy={workspaceBusy} onRemoveAudioFile={(audioId) => { if (window.confirm("سيتم حذف ملف الصوت المملوك وفصله عن الشخصية. هل تريد المتابعة؟")) void manageSavedAudio(null, "remove", audioId); }} sourceWarnings={selectedCharacter ? [] : (candidate.validation.parsed.warnings || [])} asset={selectedCharacter || candidateDraftAsset} onAtlasCombatChange={(value) => { if (selectedCharacter) setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: selectedCharacter.id, atlasCombat: value })); else onAtlasCombatChange(candidate.key, value); }} onFacingDirectionChange={(value) => { if (selectedCharacter) setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: selectedCharacter.id, flipX: value })); else onFacingDirectionChange(candidate.key, value); }} gameScalePercent={workspaceScalePercent} onGameScaleChange={(value) => { if (selectedCharacter) setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: selectedCharacter.id, scalePercent: value })); else onGameScaleChange(candidate.key, value); }} onAnimationsChange={(animations) => { if (selectedCharacter) setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: selectedCharacter.id, atlasAnimations: animations })); else onAnimationsChange(candidate.key, animations); }} deferSave={Boolean(selectedCharacter)} onDraftChange={(draft) => { if (selectedCharacter) setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: selectedCharacter.id, ...draft })); }} characterCombatSettings={{ type: selectedCharacter?.type || candidate.type, value: workspaceCombatSettings, onChange: (value) => { if (selectedCharacter) setWorkspaceOverrides((current) => ({ ...(current || {}), assetId: selectedCharacter.id, combatSettings: value })); else onCombatSettingsChange(candidate.key, value); }, projectileEditorManaged: true, disabled: disabled || workspaceBusy, onSave: undefined, saving: workspaceBusy }} onSaveGameScale={undefined} belowFrameLibrary={projectileLinkSection} />}
      </details>}
      {selectedCharacter && <div className="fx-atlas-save-row fx-atlas-character-save-all">
        <span>زر واحد يحفظ الاسم والحجم والحركات والقتال والمدى والأصوات والقذائف وإعدادات الوحش.</span>
        <button type="button" className="fx-atlas-import-save" disabled={disabled || workspaceBusy || !String(workspaceName || "").trim()} onClick={saveSavedWorkspaceSettings}>{workspaceBusy ? "جارٍ حفظ جميع الإعدادات…" : "✓ حفظ جميع إعدادات الشخصية"}</button>
      </div>}
      {!previewOpen && candidate.validation.valid && candidate.audioErrors?.length === 0 && <label className="fx-atlas-review-check">
        <input type="checkbox" data-atlas-review-pending={candidate.reviewed !== true && !candidate.result?.ok ? "true" : undefined} checked={candidate.reviewed === true} disabled={disabled}
          onChange={(event) => onReviewChange(candidate.key, event.target.checked)} />
        <span>اختبرت معاينة هذه الشخصية وحركاتها وأصواتها قبل الاستيراد</span>
      </label>}
    </div>
  </article>;
}

export default function AtlasFolderImport({ assets = [], busy, defaultType, onImported }) {
  const [candidates, setCandidates] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [sessionToken, setSessionToken] = useState("");
  const [sessionLoginBusy, setSessionLoginBusy] = useState(false);
  const [pendingImportIndex, setPendingImportIndex] = useState(null);
  const [focusPendingReview, setFocusPendingReview] = useState(false);
  const imagePreviewUrls = useRef(new Set());
  const importedIds = useRef(new Set());
  const draftSessionCounter = useRef(0);
  const readyCount = candidates.filter((candidate) => candidate.validation.valid && !candidate.audioErrors?.length && Boolean(candidate.name?.trim()) && !candidate.result?.ok).length;
  const unreviewedCount = candidates.filter((candidate) => candidate.validation.valid && !candidate.audioErrors?.length && Boolean(candidate.name?.trim()) && !candidate.result?.ok && candidate.reviewed !== true).length;
  const disabled = busy || scanning || importing || sessionLoginBusy;

  useEffect(() => () => {
    for (const url of imagePreviewUrls.current) URL.revokeObjectURL(url);
    imagePreviewUrls.current.clear();
  }, []);

  useEffect(() => {
    if (!focusPendingReview) return;
    const checkbox = document.querySelector('input[data-atlas-review-pending="true"]');
    if (checkbox) {
      checkbox.scrollIntoView({ behavior: "smooth", block: "center" });
      checkbox.focus({ preventScroll: true });
    }
    setFocusPendingReview(false);
  }, [focusPendingReview]);

  async function inspectFiles(files) {
    for (const url of imagePreviewUrls.current) URL.revokeObjectURL(url);
    imagePreviewUrls.current.clear();
    if (!files?.length) { setCandidates([]); return; }
    setScanning(true);
    setMessage("");
    try {
      const grouped = groupAtlasFolderFiles(files);
      const draftSessionId = ++draftSessionCounter.current;
      for (const candidate of grouped) {
        candidate.draftSessionId = draftSessionId;
        if (candidate.image) {
          candidate.imagePreviewUrl = URL.createObjectURL(candidate.image);
          imagePreviewUrls.current.add(candidate.imagePreviewUrl);
        }
        for (const entry of candidate.audioFiles || []) {
          entry.previewUrl = URL.createObjectURL(entry.file);
          imagePreviewUrls.current.add(entry.previewUrl);
        }
      }
      const inspected = [];
      for (const candidate of grouped) {
        candidate.type = defaultType;
        if (candidate.errors.length) candidate.validation = { valid: false, message: candidate.errors.join(" ") };
        else {
          try { candidate.validation = await validateAtlasFiles(candidate.image, candidate.metadata, candidate.animations); }
          catch (error) { candidate.validation = atlasValidationFailure(error); }
        }
        candidate.audioErrors = candidate.validation.valid
          ? getAtlasAudioValidationErrors(candidate.type, candidate.audioFiles, candidate.validation.parsed?.animations || {})
          : [];
        const existingAsset = assets.find((asset) => asset.id === candidate.id && asset.type === candidate.type && asset.status !== "archived");
        // Re-import must preview the same manually authored Atlas combat values
        // shown by the saved editor. Keep incoming JSON separate for the explicit
        // keep/apply conflict decision performed by the import API.
        if (existingAsset?.atlasUserEdits?.atlasCombat?.userEdited === true && existingAsset.atlasCombat && candidate.validation.valid) {
          candidate.validation = {
            ...candidate.validation,
            parsed: { ...candidate.validation.parsed, atlasCombat: existingAsset.atlasCombat }
          };
        }
        const existingCombat = existingAsset?.combat || {};
        candidate.savedCombat = existingCombat;
        candidate.gameScalePercent = normalizeAtlasWorkspaceScalePercent(existingCombat.sizePercent);
        candidate.gameScaleEdited = false;
        candidate.flipX = existingAsset?.flipX === true;
        candidate.facingDirectionEdited = false;
        candidate.combatSettings = {
          ...getAtlasWorkspaceCombatSettings(existingAsset || { combat: existingCombat }),
          projectileSpeed: existingCombat.projectileSpeed ?? 280,
          projectileHeight: existingCombat.projectileHeight ?? 0,
          projectileSizePercent: existingCombat.projectileSizePercent ?? 100,
          projectileCollisionRadius: existingCombat.projectileCollisionRadius ?? 24,
          projectileRotation: existingCombat.projectileRotation ?? 0,
          projectileTrajectoryType: existingCombat.projectileTrajectoryType || "arc",
          projectileEffectColor: existingCombat.projectileEffectColor || "#ffc247"
        };
        // Re-import drafts must hydrate the same persisted projectile authoring data
        // that the saved-asset editor reads; otherwise the shared editor opens with defaults.
        const existingProjectileFields = [
          "projectileSpeed", "projectileHeight", "projectileSizePercent", "projectileCollisionRadius",
          "projectileRotation", "projectileRotationMode", "projectileRotationOffset",
          "projectileRotationSmoothing", "projectileRotationKeyframes", "projectileTrajectoryType",
          "projectileEffectColor", "projectilePathPoints", "projectileBaked", "projectileCurveX",
          "projectileCurveY", "projectileLaunchOffsetX", "projectileLaunchOffsetY",
          "projectileTargetOffsetX", "projectileTargetOffsetY"
        ];
        candidate.projectileCombat = {
          ...Object.fromEntries(existingProjectileFields
            .filter((field) => Object.prototype.hasOwnProperty.call(existingCombat, field))
            .map((field) => [field, existingCombat[field]])),
          projectile: existingCombat.projectile || null
        };
        candidate.fxProfile = existingAsset?.fxProfile || { version: 1, profile: {} };
        candidate.projectileAttachment = existingAsset?.fxProfile?.profile?.projectileAttachment || null;
        candidate.effects = Array.isArray(existingAsset?.effects) ? existingAsset.effects : [];
        candidate.monsterBehavior = existingAsset?.monsterBehavior || null;
        candidate.monsterProductionProfile = existingAsset?.monsterProductionProfile || null;
        candidate.behavior = existingAsset?.behavior || existingCombat.mode || null;
        candidate.atlasAudio = Array.isArray(existingAsset?.atlasAudio) ? existingAsset.atlasAudio : [];
        candidate.projectileTextureKey = existingAsset?.projectileTextureKey || null;
        candidate.fxLoadoutProjectileTextureKey = existingAsset?.fxLoadoutProjectileTextureKey || null;
        candidate.projectile = existingAsset?.projectile || null;
        candidate.projectileImpactAnchor = existingAsset?.projectileImpactAnchor || null;
        candidate.unifiedCombatProfile = existingAsset?.unifiedCombatProfile || null;
        candidate.projectileAssetId = existingCombat.projectile?.id || existingAsset?.fxProfile?.profile?.projectileAttachment?.assetId || existingAsset?.projectile?.assetId || "";
        inspected.push(candidate);
      }
      setCandidates(inspected);
    } catch (error) {
      setCandidates([]);
      setMessage(displayText(error, "تعذر قراءة الحزمة."));
    } finally { setScanning(false); }
  }

  async function scanFolder(event) {
    const files = event.target.files;
    event.target.value = "";
    await inspectFiles(files);
  }

  async function scanZip(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setScanning(true);
    setMessage("");
    try {
      const files = await expandAtlasZip(file);
      await inspectFiles(files);
    } catch (error) {
      setCandidates([]);
      setMessage(displayText(error, "تعذر فك ملف ZIP."));
    } finally { setScanning(false); }
  }

  async function importValidCandidates(startIndex = 0, firstResolution = null) {
    setImporting(true);
    setMessage("");
    try {
      let waitingForDecision = false;
      for (let index = startIndex; index < candidates.length; index += 1) {
        const candidate = candidates[index];
        if (!candidate.validation.valid || candidate.audioErrors?.length || candidate.result?.ok || candidate.reviewed !== true) continue;
        const resolution = index === startIndex ? firstResolution : null;
        try {
          const result = await uploadAtlasFiles({
            ...candidate,
            unifiedCombatProfile: candidate.type === "monster" ? candidate.unifiedCombatProfile : null,
            parsedAnimations: candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {},
            animationDraftEdited: candidate.editedAnimations != null
          }, resolution);
          importedIds.current.add(result.asset.id);
          setNotice({ type: "success", message: "تم استيراد الشخصية " + (result.asset?.name || candidate.name) + " بنجاح كمسودة." });
          setCandidates((current) => current.map((item) => item.key === candidate.key
            ? { ...item, pendingConflict: null, result: { ok: true, assetId: result.asset.id, message: "تم الاستيراد كمسودة." } }
            : item));
        } catch (error) {
          if (error?.status === 401 || error?.code === "STUDIO_SESSION_EXPIRED") {
            waitingForDecision = true;
            setPendingImportIndex(index);
            setSessionExpired(true);
            setMessage("انتهت جلسة Studio أو لم تعد صالحة. سجّل الدخول مجدداً؛ ستبقى الملفات والمراجعات ونتائج الشخصيات السابقة محفوظة، ثم سيُستكمل الاستيراد من هذه الشخصية.");
            break;
          }
          if (isAtlasReimportConflict(error)) {
            waitingForDecision = true;
            setCandidates((current) => current.map((item) => item.key === candidate.key
              ? { ...item, pendingConflict: error, result: null }
              : item));
            setMessage("اختر طريقة حل التعارض لهذه الشخصية للمتابعة مع بقية المجلد.");
            break;
          }
          const failureMessage = error.message || "تعذر استيراد هذه الشخصية.";
          setNotice({ type: "error", message: "فشل استيراد الشخصية " + (candidate.name) + ": " + failureMessage });
          setCandidates((current) => current.map((item) => item.key === candidate.key
            ? { ...item, pendingConflict: null, result: { ok: false, message: failureMessage } }
            : item));
        }
      }
      if (!waitingForDecision) {
        const completedIds = [...importedIds.current];
        if (completedIds.length) {
          try {
            await onImported(completedIds[completedIds.length - 1]);
          } catch (error) {
            const refreshError = "تم حفظ الاستيرادات، لكن تعذر تحديث مكتبة Studio: " + (error.message || "خطأ غير معروف.");
            setNotice({ type: "error", message: refreshError });
            setMessage(refreshError);
            return;
          }
        }
        const summaryMessage = completedIds.length
          ? "تم استيراد " + completedIds.length + " شخصية بنجاح؛ بقيت نتائج التحقق والأخطاء ظاهرة لكل ملف."
          : "لم يتم استيراد أي شخصية.";
        if (completedIds.length) setNotice({ type: "success", message: summaryMessage });
        else setNotice({ type: "error", message: summaryMessage });
        setMessage(summaryMessage);
        importedIds.current.clear();
      }
    } catch (error) {
      const failureMessage = displayText(error, "تعذر إكمال استيراد المجلد.");
      setNotice({ type: "error", message: failureMessage });
      setMessage(failureMessage);
    } finally {
      setImporting(false);
    }
  }

  async function reconnectAndResume(event) {
    event.preventDefault();
    if (!sessionToken.trim() || sessionLoginBusy) return;
    setSessionLoginBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/studio/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: sessionToken })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر تسجيل الدخول إلى Studio.");
      const resumeIndex = Number.isInteger(pendingImportIndex) ? pendingImportIndex : 0;
      setSessionToken("");
      setSessionExpired(false);
      setPendingImportIndex(null);
      setMessage("تم تجديد جلسة Studio؛ جارٍ استكمال الاستيراد من الشخصية المتوقفة…");
      await importValidCandidates(resumeIndex);
    } catch (error) {
      setMessage(displayText(error, "تعذر تجديد جلسة Studio. لم تُفقد ملفات الاستيراد."));
    } finally {
      setSessionLoginBusy(false);
    }
  }

  function resolveCandidateConflict(key, resolution) {
    const index = candidates.findIndex((candidate) => candidate.key === key);
    if (index >= 0) void importValidCandidates(index, resolution);
  }

  function cancelCandidateConflict(key) {
    const index = candidates.findIndex((candidate) => candidate.key === key);
    if (index < 0) return;
    setCandidates((current) => current.map((candidate) => candidate.key === key
      ? { ...candidate, pendingConflict: null, result: { ok: false, message: "لم يتم الاستيراد؛ لم يُتخذ قرار بشأن التعارض." } }
      : candidate));
    void importValidCandidates(index + 1);
  }

  function changeType(key, type) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      type,
      reviewed: false,
      audioErrors: getAtlasAudioValidationErrors(type, candidate.audioFiles, candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {})
    } : candidate));
  }

  function changeName(key, name) {
    setCandidates((current) => current.map((candidate) => candidate.key === key
      ? { ...candidate, name, reviewed: false }
      : candidate));
  }

  function changeAnimations(key, animations) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      editedAnimations: animations,
      reviewed: false,
      audioErrors: getAtlasAudioValidationErrors(candidate.type, candidate.audioFiles, animations)
    } : candidate));
  }

  function changeAudioFiles(key, update) {
    setCandidates((current) => current.map((candidate) => {
      if (candidate.key !== key) return candidate;
      const previousAudioFiles = candidate.audioFiles || [];
      const updatedAudioFiles = typeof update === "function" ? update(previousAudioFiles) : update;
      const audioFiles = (Array.isArray(updatedAudioFiles) ? updatedAudioFiles : []).map((entry) => {
        if (entry.file && !entry.previewUrl) {
          entry = { ...entry, previewUrl: URL.createObjectURL(entry.file) };
        }
        if (entry.previewUrl) imagePreviewUrls.current.add(entry.previewUrl);
        return entry;
      });
      const retainedPreviewUrls = new Set(audioFiles.map((entry) => entry.previewUrl).filter(Boolean));
      for (const entry of previousAudioFiles) {
        if (entry.previewUrl && !retainedPreviewUrls.has(entry.previewUrl)) {
          URL.revokeObjectURL(entry.previewUrl);
          imagePreviewUrls.current.delete(entry.previewUrl);
        }
      }
      return {
        ...candidate,
        audioFiles,
        audioErrors: getAtlasAudioValidationErrors(candidate.type, audioFiles, candidate.editedAnimations ?? candidate.validation.parsed?.animations ?? {}),
        reviewed: false
      };
    }));
  }

  function changeCombatSettings(key, value, projectileAssetId) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      combatSettings: value,
      projectileAssetId: projectileAssetId ?? candidate.projectileAssetId,
      reviewed: false
    } : candidate));
  }

  function changeAtlasCombat(key, value) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      validation: { ...candidate.validation, parsed: { ...candidate.validation.parsed, atlasCombat: value } },
      atlasCombatEdited: true,
      reviewed: false
    } : candidate));
  }

  function changeFacingDirection(key, value) {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate, flipX: value === true, facingDirectionEdited: true, reviewed: false
    } : candidate));
  }

  function changeGameScale(key, value) {
    const gameScalePercent = Math.max(100, Math.min(1000, Math.round(Number(value) || 100)));
    setCandidates((current) => current.map((candidate) => candidate.key === key ? {
      ...candidate,
      gameScalePercent,
      gameScaleEdited: true,
      reviewed: false
    } : candidate));
  }


  const firstPreviewIndex = candidates.findIndex((candidate) =>
    candidate.validation.valid && candidate.imagePreviewUrl && candidate.validation.parsed
  );

  return <section className="fx-atlas-folder-import fx-atlas-dashboard-card fx-atlas-dashboard-folder" aria-labelledby="fx-atlas-folder-title">
    {notice && <div className={"fx-atlas-import-notice is-" + notice.type} role={notice.type === "error" ? "alert" : "status"} aria-live={notice.type === "error" ? "assertive" : "polite"}><span>{notice.message}</span><button type="button" onClick={() => setNotice(null)} aria-label="إغلاق الإشعار">×</button></div>}
    <div className="fx-panel-heading"><div><small>مصدر الملفات</small><h3 id="fx-atlas-folder-title">اختر طريقة الاستيراد</h3></div></div>
    <p className="fx-help">اختر مجلداً أو ملف ZIP. لا تُفتح الحزمة في صفحة أو تبويب جديد؛ يفك Studio الملفات ويفحصها داخل هذه الصفحة، ثم يعرض بطاقة مستقلة لكل شخصية.</p>
    <div className="fx-atlas-source-picker-grid">
      <label className="fx-file-drop fx-atlas-source-picker" htmlFor="fx-atlas-folder">
        <span className="fx-atlas-source-picker-icon" aria-hidden="true">📁</span>
        <strong>اختيار مجلد الشخصيات</strong><span>اختر المجلد الذي يحتوي صور Atlas وملفات JSON والأصوات.</span>
        <input id="fx-atlas-folder" type="file" accept=".png,.webp,.json,.jpg,.jpeg,.gif,.mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4" multiple webkitdirectory="" directory="" onChange={scanFolder} />
      </label>
      <label className="fx-file-drop fx-atlas-source-picker" htmlFor="fx-atlas-zip">
        <span className="fx-atlas-source-picker-icon" aria-hidden="true">🗜️</span>
        <strong>اختيار حزمة ZIP</strong><span>حتى 500 ملف، و64 MB إجمالي بعد فك الضغط، و8 MB لكل ملف.</span>
        <input id="fx-atlas-zip" type="file" accept=".zip,application/zip,application/x-zip-compressed" onChange={scanZip} />
      </label>
    </div>
    {scanning && <p className="fx-help" role="status">جارٍ فحص الملفات وفك الحزمة…</p>}
    {candidates.length > 0 && <>
      <p className="fx-help">تظهر معاينة مستقلة لكل شخصية صالحة، بما فيها تشغيل الحركات وفحص الإطارات وتجربة ملفات الصوت. راجع واختبر كل شخصية ثم أكد ذلك قبل الاستيراد.</p>
      <div className="fx-atlas-folder-list" aria-label="معاينة واختبار جميع شخصيات الحزمة">
        {candidates.map((candidate, index) => <FolderCandidate
          key={candidate.key + ":" + candidate.draftSessionId}
          candidate={candidate}
          assets={assets}
          defaultPreviewOpen={index === firstPreviewIndex}
          disabled={disabled}
          onTypeChange={changeType}
          onNameChange={changeName}
          onAnimationsChange={changeAnimations}
          onFacingDirectionChange={changeFacingDirection}
          onAtlasCombatChange={changeAtlasCombat}
          onGameScaleChange={changeGameScale}
          onCombatSettingsChange={changeCombatSettings}
          onProjectileDraftChange={(key, value) => setCandidates((current) => current.map((item) => item.key === key ? { ...item, ...value, reviewed: false } : item))}
          reviewAction={(closePreview) => <>
            {candidate.validation.valid && candidate.audioErrors?.length === 0 && <label className="fx-atlas-review-check">
              <input type="checkbox" data-atlas-review-pending={candidate.reviewed !== true && !candidate.result?.ok ? "true" : undefined} checked={candidate.reviewed === true} disabled={disabled}
                onChange={(event) => setCandidates((current) => current.map((item) => item.key === candidate.key ? { ...item, reviewed: event.target.checked } : item))} />
              <span>اختبرت معاينة هذه الشخصية وحركاتها وأصواتها قبل الاستيراد</span>
            </label>}
            <button type="button" className="fx-atlas-import-save" disabled={disabled || readyCount === 0 || candidates.some((item) => item.pendingConflict) || sessionExpired} onClick={() => {
              if (unreviewedCount > 0) {
                closePreview();
                setFocusPendingReview(true);
                return;
              }
              void importValidCandidates();
            }}>{importing ? "جارٍ استيراد الشخصيات…" : unreviewedCount > 0 ? "انتقل لمراجعة الشخصية المتبقية (" + unreviewedCount + ")" : "استيراد الشخصيات التي تمت مراجعتها (" + readyCount + ")"}</button>
          </>}
          onReviewChange={(key, reviewed) => setCandidates((current) => current.map((item) => item.key === key ? { ...item, reviewed } : item))}
          onAudioFilesChange={changeAudioFiles}
          onResolveConflict={resolveCandidateConflict}
          onCancelConflict={cancelCandidateConflict}
          onAssetSaved={onImported}
        />)}
      </div>
      <div className="fx-atlas-folder-actions" aria-label="إتمام استيراد الشخصيات">
        {!candidates.some((candidate) => candidate.validation.valid && candidate.imagePreviewUrl && candidate.validation.parsed) && <button type="button" disabled={disabled || readyCount === 0 || candidates.some((candidate) => candidate.pendingConflict) || sessionExpired} onClick={() => {
          if (unreviewedCount > 0) {
            const checkbox = document.querySelector('input[data-atlas-review-pending="true"]');
            checkbox?.scrollIntoView({ behavior: "smooth", block: "center" });
            checkbox?.focus({ preventScroll: true });
            return;
          }
          void importValidCandidates();
        }}>
          {importing ? "جارٍ استيراد الشخصيات…" : unreviewedCount > 0 ? "انتقل لمراجعة الشخصية المتبقية (" + unreviewedCount + ")" : "استيراد الشخصيات التي تمت مراجعتها (" + readyCount + ")"}</button>}
      {sessionExpired && <form className="fx-atlas-session-reconnect" onSubmit={reconnectAndResume} role="group" aria-label="تجديد جلسة Studio ومتابعة الاستيراد">
        <strong>انتهت جلسة Studio</strong>
        <p className="fx-help">أدخل رمز Studio نفسه. لن نعيد فحص الملفات ولن نفقد تعديلات الحركات أو الأصوات؛ سيُستكمل الاستيراد من الشخصية التي توقفت عندها العملية.</p>
        <label>رمز الدخول إلى Studio
          <input type="password" autoComplete="current-password" value={sessionToken} onChange={(event) => setSessionToken(event.target.value)} disabled={sessionLoginBusy} required />
        </label>
        <button type="submit" disabled={sessionLoginBusy || !sessionToken.trim()}>{sessionLoginBusy ? "جارٍ تسجيل الدخول والمتابعة…" : "تسجيل الدخول ومتابعة الاستيراد"}</button>
      </form>}
      </div>
    </>}
    {message && <p className="fx-help" role="status">{displayText(message, "حدث خطأ أثناء الاستيراد.")}</p>}
  </section>;
}
