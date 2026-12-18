"use client";

import { useMemo, useState } from "react";
import { createDefaultUnifiedMonsterCombatProfile, normalizeUnifiedMonsterCombatProfile } from "../../game/studio/unifiedMonsterCombatProfile.mjs";

function NumberField({ label, value, onChange, min, max, step = 1, disabled = false }) {
  return <label>{label}<input type="number" value={value ?? ""} min={min} max={max} step={step} disabled={disabled}
    onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}/></label>;
}

function TextField({ label, value, onChange, placeholder = "", disabled = false }) {
  return <label>{label}<input type="text" dir="auto" value={value ?? ""} placeholder={placeholder} disabled={disabled}
    onChange={(event) => onChange(event.target.value)}/></label>;
}

function SelectField({ label, value, options, onChange, disabled = false }) {
  return <label>{label}<select value={value ?? ""} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
    {options.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
  </select></label>;
}

function JsonField({ label, value, onChange, disabled = false }) {
  const serialized = JSON.stringify(value ?? null, null, 2);
  const [text, setText] = useState(serialized);
  return <label>{label}<textarea rows={3} dir="ltr" spellCheck={false} disabled={disabled}
    value={text}
    onChange={(event) => {
      const next = event.target.value;
      setText(next);
      try { onChange(JSON.parse(next)); } catch {}
    }}/></label>;
}

function StateClipFields({ label, value, onChange, disabled }) {
  const clip = value || {};
  return <fieldset className="fx-unified-attack-fields">
    <legend>{label}</legend>
    <div className="fx-atlas-combat-grid">
      <NumberField label="بداية الإطار" value={clip.startFrame} min={1} onChange={(next) => onChange({ ...clip, startFrame: next })} disabled={disabled}/>
      <NumberField label="نهاية الإطار" value={clip.endFrame} min={1} onChange={(next) => onChange({ ...clip, endFrame: next })} disabled={disabled}/>
      <NumberField label="إطار الوضع الثابت" value={clip.stillFromFrame} min={1} onChange={(next) => onChange({ ...clip, stillFromFrame: next })} disabled={disabled}/>
    </div>
  </fieldset>;
}

function createAttack(id, asset) {
  const base = createDefaultUnifiedMonsterCombatProfile(asset).attacks[0];
  return { ...base, id, clip: { ...base.clip, file: "" } };
}

export default function UnifiedMonsterCombatEditor({ asset, assets = [], onSaved = () => {}, disabled = false }) {
  const [profile, setProfile] = useState(() => asset?.unifiedCombatProfile || createDefaultUnifiedMonsterCombatProfile(asset));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const projectiles = useMemo(() => assets.filter((item) =>
    ["projectile", "plantProjectile", "monsterProjectile"].includes(item.type) && item.status !== "archived"
  ), [assets]);

  if (!asset || asset.type !== "monster") return null;

  function patchRoot(key, value) {
    setProfile((current) => ({ ...current, [key]: value }));
  }
  function patchMovement(key, value) {
    setProfile((current) => ({ ...current, movement: { ...current.movement, [key]: value } }));
  }
  function patchClips(key, value) {
    setProfile((current) => ({ ...current, clips: { ...current.clips, [key]: value } }));
  }
  function patchStateClip(key, value) {
    setProfile((current) => ({ ...current, clips: { ...current.clips, states: { ...current.clips.states, [key]: value } } }));
  }
  function patchAttack(id, update) {
    setProfile((current) => {
      const attacks = current.attacks.map((attack) => attack.id === id ? update(attack) : attack);
      const changed = attacks.find((attack) => attack.id === id);
      const clips = current.clips.stateSource === id && changed
        ? { ...current.clips, file: changed.clip.file, fps: changed.clip.fps }
        : current.clips;
      return { ...current, attacks, clips };
    });
  }
  function addAttack() {
    const nextId = "attack-" + (profile.attacks.length + 1);
    setProfile((current) => ({ ...current, attacks: [...current.attacks, createAttack(nextId, asset)] }));
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("جارٍ التحقق من إعدادات القتال الموحد…");
    try {
      const normalized = normalizeUnifiedMonsterCombatProfile(profile, asset, assets);
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          id: asset.id,
          operation: "set-authoring-profile",
          profileType: "unifiedMonsterCombat",
          profile: normalized,
          expectedRevision: asset.revision || 1
        })
      });
      const data = await response.json();
      if (!response.ok) {
        const failure = new Error(data.error || "تعذر حفظ إعدادات القتال الموحد.");
        failure.code = data.code;
        throw failure;
      }
      onSaved(data.asset);
      setProfile(data.asset.unifiedCombatProfile || normalized);
      setMessage("تم حفظ إعدادات القتال الموحد في مسودة الوحش.");
    } catch (failure) {
      setError(failure.message || "تعذر حفظ إعدادات القتال الموحد.");
      setMessage("");
    } finally {
      setBusy(false);
    }
  }

  return <form className="fx-authoring-panel fx-unified-monster-combat" onSubmit={save}>
    <h3>محرك القتال الموحد · الوحش</h3>
    <p className="fx-help">كل قيمة هنا إعداد محفوظ قابل للتعديل. تُشغّل حركات Atlas المستوردة مباشرة، ولا تحتاج إلى ملفات فيديو منفصلة.</p>

    <fieldset className="fx-unified-attack-fields">
      <legend>الاستهداف والتصادم والحركة</legend>
      <div className="fx-atlas-combat-grid">
        <SelectField label="طريقة الاستهداف" value={profile.targeting?.mode || "nearest"} options={[["nearest","أقرب هدف"]]}
          onChange={(next) => patchRoot("targeting", { ...profile.targeting, mode: next })} disabled={disabled}/>
        <label>داخل المسار فقط<input type="checkbox" checked={profile.targeting?.laneOnly !== false} disabled={disabled}
          onChange={(event) => patchRoot("targeting", { ...profile.targeting, laneOnly: event.target.checked })}/></label>
        <label>استهداف النباتات الدفاعية فقط<input type="checkbox" checked={profile.targeting?.blockersOnly !== false} disabled={disabled}
          onChange={(event) => patchRoot("targeting", { ...profile.targeting, blockersOnly: event.target.checked })}/></label>
        <NumberField label="عرض التصادم (%)" value={profile.collision?.widthPct} min={1} max={200}
          onChange={(next) => patchRoot("collision", { ...profile.collision, widthPct: next })} disabled={disabled}/>
        <NumberField label="إزاحة التصادم X (%)" value={profile.collision?.offsetXPct} min={-100} max={100}
          onChange={(next) => patchRoot("collision", { ...profile.collision, offsetXPct: next })} disabled={disabled}/>
        <NumberField label="التبريد العام (ms)" value={profile.globalCooldownMs ?? 0} min={0} max={120000}
          onChange={(next) => patchRoot("globalCooldownMs", next)} disabled={disabled}/>
        <label>يمكنه الحركة<input type="checkbox" checked={profile.movement?.canMove === true} disabled={disabled}
          onChange={(event) => patchMovement("canMove", event.target.checked)}/></label>
        <label>يتوقف أثناء الهجوم<input type="checkbox" checked={profile.movement?.stopWhenAttacking !== false} disabled={disabled}
          onChange={(event) => patchMovement("stopWhenAttacking", event.target.checked)}/></label>
        <label>استئناف الحركة بعد فقد الهدف<input type="checkbox" checked={profile.movement?.resumeAfterTargetLost !== false} disabled={disabled}
          onChange={(event) => patchMovement("resumeAfterTargetLost", event.target.checked)}/></label>
        {["onNoTarget","onOutOfRange","onAllOnCooldown"].map((field) => <SelectField key={field}
          label={{ onNoTarget:"عند عدم وجود هدف", onOutOfRange:"عند الخروج من المدى", onAllOnCooldown:"عند تبريد كل الهجمات" }[field]}
          value={profile.movement?.[field] || "advance"} options={[["advance","يتقدم"],["hold","يثبت"],["wait","ينتظر"]]}
          onChange={(next) => patchMovement(field, next)} disabled={disabled}/>)}
      </div>
    </fieldset>

    <fieldset className="fx-unified-attack-fields">
      <legend>مقطع الحالات الأساسية</legend>
      <div className="fx-atlas-combat-grid">
        <TextField label="ملف حالات خارجي (اختياري)" value={profile.clips?.file || ""} placeholder="اختياري — حركات Atlas هي المصدر الأساسي"
          onChange={(next) => patchClips("file", next)} disabled={disabled}/>
        <NumberField label="FPS" value={profile.clips?.fps} min={1} max={120} onChange={(next) => patchClips("fps", next)} disabled={disabled}/>
        <NumberField label="مدة الفيديو (ثانية)" value={profile.clips?.clipSeconds} min={0.01} step={0.1}
          onChange={(next) => patchClips("clipSeconds", next)} disabled={disabled}/>
        <SelectField label="مصدر الحالات" value={profile.clips?.stateSource || ""} options={[
          ["","فيديو حالات مستقل"], ...profile.attacks.map((attack) => [attack.id, "فيديو الهجوم · " + attack.id])
        ]} onChange={(next) => {
          const sourceAttack = profile.attacks.find((attack) => attack.id === next);
          patchClips("stateSource", next || null);
          if (sourceAttack) {
            patchClips("file", sourceAttack.clip.file);
            patchClips("fps", sourceAttack.clip.fps);
          }
        }} disabled={disabled}/>
      </div>
      <StateClipFields label="المشي / الخمول" value={profile.clips?.states?.idle_or_walk}
        onChange={(next) => patchStateClip("idle_or_walk", next)} disabled={disabled}/>
      <StateClipFields label="الإصابة" value={profile.clips?.states?.hurt}
        onChange={(next) => patchStateClip("hurt", next)} disabled={disabled}/>
      <StateClipFields label="الموت" value={profile.clips?.states?.death}
        onChange={(next) => patchStateClip("death", next)} disabled={disabled}/>
    </fieldset>

    <div className="fx-panel-heading">
      <div><small>{profile.attacks.length} هجوم</small><h4>قائمة هجمات الوحش</h4></div>
      <button type="button" onClick={addAttack} disabled={disabled || busy}>إضافة هجوم</button>
    </div>
    {profile.attacks.map((attack, index) => <fieldset className="fx-unified-attack-fields" key={attack.id}>
      <legend>الهجوم {index + 1} · {attack.id}</legend>
      <div className="fx-atlas-combat-grid">
        <TextField label="معرّف الهجوم" value={attack.id} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, id: next }))} disabled={disabled}/>
        <label>مفعّل<input type="checkbox" checked={attack.enabled !== false} disabled={disabled}
          onChange={(event) => patchAttack(attack.id, (current) => ({ ...current, enabled: event.target.checked }))}/></label>
        <SelectField label="عدد المربعات الفارغة بين المهاجم والهدف" value={String(Math.max(0, Math.min(7, Number(attack.rangeStage ?? 1) - 1)))} options={[
          ["0","0 · تلامس مباشر"], ["1","1 · مربع فارغ واحد"], ["2","2 · مربعان فارغان"],
          ["3","3 · ثلاثة مربعات فارغة"], ["4","4 · أربعة مربعات فارغة"],
          ["5","5 · خمسة مربعات فارغة"], ["6","6 · ستة مربعات فارغة"], ["7","7 · سبعة مربعات فارغة"]
        ]} onChange={(next) => patchAttack(attack.id, (current) => {
          const rangeStage = Number(next) + 1;
          const range = rangeStage === 1 ? "close" : rangeStage <= 4 ? "medium" : "long";
          return { ...current, rangeStage, range };
        })} disabled={disabled}/>
        <SelectField label="وسيلة الهجوم" value={attack.means} options={[["bite","عضّ"],["strike","ضرب"],["tool","أداة"],["projectile","مقذوف"],["energy","طاقة"],["wave","موجة"]]}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, means: next,
            maxRange: next === "projectile" ? Math.max(Number(current.maxRange) || 0, 1280) : current.maxRange,
            projectile: next === "projectile" ? current.projectile : null }))} disabled={disabled}/>
        <p className="fx-help">اختر عدد خلايا الشبكة الفارغة بين حدود المهاجم والهدف. 0 يعني التلامس؛ 1 يعني وجود خلية فارغة واحدة. القاعدة نفسها تعمل لهجوم الوحش والنبتة.</p>
        <SelectField label="وسيلة الهجوم" value={attack.means} options={[["bite","عضّ"],["strike","ضرب"],["tool","أداة"],["projectile","مقذوف"],["energy","طاقة"],["wave","موجة"]]}
          onChange={(next) => patchAttack(attack.id, (current) => {
            const rangeStage = next === "projectile" ? 8 : current.rangeStage === 8 ? 1 : (current.rangeStage ?? 1);
            return { ...current, means: next, rangeStage,
              maxRange: next === "projectile" && current.rangeStage !== 8
                ? Math.max(Number(current.maxRange) || 0, (Number(current.minRange) || 0) + 1, 1280)
                : current.maxRange,
              range: next === "projectile" ? "global" : rangeStage === 1 ? "close" : rangeStage <= 4 ? "medium" : "long",
              projectile: next === "projectile" ? current.projectile : null };
          })} disabled={disabled}/>
        <p className="fx-help">المرحلة 1 تبدأ عند تلامس حافتي التصادم؛ المراحل 2–7 تضيف من مربع إلى 6 مربعات فارغة. المرحلة 8 تستخدم مدى المقذوف المخصص.</p>
        {attack.means === "projectile" && <>
          <NumberField label="أقل مدى للمقذوف (px)" value={attack.minRange} min={0} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, minRange: next }))} disabled={disabled}/>
          <NumberField label="أقصى مدى للمقذوف (px)" value={attack.maxRange} min={0.01} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, maxRange: next }))} disabled={disabled}/>
        </>}
        <NumberField label="معامل تثبيت المدى" value={attack.rangeHysteresis} min={1} max={3} step={0.01} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, rangeHysteresis: next }))} disabled={disabled}/>
        <NumberField label="الأولوية" value={attack.priority} step={1} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, priority: next }))} disabled={disabled}/>
        <NumberField label="الضرر" value={attack.damage} min={0} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, damage: next }))} disabled={disabled}/>
        <TextField label="نوع الضرر" value={attack.damageType || ""} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, damageType: next }))} disabled={disabled}/>
        <NumberField label="التبريد الخاص (ms)" value={attack.cooldownMs} min={0} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, cooldownMs: next }))} disabled={disabled}/>
        <NumberField label="سرعة تشغيل المقطع" value={attack.playbackRate} min={0.1} max={4} step={0.05} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, playbackRate: next }))} disabled={disabled}/>
        <SelectField label="سياسة المقاطعة" value={attack.interruptible} options={[["windup_only","أثناء التهيئة فقط"],["always","دائماً"],["never","لا تقاطع"]]}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, interruptible: next }))} disabled={disabled}/>
        <NumberField label="أقصى عدد أهداف" value={attack.maxTargets ?? 1} min={1} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, maxTargets: next }))} disabled={disabled}/>
        <NumberField label="الاختراق" value={attack.pierce ?? 0} min={0} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, pierce: next }))} disabled={disabled}/>
      </div>

      <div className="fx-atlas-combat-grid">
        <TextField label="اسم حركة Atlas للهجوم" value={attack.atlasAnimation || attack.id || "attack"}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, atlasAnimation: next }))} disabled={disabled}/>
        <TextField label="ملف فيديو للهجوم (اختياري)" value={attack.clip?.file || ""} placeholder="اتركه فارغاً لاستخدام حركة Atlas"
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, clip: { ...current.clip, file: next } }))} disabled={disabled}/>
        {["fps","clipSeconds","sourceOffsetFrame","startFrame","endFrame","releaseFrame","reloadDoneFrame","windupEndFrame"].map((field) => <NumberField key={field}
          label={{fps:"FPS",clipSeconds:"مدة المقطع (ث)",sourceOffsetFrame:"إزاحة المصدر",startFrame:"بداية المقطع",endFrame:"نهاية المقطع",releaseFrame:"إطار الأثر",reloadDoneFrame:"اكتمال التعبئة",windupEndFrame:"نهاية التهيئة"}[field]}
          value={attack.clip?.[field] ?? (field === "sourceOffsetFrame" ? 0 : undefined)}
          min={field === "fps" || field === "clipSeconds" ? 0.01 : field === "sourceOffsetFrame" ? 0 : 1}
          step={field === "clipSeconds" || field === "fps" ? 0.1 : 1}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, clip: { ...current.clip, [field]: next } }))} disabled={disabled}/>)}
      </div>

      <div className="fx-atlas-combat-grid">
        {["x","y"].map((field) => <NumberField key={"spawn-"+field} label={"نقطة الإطلاق "+field.toUpperCase()+" (%)"} value={attack.spawnPointPct?.[field]}
          min={0} max={100} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, spawnPointPct: { ...current.spawnPointPct, [field]: next } }))} disabled={disabled}/>)}
        {["x","y","w","h"].map((field) => <NumberField key={"hit-"+field} label={"منطقة الإصابة "+field.toUpperCase()+" (%)"} value={attack.hitAreaPct?.[field]}
          min={0} max={100} onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, hitAreaPct: { ...current.hitAreaPct, [field]: next } }))} disabled={disabled}/>)}
      </div>

      {attack.means === "projectile" && <div className="fx-atlas-combat-grid">
        <SelectField label="القذيفة المرتبطة" value={attack.projectile?.assetId || ""} options={[
          ["","اختر قذيفة من المكتبة"], ...projectiles.map((item) => [item.id, item.name || item.id])
        ]} onChange={(next) => {
          const selected = projectiles.find((item) => item.id === next);
          patchAttack(attack.id, (current) => ({ ...current, projectile: selected ? {
            assetId: selected.id, id: selected.id, path: selected.path,
            key: "studio-monster-projectile-" + selected.id,
            speed: current.projectile?.speed || 460,
            sizePercent: current.projectile?.sizePercent || 100,
            collisionRadius: current.projectile?.collisionRadius || 22
          } : null }));
        }} disabled={disabled}/>
        <NumberField label="سرعة المقذوف" value={attack.projectile?.speed ?? 460} min={0} max={1200}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, projectile: { ...current.projectile, speed: next } }))} disabled={disabled}/>
        <NumberField label="حجم المقذوف (%)" value={attack.projectile?.sizePercent ?? 100} min={25} max={200}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, projectile: { ...current.projectile, sizePercent: next } }))} disabled={disabled}/>
        <NumberField label="نصف قطر الاصطدام" value={attack.projectile?.collisionRadius ?? 22} min={4} max={100}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, projectile: { ...current.projectile, collisionRadius: next } }))} disabled={disabled}/>
      </div>}

      <div className="fx-atlas-combat-grid">
        <JsonField key={attack.id + ":targeting:" + JSON.stringify(attack.targeting)} label="تجاوز الاستهداف (JSON أو null)" value={attack.targeting}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, targeting: next }))} disabled={disabled}/>
        <JsonField key={attack.id + ":effects:" + JSON.stringify(attack.effects)} label="التأثيرات (JSON array)" value={attack.effects}
          onChange={(next) => patchAttack(attack.id, (current) => ({ ...current, effects: next }))} disabled={disabled}/>
      </div>
      <button type="button" onClick={() => setProfile((current) => ({
        ...current,
        attacks: current.attacks.filter((item) => item.id !== attack.id),
        clips: current.clips.stateSource === attack.id
          ? { ...current.clips, stateSource: null, file: "" }
          : current.clips
      }))} disabled={disabled || busy}>حذف هذا الهجوم</button>
    </fieldset>)}

    <button type="submit" disabled={disabled || busy || asset.status === "archived"}>{busy ? "جارٍ الحفظ…" : "حفظ إعدادات القتال الموحد"}</button>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status" aria-live="polite">{message}</p>}
  </form>;
}
