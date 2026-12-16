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
    setGameScaleSelection(Math.max(100, Math.min(1000, Math.round(Number(value) || 100))));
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
        projectileAssetId: importProjectileId,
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
    {validation.valid && <section className="fx-panel fx-atlas-character-loadout fx-atlas-dashboard-card fx-atlas-dashboard-projectile">
      <div className="fx-panel-heading"><div><small>إعدادات الهجوم قبل الاستيراد</small><h2>اختيار القذيفة وتثبيتها على إطار الشخصية</h2></div></div>
      <label className="fx-atlas-character-picker">القذيفة
        <select value={importProjectileId} onChange={event => setImportProjectileId(event.target.value)}>
          <option value="">استيراد الشخصية دون قذيفة</option>
          {importProjectileAssets.map(projectile => <option key={projectile.id} value={projectile.id}>{projectile.name || projectile.id}</option>)}
        </select>
      </label>
      {selectedImportProjectile && <p className="fx-help">ستُحفظ القذيفة وموضع الإطلاق مع الشخصية المستوردة، وسيستخدمهما محرك اللعبة.</p>}
    </section>}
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
        ? <FxProjectileLibrary key={selected.id + ":" + (selected.revision || 1)} asset={selected} onSaved={() => onImported(selected.id)} />
        : <div className="fx-atlas-projectile-empty-state"><strong>اختر شخصية لبدء ربط القذيفة</strong><p>بعد استيراد نبتة أو وحش، سيظهر هنا محرر القذيفة لاختيارها وضبط نقطة الإطلاق ومسارها ومعاينتها.</p></div>;
    })()}
    </section>
  </details>
  </>
  );

  return <div className="fx-atlas-import-dashboard">
    {notice && <div className={"fx-atlas-import-notice is-" + notice.type} role={notice.type === "error" ? "alert" : "status"} aria-live={notice.type === "error" ? "assertive" : "polite"}><span>{notice.message}</span><button type="button" onClick={() => setNotice(null)} aria-label="إغلاق الإشعار">×</button></div>}
    <header className="fx-atlas-dashboard-banner">
      <div className="fx-atlas-dashboard-mascot" aria-hidden="true">🧑‍🌾</div>
      <div className="fx-atlas-dashboard-title"><small>FARM VS MONSTERS · STUDIO</small><h1>استيراد الشخصيات</h1></div>
      <div className="fx-atlas-dashboard-brand"><strong>FARM <span>vs</span> MONSTERS</strong><b>STUDIO</b></div>
    </header>

    <div className="fx-atlas-dashboard-grid">
    <details id="atlas-folder-import" className="fx-atlas-dashboard-accordion fx-atlas-dashboard-folder-accordion" open>
      <summary><span><small>استيراد دفعة واحدة</small><strong>استيراد مجلد</strong></span></summary>
    <AtlasFolderImport assets={assets} busy={busy || importing} defaultType={type} onImported={async (importedId) => { setActiveCharacterId(importedId); await onImported(importedId); }} />
    </details>
    <details id="atlas-character-import" className="fx-panel fx-atlas-import fx-atlas-dashboard-card fx-atlas-dashboard-atlas fx-atlas-dashboard-accordion">
    <summary><span><small>الخطوة 1 · الشخصية وملفاتها</small><strong>استيراد أطلس الشخصية</strong></span><span>PNG / WebP + JSON</span></summary>
    <p className="fx-help">يدعم TexturePacker وPhaser وJSON الشبكة الصريحة وAtlas المقتطع من extract_atlas_small.py؛ تُقرأ الإحداثيات والإزاحات الفعلية دون افتراض شبكة موحّدة.</p>
    <form className="fx-upload-form" onSubmit={importAtlas}>
      <label className="fx-file-drop" htmlFor="fx-atlas-image"><strong>＋ اختر صورة Atlas</strong><span>{image ? image.name : "PNG أو WebP · حتى 8 MB"}</span><input id="fx-atlas-image" type="file" accept=".png,.webp,image/png,image/webp" onChange={chooseImage} required /></label>
      <label className="fx-file-drop" htmlFor="fx-atlas-json"><strong>＋ اختر JSON المطابق</strong><span>{metadata ? metadata.name : "TexturePacker أو Phaser Atlas أو frameWidth/frameHeight"}</span><input id="fx-atlas-json" type="file" accept=".json,application/json" onChange={(event) => { setMetadata(event.target.files?.[0] || null); setMessage(""); }} required /></label>
      <label className="fx-file-drop" htmlFor="fx-atlas-animations"><strong>＋ ملف أنيميشن منفصل (اختياري)</strong><span>{animations ? animations.name : "تعريفات animations إضافية بصيغة JSON"}</span><input id="fx-atlas-animations" type="file" accept=".json,application/json" onChange={(event) => { setAnimations(event.target.files?.[0] || null); setMessage(""); }} /></label>
      <label className="fx-file-drop" htmlFor="fx-atlas-audio"><strong>＋ أصوات الحركات (اختياري، متعدد)</strong><span>{audioFiles.length ? audioFiles.length + " ملف صوتي" : "OGG فقط · حتى 16 ملفاً"}</span><input id="fx-atlas-audio" type="file" accept=".ogg,audio/ogg" multiple onChange={chooseAudioFiles} /></label>
      <p className={validation.valid ? "fx-help" : "fx-help fx-warning"} role={validation.valid ? "status" : "alert"}>
        {displayMessage(validation.category) && <strong>{displayMessage(validation.category)}: </strong>}{displayMessage(validation.message, "تعذر التحقق من ملفات Atlas.")}
      </p>
      {!validation.valid && validation.frameCount != null && <div className="fx-atlas-validation-details" role="status">
        <p>{validation.format && <>الصيغة المكتشفة: <b>{validation.format}</b> · </>}
          الأبعاد المعلنة: <b>{validation.declaredDimensions?.width}×{validation.declaredDimensions?.height}</b>
          {" "}· أبعاد الصورة الفعلية: <b>{validation.actualDimensions?.width}×{validation.actualDimensions?.height}</b>
          {" "}· {validation.frameCount} إطاراً · {validation.stateCount} حالة · {validation.fps} FPS
        </p>
        <ul>{(validation.states || []).map((state) =>
          <li key={state.name}>{state.name}: {state.sequenceLength} موضعاً</li>
        )}</ul>
      </div>}
      {audioErrors.length > 0 && <div className="fx-atlas-audio-errors" role="alert">
        {audioErrors.map((error, index) => <p key={index} className="fx-help fx-warning">{displayMessage(error, "خطأ غير معروف في ملف الصوت.")}</p>)}
      </div>}
      {validation.valid && <div className="fx-atlas-validation-details">
        <p>الصيغة المكتشفة: <b>{validation.format}</b> · الأبعاد الفعلية: <b>{validation.actualDimensions.width}×{validation.actualDimensions.height}</b>
          {validation.declaredDimensions && <> · الأبعاد المعلنة: <b>{validation.declaredDimensions.width}×{validation.declaredDimensions.height}</b></>}
          {" "}· {validation.frameCount} إطاراً · {validation.stateCount} حالة · {validation.fps || "—"} FPS
        </p>
        {validation.states?.length > 0 && <ul>{validation.states.map((state) =>
          <li key={state.name}>{state.name}: {state.sequenceLength} موضعاً · {state.fps} FPS</li>
        )}</ul>}
        {validation.warnings?.map((warning, index) => <p key={index} className="fx-warning" role="status">{displayMessage(warning, "تحذير غير قابل للعرض.")}</p>)}
      </div>}
      {validation.valid && imagePreviewUrl && validation.parsed && previewVisible && <AtlasAnimationPreview identityFields={<div className="fx-atlas-identity-fields">
        <label>نوع الشخصية<select value={type} onChange={(event) => { setType(event.target.value); setImportProjectileId(""); setCombatSettings(current => ({ ...current, behavior: "melee", statusEffectId: "" })); setImportProjectileAttachment({ anchor: { x: 0.22, y: 0.52 }, scale: 1, flipX: false }); }}><option value="plant">نبات</option><option value="monster">وحش</option></select></label>
        <label>اسم الشخصية<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required /></label>
      </div>} previewMode="import" key={imagePreviewUrl} onClose={() => setPreviewVisible(false)} audioFiles={audioFiles} sourceWarnings={validation.parsed.warnings || []} asset={{
        id: "atlas-import-preview",
        type,
        name: name || image?.name,
        path: imagePreviewUrl,
        previewUrl: imagePreviewUrl,
        atlasFormat: validation.parsed.format,
        atlasFrames: validation.parsed.frames,
        atlasFrameConfig: validation.parsed.frameConfig,
        atlasAnimations: effectiveAnimations
      }} gameScalePercent={gameScalePercent} onGameScaleChange={changeGameScalePercent} onAnimationsChange={setEditedAnimations} belowFrameLibrary={projectileLinkSection} projectileSrc={selectedImportProjectile?.previewUrl || selectedImportProjectile?.path || ""} projectileAttachment={importProjectileId ? importProjectileAttachment : null} onProjectileAttachmentChange={setImportProjectileAttachment} onAudioFilesChange={setAudioFiles} />}
      {validation.valid && imagePreviewUrl && validation.parsed && !previewVisible && <button type="button" onClick={() => setPreviewVisible(true)}>فتح محرر Atlas</button>}
      <p className="fx-help">ينشئ Studio معرّفاً برمجياً فريداً ويسمي الملفات التابعة تلقائياً؛ اختر النوع واكتب الاسم الظاهر داخل اللعبة، أما ربط الإطارات والحركات والأصوات والقذائف فيبقى بيدك.</p>
      <button type="submit" disabled={busy || importing || !validation.valid || !name.trim() || audioErrors.length > 0}>{importing ? "جارٍ الاستيراد…" : "استيراد الشخصية"}</button>
      {message && <p className="fx-help" role="status">{displayMessage(message, "حدث خطأ أثناء استيراد Atlas.")}</p>}
    </form>
    <AtlasReimportConflictDialog
      conflict={pendingConflict}
      disabled={importing}
      onResolve={(resolution) => performAtlasImport(resolution)}
      onCancel={() => {
        setPendingConflict(null);
        setMessage("لم تتم إعادة الاستيراد؛ لم تُغيّر بيانات Atlas الحالية.");
      }}
    />
    </details>



    </div>
    <footer className="fx-atlas-dashboard-footer"><span aria-hidden="true">ⓘ</span> جميع الملفات يجب أن تكون بصيغة PNG أو WebP مع ملف JSON مطابق. ملفات الحزم الجاهزة تستخدم ZIP.</footer>
  </div>;
}
