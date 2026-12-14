"use client";

import { useState } from "react";
import { STUDIO_PLANT_BEHAVIORS } from "../../game/studio/plantProfiles.mjs";
import { STUDIO_MONSTER_ARCHETYPES } from "../../game/studio/monsterProfiles.mjs";
import { MONSTER_STATUS_EFFECT_DEFINITIONS } from "../../game/studio/monsterStatusEffects.mjs";

const BEHAVIOR_LABELS = {
  projectile: "إطلاق مقذوفات",
  melee: "هجوم قريب",
  contact: "ضرر تلامسي",
  blocker: "حاجز دفاعي",
  energy: "منتج طاقة"
};

const MONSTER_ARCHETYPE_LABELS = {
  standard: "قياسي",
  tank: "مدرّع",
  fast: "سريع",
  ranged: "بعيد المدى",
  armored: "ثقيل التدريع",
  boss: "زعيم"
};

function NumberField({ label, value, min, max, step = 1, onChange }) {
  return <label className="fx-combat-field">
    <span>{label}</span>
    <input type="number" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} required />
  </label>;
}

export default function CharacterCombatSettings({ asset, onSaved }) {
  const combat = asset.combat || {};
  const [draft, setDraft] = useState(() => ({
    mode: combat.mode || "melee",
    statusEffectId: combat.statusEffectId || "",
    energyCost: combat.energyCost ?? 60,
    hp: combat.hp ?? 150,
    damage: combat.damage ?? 30,
    cooldownMs: combat.cooldownMs ?? 1800,
    range: combat.range ?? 180,
    energyAmount: combat.energyAmount ?? 15,
    energyIntervalMs: combat.energyIntervalMs ?? 12000,
    sizePercent: combat.sizePercent ?? 100,
    monsterProfile: {
      baseArchetype: "standard",
      hpMultiplier: 1,
      speedMultiplier: 1,
      damageMultiplier: 1,
      attackIntervalMultiplier: 1,
      widthScale: 1,
      heightScale: 1,
      spawnWeight: 0,
      firstWave: 1,
      ...(asset.monsterProfile || {})
    }
  }));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const isMonster = asset.type === "monster";
  const projectileReady = Boolean(combat.projectile?.id && combat.projectile?.path);
  const damageMode = draft.mode !== "blocker" && draft.mode !== "energy";

  function update(field, value) {
    setDirty(true);
    setMessage("");
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function updateMonsterProfile(field, value) {
    setDirty(true);
    setMessage("");
    setDraft((current) => ({ ...current, monsterProfile: { ...current.monsterProfile, [field]: value } }));
  }

  async function save(event) {
    event.preventDefault();
    if (draft.mode === "projectile" && !projectileReady) {
      setMessage("اربط قذيفة من محرر القذائف أولاً، ثم احفظ نظام إطلاق المقذوفات.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      const values = {
        type: asset.type,
        id: asset.id,
        name: asset.name || asset.id,
        replace: "true",
        rows: String(asset.rows || 1),
        columns: String(asset.columns || 1),
        frameCount: String(asset.frameCount || 1),
        behavior: draft.mode,
        statusEffectId: draft.statusEffectId,
        energyCost: String(draft.energyCost),
        hp: String(draft.hp),
        damage: String(damageMode ? draft.damage : 0),
        cooldownMs: String(draft.cooldownMs),
        range: String(draft.range),
        energyAmount: String(draft.energyAmount),
        energyIntervalMs: String(draft.energyIntervalMs),
        sizePercent: String(draft.sizePercent),
        flipX: String(Boolean(asset.flipX)),
        ...(isMonster ? { monsterProfile: JSON.stringify(draft.monsterProfile) } : {})
      };
      Object.entries(values).forEach(([key, value]) => form.set(key, value));
      const response = await fetch("/api/studio/assets", {
        method: "POST",
        credentials: "same-origin",
        body: form
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حفظ إعدادات القتال.");
      setDirty(false);
      setMessage("حُفظت إعدادات القتال بإصدار Studio جديد. يلزم إعادة تجهيز الاختبار بعد أي تعديل.");
      await onSaved?.(asset.id);
    } catch (error) {
      setMessage(error.message || "تعذر حفظ إعدادات القتال.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="fx-character-combat-settings" onSubmit={save} aria-labelledby="fx-character-combat-title">
    <div className="fx-combat-heading">
      <div><small>COMBAT PROFILE · {isMonster ? "MONSTER" : "PLANT"}</small><h3 id="fx-character-combat-title">إعدادات القتال والشخصية</h3></div>
      <span>الإصدار {asset.revision || 1}</span>
    </div>
    <label className="fx-combat-field fx-combat-mode">
      <span>سلوك الشخصية في المعركة</span>
      <select value={draft.mode} onChange={(event) => update("mode", event.target.value)}>
        {Object.keys(STUDIO_PLANT_BEHAVIORS).map((mode) => <option key={mode} value={mode} disabled={mode === "projectile" && !projectileReady}>{BEHAVIOR_LABELS[mode]}</option>)}
      </select>
      {draft.mode === "projectile" && !projectileReady && <small>اربط القذيفة من محرر القذائف أدناه لتفعيل هذا السلوك.</small>}
    </label>
    <div className="fx-combat-fields">
      <NumberField label={isMonster ? "تكلفة استدعاء الوحش" : "تكلفة زراعة النبتة"} value={draft.energyCost} min="0" max="250" onChange={(value) => update("energyCost", value)} />
      <NumberField label="نقاط الصحة" value={draft.hp} min="1" max="5000" onChange={(value) => update("hp", value)} />
      <NumberField label="حجم الشخصية داخل اللعبة (%)" value={draft.sizePercent} min="100" max="1000" onChange={(value) => update("sizePercent", value)} />
      {damageMode && <>
        <NumberField label="الضرر لكل إصابة" value={draft.damage} min="1" max="1000" onChange={(value) => update("damage", value)} />
        <NumberField label="فاصل الهجوم (مللي ثانية)" value={draft.cooldownMs} min="250" max="30000" onChange={(value) => update("cooldownMs", value)} />
        <NumberField label="مدى الهجوم" value={draft.range} min="24" max="500" onChange={(value) => update("range", value)} />
      </>}
      {draft.mode === "energy" && <>
        <NumberField label="كمية الطاقة المنتجة" value={draft.energyAmount} min="1" max="100" onChange={(value) => update("energyAmount", value)} />
        <NumberField label="فاصل إنتاج الطاقة (مللي ثانية)" value={draft.energyIntervalMs} min="1000" max="120000" onChange={(value) => update("energyIntervalMs", value)} />
      </>}
    </div>
    {draft.mode === "blocker" && <p className="fx-help">نمط الحاجز دفاعي؛ لا يسبب ضرراً مباشراً، لذلك تُحفظ قيمة الضرر على أنها صفر وفق نظام القتال.</p>}
    {!isMonster && draft.mode === "projectile" && <label className="fx-combat-field">
      <span>تأثير الإصابة على الوحش</span>
      <select value={draft.statusEffectId} onChange={(event) => update("statusEffectId", event.target.value)}>
        <option value="">ضرر عادي دون حالة خاصة</option>
        {MONSTER_STATUS_EFFECT_DEFINITIONS.map((effect) => <option key={effect.id} value={effect.id}>{effect.label} · {effect.id}</option>)}
      </select>
    </label>}
    {isMonster && <details className="fx-combat-secondary">
      <summary>خصائص الوحش المتقدمة</summary>
      <div className="fx-combat-fields">
        <label className="fx-combat-field"><span>الفئة القتالية</span><select value={draft.monsterProfile.baseArchetype} onChange={(event) => updateMonsterProfile("baseArchetype", event.target.value)}>{STUDIO_MONSTER_ARCHETYPES.map((archetype) => <option key={archetype} value={archetype}>{MONSTER_ARCHETYPE_LABELS[archetype] || archetype}</option>)}</select></label>
        <NumberField label="مضاعف الصحة" value={draft.monsterProfile.hpMultiplier} min="0.25" max="4" step="0.05" onChange={(value) => updateMonsterProfile("hpMultiplier", value)} />
        <NumberField label="مضاعف سرعة الحركة" value={draft.monsterProfile.speedMultiplier} min="0.25" max="2" step="0.05" onChange={(value) => updateMonsterProfile("speedMultiplier", value)} />
        <NumberField label="مضاعف الضرر" value={draft.monsterProfile.damageMultiplier} min="0.25" max="3" step="0.05" onChange={(value) => updateMonsterProfile("damageMultiplier", value)} />
        <NumberField label="مضاعف فترة الهجوم" value={draft.monsterProfile.attackIntervalMultiplier} min="0.25" max="3" step="0.05" onChange={(value) => updateMonsterProfile("attackIntervalMultiplier", value)} />
        <NumberField label="مقياس التصادم الأفقي" value={draft.monsterProfile.widthScale} min="0.5" max="2" step="0.05" onChange={(value) => updateMonsterProfile("widthScale", value)} />
        <NumberField label="مقياس التصادم العمودي" value={draft.monsterProfile.heightScale} min="0.5" max="2" step="0.05" onChange={(value) => updateMonsterProfile("heightScale", value)} />
        <NumberField label="وزن الظهور" value={draft.monsterProfile.spawnWeight} min="0" max="100" onChange={(value) => updateMonsterProfile("spawnWeight", value)} />
        <NumberField label="أول موجة للظهور" value={draft.monsterProfile.firstWave} min="1" max="10" onChange={(value) => updateMonsterProfile("firstWave", value)} />
      </div>
    </details>}
    <div className="fx-combat-save-row">
      <small>تُحفظ القيم عبر سجل Studio الحالي؛ تغيّر إعدادات الوحش يحدّث بصمة الاختبار ويُبطل نتيجة الاختبار القديمة.</small>
      <button type="submit" disabled={busy || !dirty}>{busy ? "جارٍ حفظ إعدادات القتال…" : "حفظ إعدادات القتال"}</button>
    </div>
    {message && <p className="fx-help" role="status" aria-live="polite">{message}</p>}
  </form>;
}
