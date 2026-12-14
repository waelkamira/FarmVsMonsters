"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { normalizeAtlasId, atlasFileStem, validateAtlasFiles, atlasValidationFailure, uploadAtlasFiles, isAtlasReimportConflict } from "./atlasImportClient.mjs";
import AtlasFolderImport from "./AtlasFolderImport.jsx";
import AtlasPackageImport from "./AtlasPackageImport.jsx";
import AtlasAnimationPreview from "./AtlasImportAnimationPreview.jsx";
import AtlasReimportConflictDialog from "./AtlasReimportConflictDialog.jsx";
import { getAtlasAudioStates, getAtlasAudioValidationErrors } from "../../game/studio/atlasAudioCues.mjs";
import FxProjectileLibrary from "./FxProjectileLibrary.jsx";
import CharacterTestArena from "./CharacterTestArena.jsx";
import MonsterTestArena from "../studio/single-image/MonsterTestArena.jsx";
import TypeSpecificAuthoring from "./TypeSpecificAuthoring.jsx";
import { isPlantTestRecordValidFor } from "../../game/studio/plantTestLifecycle.mjs";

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
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [image, setImage] = useState(null);
  const [metadata, setMetadata] = useState(null);
  const [animations, setAnimations] = useState(null);
  const [validation, setValidation] = useState({ valid: false, message: "اختر صورة Atlas وملف JSON مطابقاً لها." });
  const [editedAnimations, setEditedAnimations] = useState(null);
  const effectiveAnimations = useMemo(() => editedAnimations ?? validation.parsed?.animations ?? {}, [editedAnimations, validation.parsed?.animations]);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [pendingConflict, setPendingConflict] = useState(null);
  const existingIds = useMemo(() => new Set((assets || []).map((asset) => asset.id)), [assets]);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [audioFiles, setAudioFiles] = useState([]);
  const [previewVisible, setPreviewVisible] = useState(true);
  const [activeCharacterId, setActiveCharacterId] = useState("");
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const selectableCharacters = useMemo(() => (assets || []).filter((asset) => ["plant", "monster"].includes(asset.type) && asset.status !== "archived"), [assets]);
  const selectedCharacter = selectableCharacters.find((asset) => asset.id === activeCharacterId) || selectableCharacters[0] || null;
  const plantTestPassed = selectedCharacter?.type === "plant" && isPlantTestRecordValidFor(selectedCharacter.plantTestProfile?.testRecord, selectedCharacter);
  const existingAssetForId = useMemo(() => (assets || []).find((asset) => asset.id === id.trim()), [assets, id]);
  const savedScale = Number(existingAssetForId?.combat?.sizePercent);
  const defaultGameScalePercent = Number.isFinite(savedScale) && savedScale >= 100 && savedScale <= 1000 ? Math.round(savedScale) : 100;
  const [gameScaleSelection, setGameScaleSelection] = useState(null);
  const gameScaleEdited = gameScaleSelection?.id === id.trim() && Number.isFinite(gameScaleSelection.value);
  const gameScalePercent = gameScaleEdited ? gameScaleSelection.value : defaultGameScalePercent;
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
    setGameScaleSelection({ id: id.trim(), value: Math.max(100, Math.min(1000, Math.round(Number(value) || 100))) });
  }

  async function performAtlasImport(atlasEditResolution = null) {
    const replaceExisting = existingIds.has(id.trim());
    if (!validation.valid || !image || !metadata || audioErrors.length) return;
    if (replaceExisting && !atlasEditResolution &&
        !window.confirm("سيُحفظ إصدار جديد من Atlas. تظل إعدادات FX والقتال وتاريخ Studio محفوظة في سجل الإصدارات. هل تريد المتابعة؟")) return;
    setImporting(true);
    setMessage(atlasEditResolution ? "جارٍ تطبيق قرار التعارض والحفظ كمسودة…" : "جارٍ التحقق والحفظ كمسودة…");
    try {
      const result = await uploadAtlasFiles({
        type, id, name, image, metadata, animations, audioFiles, gameScalePercent, gameScaleEdited,
        parsedAnimations: effectiveAnimations,
        animationDraftEdited: editedAnimations !== null,
        validation
      }, replaceExisting, atlasEditResolution);
      setPendingConflict(null);
      setMessage("تم استيراد " + (result.asset?.name || id) + " كمسودة مع حفظ مصادر Atlas الأصلية.");
      setImage(null);
      setImagePreviewUrl("");
      setMetadata(null);
      setAnimations(null);
      setEditedAnimations(null);
      for (const url of audioPreviewUrls.current) URL.revokeObjectURL(url);
      audioPreviewUrls.current.clear();
      setAudioFiles([]);
      setId("");
      setGameScaleSelection(null);
      setName("");
      for (const inputId of ["fx-atlas-image", "fx-atlas-json", "fx-atlas-animations", "fx-atlas-audio"]) {
        const input = document.getElementById(inputId);
        if (input) input.value = "";
      }
      await onImported(result.asset?.id || id.trim());
      setActiveCharacterId(result.asset?.id || id.trim());
    } catch (error) {
      if (isAtlasReimportConflict(error)) {
        setPendingConflict(error);
        setMessage("");
      } else {
        setPendingConflict(null);
        setMessage(displayMessage(error, "تعذر استيراد Atlas."));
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
    if (next && !id) setId(normalizeAtlasId(next.name));
    if (next && !name) setName(atlasFileStem(next.name).replace(/[-_]+/g, " "));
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

  async function runCharacterAction(character, operation) {
    if (!character) return;
    setWorkflowBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: character.id, operation })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر تنفيذ الإجراء.");
      setMessage(operation === "prepare-test" ? "تم تجهيز الشخصية للاختبار داخل BattleScene." : data.message || "تم إرسال طلب الاعتماد إلى مركز الإصدار.");
      await onImported(character.id);
    } catch (error) {
      setMessage(error.message || "تعذر تنفيذ الإجراء.");
    } finally {
      setWorkflowBusy(false);
    }
  }

  const duplicate = Boolean(id && existingIds.has(id.trim()));
  return <div className="fx-atlas-import-dashboard">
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
    <section id="atlas-character-import" className="fx-panel fx-atlas-import fx-atlas-dashboard-card fx-atlas-dashboard-atlas" aria-labelledby="fx-atlas-import-title">
    <div className="fx-panel-heading"><div><small>الخطوة 1 · الشخصية وملفاتها</small><h2 id="fx-atlas-import-title">استيراد أطلس الشخصية</h2></div><span>PNG / WebP + JSON</span></div>
    <p className="fx-help">يدعم TexturePacker وPhaser وJSON الشبكة الصريحة وAtlas المقتطع من extract_atlas_small.py؛ تُقرأ الإحداثيات والإزاحات الفعلية دون افتراض شبكة موحّدة.</p>
    <form className="fx-upload-form" onSubmit={importAtlas}>
      <label>نوع الشخصية<select value={type} onChange={(event) => setType(event.target.value)}><option value="plant">نبات</option><option value="monster">وحش</option></select></label>
      <label>اسم الشخصية<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required /></label>
      <label>المعرّف البرمجي<input value={id} onChange={(event) => setId(event.target.value.toLowerCase())} maxLength={64} required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
      {duplicate && <p className="fx-help fx-warning" role="alert">هذا المعرّف موجود. يلزم تأكيد صريح؛ سيُنشأ إصدار جديد وتُحفظ إعدادات FX والقتال الحالية في سجل الإصدارات.</p>}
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
      {validation.valid && imagePreviewUrl && validation.parsed && previewVisible && <AtlasAnimationPreview previewMode="import" key={imagePreviewUrl} onClose={() => setPreviewVisible(false)} audioFiles={audioFiles} sourceWarnings={validation.parsed.warnings || []} asset={{
        id: "atlas-import-preview",
        type,
        name: name || id || image?.name,
        path: imagePreviewUrl,
        previewUrl: imagePreviewUrl,
        atlasFormat: validation.parsed.format,
        atlasFrames: validation.parsed.frames,
        atlasFrameConfig: validation.parsed.frameConfig,
        atlasAnimations: effectiveAnimations
      }} gameScalePercent={gameScalePercent} onGameScaleChange={changeGameScalePercent} onAnimationsChange={setEditedAnimations} onAudioFilesChange={setAudioFiles} />}
      {validation.valid && imagePreviewUrl && validation.parsed && !previewVisible && <button type="button" onClick={() => setPreviewVisible(true)}>فتح محرر Atlas</button>}
      <p className="fx-help">تُحفظ ملفات الصورة وJSON الأصلية دون تعديل؛ إعادة الاستيراد لمعرّف موجود تتطلب تأكيداً صريحاً وتنشئ إصداراً جديداً مع إبقاء سجل Studio.</p>
      <button type="submit" disabled={busy || importing || !validation.valid || !id || audioErrors.length > 0}>{importing ? "جارٍ الاستيراد…" : duplicate ? "إعادة الاستيراد مع حفظ المسودة" : "استيراد الشخصية"}</button>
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
    </section>
    <details id="atlas-package-import" className="fx-atlas-batch-import fx-atlas-dashboard-card fx-atlas-dashboard-package">
      <summary><strong>استيراد حزمة تعريف جاهزة</strong></summary>
      <AtlasPackageImport busy={busy || importing} onImported={async (importedId) => { setActiveCharacterId(importedId); await onImported(importedId); }} />
    </details>
    <details id="atlas-projectile-link" className="fx-atlas-dashboard-accordion fx-atlas-dashboard-projectile-accordion">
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

    {selectedCharacter && <details id="atlas-character-authoring" className="fx-atlas-dashboard-accordion fx-atlas-dashboard-authoring">
      <summary><span><small>إعدادات الشخصية</small><strong>القتال والحركات والسلوك</strong></span></summary>
      <section className="fx-panel fx-atlas-dashboard-card fx-atlas-character-authoring-panel">
        <TypeSpecificAuthoring
          variant="atlas"
          asset={selectedCharacter}
          assets={assets || []}
          readOnly={busy || importing || workflowBusy}
          onSaved={async (updated) => { if (updated?.id) setActiveCharacterId(updated.id); setMessage("تم حفظ إعدادات الشخصية وتحديث المحرر من الإصدار الجديد."); await onImported(updated?.id || selectedCharacter.id); }}
          onRefreshAssets={async () => onImported(selectedCharacter.id)}
        />
      </section>
    </details>}

    {selectedCharacter && <section className="fx-panel fx-atlas-dashboard-card fx-atlas-character-workflow" aria-labelledby="fx-atlas-test-title">
      <div className="fx-panel-heading"><div><small>الخطوة الأخيرة · الاختبار والجاهزية</small><h2 id="fx-atlas-test-title">اختبار الشخصية وحفظ حالتها</h2></div><span>{selectedCharacter.status === "published" ? "منشور" : selectedCharacter.status === "testing" ? "قيد الاختبار" : "مسودة"}</span></div>
      <div className="fx-atlas-workflow-toolbar">
        <label>الشخصية النشطة<select value={selectedCharacter.id} onChange={(event) => setActiveCharacterId(event.target.value)}>
          {selectableCharacters.map((asset) => <option key={asset.id} value={asset.id}>{asset.type === "monster" ? "وحش" : "نبتة"} · {asset.name || asset.id}</option>)}
        </select></label>
        {selectedCharacter.type === "plant" && selectedCharacter.status === "draft" && <button type="button" disabled={workflowBusy || busy || importing} onClick={() => runCharacterAction(selectedCharacter, "prepare-test")}>{workflowBusy ? "جارٍ التجهيز…" : "تجهيز للاختبار داخل اللعبة"}</button>}
      </div>
      {selectedCharacter.type === "monster"
        ? <MonsterTestArena asset={selectedCharacter} onAssetUpdated={onImported} />
        : selectedCharacter.status === "testing" ? <>
          <CharacterTestArena
            key={`${selectedCharacter.id}:${selectedCharacter.revision || 1}:${selectedCharacter.plantTestProfile?.activeTestSession?.id || "no-session"}`}
            asset={selectedCharacter}
            managedTest
            onAssetUpdated={onImported}
          />
          {plantTestPassed && <div className="fx-atlas-plant-test-gate">
            <span role="status">اجتاز النبات اختباره المرتبط ببصمة الإعدادات الحالية.</span>
            {selectedCharacter.releaseRequest?.scope === "local-release-center"
              ? <b>تم حفظ طلب الاعتماد محلياً.</b>
              : <button type="button" disabled={workflowBusy || busy || importing} onClick={() => runCharacterAction(selectedCharacter, "request-publish")}>{workflowBusy ? "جارٍ الإرسال…" : "طلب اعتماد بعد نجاح الاختبار"}</button>}
          </div>}
          {!plantTestPassed && <p className="fx-help" role="status">لن يظهر طلب الاعتماد قبل حفظ نتيجة ناجحة في سجل Studio على الخادم.</p>}
        </>
        : <div className="fx-atlas-projectile-empty-state"><strong>ابدأ الاختبار من BattleScene</strong><p>جهّز النبات أولاً؛ بعدها تظهر ساحة اللعبة الفعلية وتسجّل أحداثه في سجل Studio.</p></div>}
      {message && <p className="fx-help" role="status" aria-live="polite">{message}</p>}
    </section>}

    </div>
    <footer className="fx-atlas-dashboard-footer"><span aria-hidden="true">ⓘ</span> جميع الملفات يجب أن تكون بصيغة PNG أو WebP مع ملف JSON مطابق. ملفات الحزم الجاهزة تستخدم ZIP.</footer>
  </div>;
}
