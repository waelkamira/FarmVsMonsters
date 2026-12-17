"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import CharacterAnimationStates from "../studio/CharacterAnimationStates.jsx";
import MonsterBehaviorEditor from "../studio/single-image/MonsterBehaviorEditor.jsx";
import MonsterStatusEffectsEditor from "../studio/single-image/MonsterStatusEffectsEditor.jsx";
import "../studio/assets/[id]/animation-states.css";
import "../studio/single-image/single-image.css";
import { MONSTER_STATUS_EFFECT_DEFINITIONS, createMonsterStatusEffectProfile } from "../../game/studio/monsterStatusEffects.mjs";
import { getMonsterAnimationAvailability } from "../../game/studio/authoringProfiles.mjs";
import CutoutAnimationReview from "./CutoutAnimationReview.jsx";
import CharacterTestArena from "./CharacterTestArena.jsx";
import { getUniversalAuthoringSchema } from "../../game/studio/universalComponentRegistry.mjs";
import "./unified-authoring.css";

const EMPTY_PLANT_COMBAT = {
  behavior: "melee", energyCost: 60, hp: 150, cooldownMs: 1800, damage: 30, range: 180,
  projectileSpeed: 280, projectileHeight: 0, projectileSizePercent: 100, sizePercent: 100
};
const DEFAULT_PLANT_ANIMATION = {
  idle: { startFrame: 0, endFrame: 0, fps: 6, loop: true },
  move: { startFrame: 0, endFrame: 8, fps: 10, loop: true },
  attack: { startFrame: 0, endFrame: 8, fps: 12, loop: false }
};
function defaultPlantAnimation(asset) {
  const endFrame = Math.max(0, Number(asset.frameCount || 1) - 1);
  return {
    ...DEFAULT_PLANT_ANIMATION,
    move: { ...DEFAULT_PLANT_ANIMATION.move, endFrame },
    attack: { ...DEFAULT_PLANT_ANIMATION.attack, endFrame }
  };
}
const EMPTY_MONSTER = {
  baseArchetype: "standard", hpMultiplier: 1, speedMultiplier: 1, damageMultiplier: 1,
  attackIntervalMultiplier: 1, widthScale: 1, heightScale: 1, spawnWeight: 0, firstWave: 1
};
const EMPTY_BEHAVIOR = {
  version: 2,
  attacks: [{ id: "primary", label: "الهجوم الأساسي", kind: "melee", enabled: true, cooldownMs: 1800 }],
  events: {}
};

function ImageInspector({ asset }) {
  const canvasRef = useRef(null);
  const sheetCanvasRef = useRef(null);
  const [dimensions, setDimensions] = useState(null);
  const [frame, setFrame] = useState(0);
  const count = asset.spriteSheet === false ? 1 : Math.max(1, Number(asset.frameCount) || 1);
  const rows = asset.spriteSheet === false ? 1 : Math.max(1, Number(asset.rows) || 1);
  const columns = asset.spriteSheet === false ? 1 : Math.max(1, Number(asset.columns) || count);
  const isSheet = asset.spriteSheet !== false && (asset.spriteSheet === true || rows * columns > 1 || count > 1);
  const selectedFrame = Math.min(frame, count - 1);

  useEffect(() => {
    let active = true;
    let image = null;
    const src = asset.previewUrl || asset.path;
    if (!src) return undefined;
    image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!active) return;
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d", { willReadFrequently: true });
      if (!canvas || !context) return;
      const width = Math.max(1, Math.ceil(image.naturalWidth / columns));
      const height = Math.max(1, Math.ceil(image.naturalHeight / rows));
      canvas.width = width;
      canvas.height = height;
      const sheetCanvas = sheetCanvasRef.current;
      const sheetContext = sheetCanvas?.getContext("2d");
      if (sheetCanvas && sheetContext) {
        const scale = Math.min(260 / image.naturalWidth, 170 / image.naturalHeight, 1);
        sheetCanvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        sheetCanvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        sheetContext.drawImage(image, 0, 0, sheetCanvas.width, sheetCanvas.height);
        sheetContext.strokeStyle = "rgba(255,200,60,.9)";
        sheetContext.lineWidth = 1;
        for (let column = 1; column < columns; column += 1) {
          const x = Math.round(column * sheetCanvas.width / columns) + .5;
          sheetContext.beginPath(); sheetContext.moveTo(x, 0); sheetContext.lineTo(x, sheetCanvas.height); sheetContext.stroke();
        }
        for (let row = 1; row < rows; row += 1) {
          const y = Math.round(row * sheetCanvas.height / rows) + .5;
          sheetContext.beginPath(); sheetContext.moveTo(0, y); sheetContext.lineTo(sheetCanvas.width, y); sheetContext.stroke();
        }
        sheetContext.strokeStyle = "#ffcf57";
        sheetContext.lineWidth = 2;
        sheetContext.strokeRect((selectedFrame % columns) * sheetCanvas.width / columns, Math.floor(selectedFrame / columns) * sheetCanvas.height / rows, sheetCanvas.width / columns, sheetCanvas.height / rows);
      }
      setDimensions({ width: image.naturalWidth, height: image.naturalHeight });
      let transparency = "غير معروف";
      try {
        const probe = document.createElement("canvas");
        probe.width = Math.min(256, image.naturalWidth);
        probe.height = Math.min(256, image.naturalHeight);
        const probeContext = probe.getContext("2d", { willReadFrequently: true });
        if (!probeContext) throw new Error("Unable to inspect image transparency.");
        probeContext.drawImage(image, 0, 0, probe.width, probe.height);
        const pixels = probeContext.getImageData(0, 0, probe.width, probe.height).data;
        transparency = "معتم";
        for (let index = 3; index < pixels.length; index += 16) {
          if (pixels[index] < 255) { transparency = "تحتوي شفافية"; break; }
        }
      } catch {
        transparency = "تعذّر فحص الشفافية";
      }
      setDimensions({ width: image.naturalWidth, height: image.naturalHeight, transparency });
      let currentFrame = 0;
      const draw = () => {
        if (!active) return;
        currentFrame = selectedFrame;
        const x = (currentFrame % columns) * image.naturalWidth / columns;
        const y = Math.floor(currentFrame / columns) * image.naturalHeight / rows;
        context.clearRect(0, 0, width, height);
        context.drawImage(image, x, y, image.naturalWidth / columns, image.naturalHeight / rows, 0, 0, width, height);
      };
      draw();
    };
    image.onerror = () => { if (active) setDimensions({ error: "تعذّر تحميل صورة الأصل." }); };
    image.src = src;
    return () => {
      active = false;
      if (image) { image.onload = null; image.onerror = null; }
    };
  }, [asset.id, asset.path, asset.previewUrl, rows, columns, count, selectedFrame]);

  return <section className="fx-authoring-panel">
    <h3>الصورة المصدر والإطارات</h3>
    <div className="fx-source-inspector">
      <canvas ref={canvasRef} aria-label={"إطار المصدر " + (selectedFrame + 1)} />
      {isSheet && <canvas ref={sheetCanvasRef} aria-label="شبكة الصورة المصدر وحدود الإطارات" />}
      <div>
        <p>{dimensions?.error || (dimensions ? `${dimensions.width} × ${dimensions.height}px · ${dimensions.transparency || "فحص الشفافية…"}` : "جارٍ تحميل الصورة المصدر…")}</p>
        <p>{isSheet ? `شبكة ${rows} صفوف × ${columns} أعمدة · ${count} إطاراً` : "صورة ثابتة · إطار واحد"}</p>
        {count > 1 && <><label>الإطار المحدد
          <input type="number" min="0" max={count - 1} value={frame} onChange={(event) => setFrame(Math.max(0, Math.min(count - 1, Number(event.target.value) || 0)))} />
        </label><div><button type="button" onClick={() => setFrame((value) => (value + count - 1) % count)}>السابق</button>{" "}<button type="button" onClick={() => setFrame((value) => (value + 1) % count)}>التالي</button></div></>}
        <small>المعاينة تقرأ إحداثيات الصورة الأصلية؛ لا تقصّ الملف ولا تحفظ تغييرات عليه.</small>
      </div>
    </div>
  </section>;
}

function SavedProfileForm({ asset, profileType, profile, onSaved, readOnly, children }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [revisionConflict, setRevisionConflict] = useState(false);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("جارٍ التحقق والحفظ…");
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          id: asset.id,
          operation: "set-authoring-profile",
          profileType,
          profile,
          expectedRevision: asset.revision || 1
        })
      });
      const data = await response.json();
      if (!response.ok) {
        const error = new Error(data.error || "تعذّر حفظ الإعدادات.");
        error.code = data.code;
        throw error;
      }
      setRevisionConflict(false);
      onSaved(data.asset);
      setMessage(`تم الحفظ في الإصدار ${data.asset.revision}.`);
    } catch (error) {
      const conflicted = error.code === "STUDIO_REVISION_CONFLICT";
      setRevisionConflict(conflicted);
      setMessage(conflicted
        ? "تعارض إصدار: لم تُحفظ التعديلات. أعد تحميل أحدث حالة للتحقق منها؛ ستُفقد التعديلات المحلية غير المحفوظة."
        : error.message || "تعذّر حفظ الإعدادات.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="fx-authoring-panel" onSubmit={save}>
    {children}
    <button type="submit" disabled={busy || readOnly || asset.status === "archived"}>{busy ? "جارٍ الحفظ…" : "حفظ هذا القسم"}</button>
    {revisionConflict && <button type="button" onClick={() => { if (window.confirm("إعادة تحميل أحدث إصدار؟ ستُفقد التعديلات المحلية غير المحفوظة.")) window.location.reload(); }}>إعادة تحميل أحدث إصدار</button>}
    {message && <p role="status" aria-live="polite">{message}</p>}
  </form>;
}

function PlantAuthoring({ asset, assets, onSaved, readOnly, showProjectileTuning = true, showProjectileBinding = true }) {
  const [combat, setCombat] = useState(() => ({ ...EMPTY_PLANT_COMBAT, ...(asset.combat || {}) }));
  const [animation, setAnimation] = useState(() => ({ ...defaultPlantAnimation(asset), ...(asset.animationProfile || {}) }));
  const projectiles = assets.filter((item) => ["projectile", "plantProjectile", "monsterProjectile"].includes(item.type) && item.status !== "archived");
  const setCombatField = (field, value) => setCombat((current) => ({ ...current, [field]: value }));

  return <>
    <SavedProfileForm asset={asset} profileType="plantCombat" profile={combat} onSaved={onSaved} readOnly={readOnly}>
      <h3>ملف النبتة القتالي</h3>
      <div className="fx-authoring-fields">
        <label>نمط القتال<select value={combat.behavior || "melee"} onChange={(event) => setCombatField("behavior", event.target.value)}>
          {["projectile", "blocker", "melee", "contact", "energy"].map((item) => <option key={item} value={item}>{item}</option>)}
        </select></label>
        <label>الضرر<input type="number" min="1" max="1000" value={combat.damage ?? 30} onChange={(event) => setCombatField("damage", Number(event.target.value))} /></label>
        <label>فترة الهجوم (ms)<input type="number" min="250" max="30000" value={combat.cooldownMs ?? 1800} onChange={(event) => setCombatField("cooldownMs", Number(event.target.value))} /></label>
        <label>المدى<input type="number" min="24" max="500" value={combat.range ?? 180} onChange={(event) => setCombatField("range", Number(event.target.value))} /></label>
        <label>تكلفة الطاقة<input type="number" min="0" max="250" value={combat.energyCost ?? 60} onChange={(event) => setCombatField("energyCost", Number(event.target.value))} /></label>
        <label>الصحة<input type="number" min="1" max="5000" value={combat.hp ?? 150} onChange={(event) => setCombatField("hp", Number(event.target.value))} /></label>
        <label>الحجم (%)<input type="number" min="100" max="1000" value={combat.sizePercent ?? 100} onChange={(event) => setCombatField("sizePercent", Number(event.target.value))} /></label>
        {showProjectileTuning && <>
          <label>سرعة القذيفة<input type="number" min="60" max="1200" value={combat.projectileSpeed ?? 280} onChange={(event) => setCombatField("projectileSpeed", Number(event.target.value))} /></label>
          <label>ارتفاع مسار القذيفة<input type="number" min="-300" max="300" value={combat.projectileHeight ?? 0} onChange={(event) => setCombatField("projectileHeight", Number(event.target.value))} /></label>
          <label>حجم القذيفة (%)<input type="number" min="25" max="200" value={combat.projectileSizePercent ?? 100} onChange={(event) => setCombatField("projectileSizePercent", Number(event.target.value))} /></label>
          <label>إزاحة الإطلاق X<input type="number" min="-300" max="300" value={combat.projectileLaunchOffsetX ?? 14} onChange={(event) => setCombatField("projectileLaunchOffsetX", Number(event.target.value))} /></label>
          <label>إزاحة الإطلاق Y<input type="number" min="-300" max="300" value={combat.projectileLaunchOffsetY ?? -30} onChange={(event) => setCombatField("projectileLaunchOffsetY", Number(event.target.value))} /></label>
        </>}
        <label>مرجع تأثير الحالة<select value={combat.statusEffectId || ""} onChange={(event) => setCombatField("statusEffectId", event.target.value || null)}>
          <option value="">لا يوجد</option>{MONSTER_STATUS_EFFECT_DEFINITIONS.map((effect) => <option key={effect.id} value={effect.id}>{effect.label} · {effect.id}</option>)}
        </select></label>
        {showProjectileBinding && combat.behavior === "projectile" && <label>أصل القذيفة<select value={combat.projectile?.id || ""} onChange={(event) => {
          const projectile = projectiles.find((item) => item.id === event.target.value);
          setCombatField("projectile", projectile ? { id: projectile.id, path: projectile.path, filename: projectile.filename, frameCount: projectile.frameCount || 1, rows: projectile.rows || 1, columns: projectile.columns || 1 } : null);
        }}><option value="">اختر قذيفة مسجلة</option>{projectiles.map((item) => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}</select></label>}
      </div>
    </SavedProfileForm>
    {asset.spriteSheet && !asset.rigProfile && <SavedProfileForm asset={asset} profileType="plantAnimation" profile={animation} onSaved={onSaved} readOnly={readOnly}>
      <h3>مقاطع حركة Sprite Sheet</h3>
      <div className="fx-authoring-fields">
        {["idle", "move", "attack"].map((state) => <fieldset key={state}><legend>{state}</legend>
          {["startFrame", "endFrame", "fps"].map((field) => <label key={field}>{field}<input type="number" min={field === "fps" ? 1 : 0} max={field === "fps" ? 30 : Math.max(0, Number(asset.frameCount || 1) - 1)} value={animation[state]?.[field] ?? 0}
            onChange={(event) => setAnimation((current) => {
              const nextClip = { ...(current[state] || {}), [field]: Number(event.target.value) };
              if (field !== "fps") delete nextClip.frameDurationsMs;
              return { ...current, [state]: nextClip };
            })} /></label>)}
        </fieldset>)}
      </div>
    </SavedProfileForm>}
    <CharacterAnimationStates asset={asset} onSaved={onSaved} readOnly={readOnly || asset.status === "archived"} />
  </>;
}

function AnimationAvailability({ asset, onSaved, readOnly }) {
  const cutout = asset.cutoutRigProfile;
  const singleImage = asset.singleImageProfile?.mode === "single-image";
  const availability = getMonsterAnimationAvailability(asset);
  return <section className="fx-authoring-panel">
    <h3>حالات الحركة المتاحة</h3>
    {cutout || singleImage ? <ul>
      {availability.map(({ id, status, fallback }) => {
        const label = status === "available" ? (cutout ? "مراجعة مكتملة" : "متاحة") : status === "pending" ? "تحتاج للمراجعة" : "غير موجودة";
        const fallbackLabel = fallback === "base-image"
          ? "fallback وقت التشغيل: الصورة الأساسية (ليست حركة مؤلفة)"
          : fallback ? `fallback وقت التشغيل: ${fallback} (ليست حركة مؤلفة)` : status !== "available" && cutout ? "لا يوجد fallback متاح" : "";
        return <li key={id}>{id}: {label}{status !== "available" && fallbackLabel ? " · " + fallbackLabel : ""}</li>;
      })}
    </ul> : <ul>{availability.some((state) => state.status !== "missing")
      ? availability.filter((state) => state.status !== "missing").map((state) => <li key={state.id}>{state.id}: {state.status === "available" ? "متاحة" : "تحتاج للمراجعة"}</li>)
      : <li>لا توجد حالات حركة مرفوعة لهذا الأصل.</li>}</ul>}
    <CutoutAnimationReview key={`${asset.id}:${asset.revision || 1}`} asset={asset} onSaved={onSaved} readOnly={readOnly} />
    {asset.rigProfile && <div><p>مقاطع الـSkeletal Rig المؤلفة (منفصلة عن Sprite Sheets وCutout Rig):</p>
      <ul>{(asset.rigProfile.clips || []).length
        ? asset.rigProfile.clips.map((clip) => <li key={clip.id}>{clip.id} · {clip.durationMs}ms · {clip.fps} FPS</li>)
        : <li>لا توجد مقاطع مؤلفة في هذا الـRig.</li>}</ul>
    </div>}
  </section>;
}

function MonsterAuthoring({ asset, assets, onSaved, onRefreshAssets, readOnly, showAnimationAvailability = true, showProjectileBinding = true, showCombatSettings = true, showBehaviorAttacks = true, unifiedAttacks = null }) {
  const [combat, setCombat] = useState(() => ({
    mode: asset.combat?.mode === "projectile" ? "projectile" : "melee",
    hp: asset.combat?.hp ?? 150, damage: asset.combat?.damage ?? 30,
    cooldownMs: asset.combat?.cooldownMs ?? 1800, range: asset.combat?.range ?? 500,
    ...(asset.combat || {})
  }));
  const [profile, setProfile] = useState(() => ({ ...EMPTY_MONSTER, ...(asset.monsterProfile || {}) }));
  const [behavior, setBehavior] = useState(() => asset.monsterProductionProfile?.behavior || asset.monsterBehavior || EMPTY_BEHAVIOR);
  const [statusEffects, setStatusEffects] = useState(() => createMonsterStatusEffectProfile(asset.monsterStatusEffects || {}));
  const projectiles = useMemo(() => assets.filter((item) => ["projectile", "plantProjectile", "monsterProjectile"].includes(item.type) && item.status !== "archived"), [assets]);
  const audio = useMemo(() => assets.filter((item) => item.type === "audio" && item.status !== "archived"), [assets]);
  const motionStates = useMemo(() => {
    const uploaded = [
      ...(asset.animationStates || []).map((state) => ({ id: state.id, label: state.name || state.id })),
      ...Object.entries(asset.stateAnimations || {}).map(([id]) => ({ id, label: id + " · uploaded" }))
    ];
    return [...new Map([...uploaded, ...((asset.cutoutRigProfile?.reviewedAnimations || []).map((id) => ({ id, label: id + " · reviewed" })))].map((state) => [state.id, state])).values()];
  }, [asset.animationStates, asset.stateAnimations, asset.cutoutRigProfile]);

  return <>
    {showAnimationAvailability && <AnimationAvailability asset={asset} onSaved={onSaved} readOnly={readOnly} />}
    {!atlasVariant && !asset.cutoutRigProfile && asset.singleImageProfile?.mode !== "single-image" && <CharacterAnimationStates asset={asset} onSaved={onSaved} readOnly={readOnly || asset.status === "archived"} />}
    {showCombatSettings&&<SavedProfileForm asset={asset} profileType="monsterCombat" profile={combat} onSaved={onSaved} readOnly={readOnly}>
      <h3>قيم قتال الوحش</h3>
      <div className="fx-authoring-fields">
        {["hp", "damage", "cooldownMs", "range"].map((field) => <label key={field}>{field}<input type="number" value={combat[field]} onChange={(event) => setCombat((current) => ({ ...current, [field]: Number(event.target.value) }))} /></label>)}
        <label>نمط الهجوم<select value={combat.mode} onChange={(event) => setCombat((current) => ({ ...current, mode: event.target.value }))}><option value="melee">قريب</option><option value="projectile">مقذوف</option></select></label>
        {showProjectileBinding && combat.mode === "projectile" && <label>القذيفة المسجلة<select value={combat.projectile?.id || ""} onChange={(event) => {
          const projectile = projectiles.find((item) => item.id === event.target.value);
          setCombat((current) => ({ ...current, projectile: projectile ? { id: projectile.id, path: projectile.path, managed: true } : null }));
        }}><option value="">اختر قذيفة</option>{projectiles.map((item) => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}</select></label>}
      </div>
    </SavedProfileForm>}
    <SavedProfileForm asset={asset} profileType="monsterProfile" profile={profile} onSaved={onSaved} readOnly={readOnly}>
      <h3>ملف سلوك القتال</h3>
      <div className="fx-authoring-fields">
        <label>الفئة<select value={profile.baseArchetype} onChange={(event) => setProfile((current) => ({ ...current, baseArchetype: event.target.value }))}>{["standard", "tank", "fast", "ranged", "armored", "boss"].map((item) => <option key={item}>{item}</option>)}</select></label>
        {["hpMultiplier", "speedMultiplier", "damageMultiplier", "attackIntervalMultiplier"].map((field) => <label key={field}>{field}<input type="number" min=".25" max="4" step=".05" value={profile[field]} onChange={(event) => setProfile((current) => ({ ...current, [field]: Number(event.target.value) }))} /></label>)}
      </div>
    </SavedProfileForm>
    <SavedProfileForm asset={asset} profileType="monsterBehavior" profile={behavior} onSaved={onSaved} readOnly={readOnly}>
      <h3>أحداث وسلوك الهجوم</h3>
      <MonsterBehaviorEditor key={asset.id} value={behavior} unifiedAttacks={unifiedAttacks} showAttackConfig={showBehaviorAttacks} showProjectileUpload={showBehaviorAttacks} onChange={setBehavior} customMotionStates={motionStates} audioAssets={audio} projectileAssets={projectiles} onAudioUploaded={onRefreshAssets} onProjectileUploaded={onRefreshAssets} previewSrc={asset.previewUrl || asset.path} busy={readOnly || asset.status === "archived"} />
    </SavedProfileForm>
    <SavedProfileForm asset={asset} profileType="monsterStatusEffects" profile={statusEffects} onSaved={onSaved} readOnly={readOnly}>
      <h3>ملف حالات اللعب</h3>
      <p>حالات اللعب منفصلة عن مؤثرات VFX التجميلية في مكتبة التأثيرات أعلاه.</p>
      <MonsterStatusEffectsEditor value={statusEffects} selectedId={MONSTER_STATUS_EFFECT_DEFINITIONS[0]?.id} onChange={setStatusEffects} disabled={readOnly} />
    </SavedProfileForm>
  </>;
}

function UniversalComponentField({ label, type, value, onChange, disabled }) {
  const descriptor = typeof type === "object" ? type : { type: String(type).startsWith("enum:") ? "enum" : String(type), allowed: String(type).startsWith("enum:") ? String(type).slice(5).split("|") : undefined };
  if (descriptor.type === "enum") {
    const options = descriptor.allowed || [];
    return <label><span>{label}</span><select disabled={disabled} value={value ?? options[0]} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>;
  }
  if (descriptor.type === "number") {
    return <label><span>{label}</span><input type="number" min={descriptor.min} max={descriptor.max} disabled={disabled} value={value ?? ""} onChange={(event) => onChange(event.target.value === "" ? undefined : Number(event.target.value))} /></label>;
  }
  if (descriptor.type === "attachmentPoint") {
    const point = value && typeof value === "object" ? value : { x: 0, y: 0 };
    return <fieldset><legend>{label}</legend><label><span>x</span><input type="number" disabled={disabled} value={point.x ?? 0} onChange={(event) => onChange({ ...point, x: Number(event.target.value) })} /></label><label><span>y</span><input type="number" disabled={disabled} value={point.y ?? 0} onChange={(event) => onChange({ ...point, y: Number(event.target.value) })} /></label></fieldset>;
  }
  if (descriptor.type === "stringList") {
    return <label><span>{label}</span><input disabled={disabled} value={Array.isArray(value) ? value.join(", ") : ""} onChange={(event) => onChange(event.target.value.split(",").map((item) => item.trim()).filter(Boolean))} /></label>;
  }
  if (["animationStates", "rigParts", "optionalSpriteSheet"].includes(descriptor.type)) {
    return <label><span>{label}</span><textarea rows={5} disabled={disabled} value={value == null ? "" : typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)} onChange={(event) => {
      if (!event.target.value.trim()) { onChange(undefined); return; }
      try { onChange(JSON.parse(event.target.value)); } catch {}
    }} /></label>;
  }
  return <label><span>{label}</span><input disabled={disabled} value={value ?? ""} onChange={(event) => onChange(event.target.value)} /></label>;
}

function UniversalComponentEditor({ asset, onSaved, readOnly }) {
  const schemas = useMemo(() => getUniversalAuthoringSchema(asset), [asset]);
  const [components, setComponents] = useState(() => schemas.map((component) => ({
    id: component.id,
    type: component.type,
    config: JSON.parse(JSON.stringify(component.config || {}))
  })));

  function updateConfig(componentId, field, next) {
    setComponents((current) => current.map((component) => component.id === componentId
      ? { ...component, config: { ...component.config, [field]: next } }
      : component));
  }

  return <SavedProfileForm asset={asset} profileType="universalComponents" profile={components} onSaved={onSaved} readOnly={readOnly}>
    <h3>Universal components</h3>
    <p>تُنشأ الحقول من Schema المسجل للحزمة، مع دعم القيم المتداخلة والقوائم والتركيبات المتعددة.</p>
    <div className="fx-universal-component-grid">
      {schemas.map((schema) => {
        const edited = components.find((component) => component.id === schema.id) || schema;
        return <article key={schema.id} className="fx-universal-component-card">
          <b>{schema.title}</b>
          <small>{schema.type} · {schema.id}</small>
          {Object.entries(schema.fields).map(([field, type]) => (
            <UniversalComponentField
              key={field}
              label={field}
              type={type}
              value={edited.config?.[field]}
              disabled={readOnly}
              onChange={(next) => updateConfig(schema.id, field, next)}
            />
          ))}
        </article>;
      })}
    </div>
  </SavedProfileForm>;
}

export default function TypeSpecificAuthoring({ asset, assets, onSaved, onRefreshAssets, readOnly, variant = "full" }) {
  if (!asset) return null;
  const atlasVariant = variant === "atlas";
  return <div className="fx-unified-authoring" key={`${asset.id}:${asset.revision || 1}`}>
    {!atlasVariant && <ImageInspector asset={asset} />}
    {!atlasVariant && ["plant", "monster"].includes(asset.type) && <CharacterTestArena asset={asset} />}
    {atlasVariant && asset.type === "monster" && <details className="fx-authoring-card">
      <summary>اختبار الوحش في ساحة المعركة</summary>
      <CharacterTestArena asset={asset} />
    </details>}
    {getUniversalAuthoringSchema(asset).length > 0 && (
      <UniversalComponentEditor asset={asset} onSaved={onSaved} readOnly={readOnly} />
    )}
    {asset.type === "plant"
      ? <PlantAuthoring asset={asset} assets={assets} onSaved={onSaved} readOnly={readOnly} showProjectileTuning={!atlasVariant} showProjectileBinding={!atlasVariant} />
      : asset.type === "monster"
        ? <MonsterAuthoring asset={asset} assets={assets} onSaved={onSaved} onRefreshAssets={onRefreshAssets} readOnly={readOnly} showAnimationAvailability={!atlasVariant} showProjectileBinding={!atlasVariant} showCombatSettings={!atlasVariant} showBehaviorAttacks={!atlasVariant} unifiedAttacks={atlasVariant ? asset.unifiedCombatProfile?.attacks || [] : null} />
        : null}
  </div>;
}
