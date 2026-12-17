"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { validateAtlasFiles, atlasValidationFailure, uploadAtlasFiles, isAtlasReimportConflict } from "./atlasImportClient.mjs";
import { sortStudioAssetsByLibraryOrder } from "../../game/studio/studioAssetOrdering.mjs";
import AtlasFolderImport from "./AtlasFolderImport.jsx";
import AtlasAnimationPreview from "./AtlasImportAnimationPreview.jsx";
import AtlasReimportConflictDialog from "./AtlasReimportConflictDialog.jsx";
import { getAtlasAudioStates, getAtlasAudioValidationErrors } from "../../game/studio/atlasAudioCues.mjs";
import FxProjectileLibrary from "./FxProjectileLibrary.jsx";
import AtlasCombatSettings from "./AtlasCombatSettings.jsx";
import UnifiedMonsterCombatEditor from "./UnifiedMonsterCombatEditor.jsx";
import TypeSpecificAuthoring from "./TypeSpecificAuthoring.jsx";

function displayMessage(value, fallback = "") {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value instanceof Error && typeof value.message === "string") return value.message;
  if (value && typeof value === "object") {
    if (typeof value.message === "string" && value.message) return value.message;
    if (typeof value.data === "string" && value.data) return value.data;
    if (typeof value.data?.message === "string" && value.data.message) return value.data.message;
  }
  return fallback;
}

export default function AtlasImportPanel({ assets, busy, onImported }) {
  const [type, setType] = useState("plant");
  const [name, setName] = useState("");
  const [image, setImage] = useState(null);
  const [metadata, setMetadata] = useState(null);
  const [animations, setAnimations] = useState(null);
  const [validation, setValidation] = useState({ valid: false, message: "اختر صورة Atlas وملف JSON مطابقاً لها." });
  const [editedAnimations, setEditedAnimations] = useState(null);
  const effectiveAnimations = useMemo(() => editedAnimations ?? validation.parsed?.animations ?? {}, [editedAnimations, validation.parsed?.animations]);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState(null);
  const [pendingConflict, setPendingConflict] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [audioFiles, setAudioFiles] = useState([]);
  const [previewVisible, setPreviewVisible] = useState(true);
  const [activeCharacterId, setActiveCharacterId] = useState("");
  const [importProjectileId, setImportProjectileId] = useState("");
  const [importProjectileAttachment, setImportProjectileAttachment] = useState({ anchor: { x: 0.22, y: 0.52 }, scale: 1, flipX: false });
  const importProjectileType = type === "monster" ? "monsterProjectile" : "plantProjectile";
  const importProjectileAssets = useMemo(() => sortStudioAssetsByLibraryOrder((assets || []).filter(asset => ["projectile", importProjectileType].includes(asset.type) && asset.status !== "archived")), [assets, importProjectileType]);
  const selectedImportProjectile = importProjectileAssets.find(asset => asset.id === importProjectileId) || null;
  const selectableCharacters = useMemo(() => sortStudioAssetsByLibraryOrder((assets || []).filter((asset) => ["plant", "monster"].includes(asset.type) && asset.status !== "archived")), [assets]);
  const selectedCharacter = selectableCharacters.find((asset) => asset.id === activeCharacterId) || selectableCharacters[0] || null;
  const [gameScaleSelection, setGameScaleSelection] = useState(null);
  const [combatSettings, setCombatSettings] = useState({ behavior: "melee", energyCost: 60, hp: 150, cooldownMs: 1800, damage: 30, range: 500, energyAmount: 15, energyIntervalMs: 12000, statusEffectId: "" });
  const gameScaleEdited = gameScaleSelection !== null;
  const gameScalePercent = gameScaleEdited ? gameScaleSelection : 100;
  const audioPreviewUrls = useRef(new Set());

  useEffect(() => () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
  }, [imagePreviewUrl]);

  useEffect(() => () => {
    for (const url of audioPreviewUrls.current) URL.revokeObjectURL(url);
    audioPreviewUrls.current.clear();
  }, []);


  const audioErrors = useMemo(() => getAtlasAudioValidationErrors(
    type, audioFiles, effectiveAnimations
  ), [type, audioFiles, effectiveAnimations]);

  useEffect(() => {
    let active = true;
    async function validate() {
      setEditedAnimations(null);
      if (!image || !metadata) {
        setValidation({ valid: false, message: "اختر صورة Atlas وملف JSON مطابقاً لها." });
        return;
      }
      setValidation({ valid: false, message: "جارٍ التحقق من ملفات Atlas…" });
      try {
        const result = await validateAtlasFiles(image, metadata, animations);
        if (active) setValidation({ ...result, category: displayMessage(result?.category), message: displayMessage(result?.message, "تعذر التحقق من ملفات Atlas.") });
      } catch (error) {
        if (active) setValidation(atlasValidationFailure(error));
      }
    }
    validate();
    return () => { active = false; };
  }, [image, metadata, animations]);

  function changeGameScalePercent(value) {
    setGameScaleSelection(Math.max(25, Math.min(200, Math.round(Number(value) || 100))));
  }

  async function performAtlasImport(atlasEditResolution = null) {
    if (!validation.valid || !image || !metadata || !name.trim() || audioErrors.length) return;
    setImporting(true);
    setMessage(atlasEditResolution ? "جارٍ تطبيق قرار التعارض والحفظ كمسودة…" : "جارٍ التحقق والحفظ كمسودة…");
    try {
      const result = await uploadAtlasFiles({
        type, name: name.trim(), image, metadata, animations, audioFiles, gameScalePercent, gameScaleEdited,
        parsedAnimations: effectiveAnimations,
        animationDraftEdited: editedAnimations !== null,
        projectileAssetId: combatSettings.behavior === "projectile" ? importProjectileId : "",
        combatSettings,
        projectileAttachment: importProjectileAttachment,
        validation
      }, atlasEditResolution);
      setPendingConflict(null);
      const importedId = result.asset?.id;
      const successMessage = "تم استيراد " + (result.asset?.name || name.trim()) + " بنجاح كمسودة مع إنشاء معرّف تلقائي.";
      setNotice({ type: "success", message: successMessage });
      setMessage(successMessage);
      setImage(null);
      setImagePreviewUrl("");
      setMetadata(null);
      setAnimations(null);
      setEditedAnimations(null);
      for (const url of audioPreviewUrls.current) URL.revokeObjectURL(url);
      audioPreviewUrls.current.clear();
      setAudioFiles([]);
      setGameScaleSelection(null);
      setImportProjectileId("");
      setCombatSettings({ behavior: "melee", energyCost: 60, hp: 150, cooldownMs: 1800, damage: 30, range: 500, energyAmount: 15, energyIntervalMs: 12000, statusEffectId: "" });
      setImportProjectileAttachment({ anchor: { x: 0.22, y: 0.52 }, scale: 1, flipX: false });
      setName("");
      for (const inputId of ["fx-atlas-image", "fx-atlas-json", "fx-atlas-animations", "fx-atlas-audio"]) {
        const input = document.getElementById(inputId);
        if (input) input.value = "";
      }
      await onImported(importedId);
      setActiveCharacterId(importedId);
    } catch (error) {
      if (isAtlasReimportConflict(error)) {
        setPendingConflict(error);
        setMessage("");
      } else {
        setPendingConflict(null);
        const failureMessage = displayMessage(error, "تعذر استيراد Atlas.");
        setNotice({ type: "error", message: "فشل استيراد الشخصية: " + failureMessage });
        setMessage(failureMessage);
      }
    } finally {
      setImporting(false);
    }
  }

  async function importAtlas(event) {
    event.preventDefault();
    await performAtlasImport();
  }

  function chooseImage(event) {
    const next = event.target.files?.[0] || null;
    setImage(next);
    setPreviewVisible(true);
    setImagePreviewUrl(next ? URL.createObjectURL(next) : "");
    setMessage("");
  }

  function chooseAudioFiles(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    const oggFiles = selected.filter((file) => /\.ogg$/i.test(file.name));
    for (const url of audioPreviewUrls.current) URL.revokeObjectURL(url);
    audioPreviewUrls.current.clear();
    const states = getAtlasAudioStates(type);
    const fallbackState = states.includes("attack") ? "attack" : states[0];
    const next = oggFiles.map((file) => {
      const stem = file.name.replace(/\\.[^.]+$/, "").toLowerCase();
      const state = states.find((candidate) => new RegExp("(?:^|[._ -])" + candidate + "$").test(stem)) || fallbackState;
      const previewUrl = URL.createObjectURL(file);
      audioPreviewUrls.current.add(previewUrl);
      return { file, state, frameIndex: 0, atMs: 0, loop: state === "walk", previewUrl };
    });
    setAudioFiles(next);
    setMessage(selected.length === oggFiles.length ? "" : "تم تجاهل الملفات غير المنتهية بـ .ogg؛ تُقبل ملفات OGG فقط.");
  }

  function removeAudioFile(index) {
    const removed = audioFiles[index];
    if (removed?.previewUrl) {
      URL.revokeObjectURL(removed.previewUrl);
      audioPreviewUrls.current.delete(removed.previewUrl);
    }
    setAudioFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
  }

  const projectileLinkSection = (
  <>
    <AtlasCombatSettings type={type} value={combatSettings} onChange={setCombatSettings} disabled={busy || importing} assets={assets} projectileId={importProjectileId} onProjectileChange={setImportProjectileId} />
    {validation.valid && selectedImportProjectile && <p className="fx-help">ستُحفظ القذيفة وموضع الإطلاق مع الشخصية المستوردة، وسيستخدمهما محرك اللعبة.</p>}
    <details id="atlas-projectile-link" className="fx-atlas-dashboard-accordion fx-atlas-dashboard-card">
    <summary><span><small>إعدادات الهجوم</small><strong>ربط قذيفة بالشخصية</strong></span></summary>
    <section className="fx-panel fx-atlas-character-loadout fx-atlas-dashboard-card fx-atlas-dashboard-projectile" aria-labelledby="fx-atlas-character-loadout-title">
    <div className="fx-panel-heading"><div><small>الخطوة 2 · القذيفة وتأثيراتها</small><h2 id="fx-atlas-character-loadout-title">ربط قذيفة بالشخصية</h2></div></div>
    <p className="fx-help">اختر شخصية من مكتبة Atlas، ثم اختر قذيفة محفوظة أو ارفع قذيفة جديدة واضبط نقطة إطلاقها. القذائف المرتبطة من المكتبة تبقى مستقلة، أما ملفات القذائف المرفقة والمملوكة للشخصية فتُحذف معها.</p>
    <label className="fx-atlas-character-picker">الشخصية
      <select value={selectedCharacter?.id || ""} onChange={(event) => setActiveCharacterId(event.target.value)}>
        <option value="">اختر نبتة أو وحشاً</option>
        {selectableCharacters.map((asset) =>
          <option key={asset.id} value={asset.id}>{asset.type === "monster" ? "وحش" : "نبتة"} · {asset.name || asset.id}</option>
        )}
      </select>
    </label>
    {(() => {
      const selected = selectedCharacter;
      return selected
        ? <>
          <FxProjectileLibrary key={selected.id + ":" + (selected.revision || 1)} asset={selected} onSaved={() => onImported(selected.id)} />
          {selected.type === "monster" && <details className="fx-atlas-dashboard-accordion fx-atlas-dashboard-card" open>
            <summary><span><small>إعدادات المحرك الموحد</small><strong>هجمات الوحش ومدياتها وتوقيتها</strong></span></summary>
            <UnifiedMonsterCombatEditor key={selected.id + ":" + (selected.revision || 1)} asset={selected} assets={assets} onSaved={() => onImported(selected.id)} />
          </details>}
          {selected.type === "monster" && <details className="fx-atlas-dashboard-accordion fx-atlas-dashboard-card">
            <summary><span><small>إعدادات الشخصية</small><strong>السلوك والأحداث والحالات والخصائص</strong></span></summary>
            <TypeSpecificAuthoring
              key={selected.id + ":authoring:" + (selected.revision || 1)}
              asset={selected}
              assets={assets}
              onSaved={() => onImported(selected.id)}
              onRefreshAssets={() => onImported(selected.id)}
              readOnly={busy}
              variant="atlas"
            />
          </details>}
        </>
        : <div className="fx-atlas-projectile-empty-state"><strong>اختر شخصية لبدء ربط القذيفة</strong><p>بعد استيراد نبتة أو وحش، سيظهر هنا محرر القذيفة لاختيارها وضبط نقطة الإطلاق ومسارها ومعاينتها.</p></div>;
    })()}
    </section>
  </details>
  </>
  );

  return <div className="fx-atlas-import-dashboard">
    {notice && <div className={"fx-atlas-import-notice is-" + notice.type} role={notice.type === "error" ? "alert" : "status"} aria-live={notice.type === "error" ? "assertive" : "polite"}><span>{notice.message}</span><button type="button" onClick={() => setNotice(null)} aria-label="إغلاق الإشعار">×</button></div>}
    <section id="atlas-folder-import" className="fx-atlas-import-workspace" aria-labelledby="fx-atlas-import-workspace-title">
      <header className="fx-atlas-import-workspace-heading">
        <div><small>استيراد جماعي · Atlas</small><h2 id="fx-atlas-import-workspace-title">إضافة الشخصيات من مجلد أو ZIP</h2><p>اختر مصدراً واحداً؛ ستظهر نتائج الفحص والمعاينة هنا في الصفحة نفسها.</p></div>
      </header>
      <AtlasFolderImport assets={assets} busy={busy || importing} defaultType={type} onImported={async (importedId) => { setActiveCharacterId(importedId); await onImported(importedId); }} />
    </section>
  </div>;
}
