"use client";

import { MONSTER_STATUS_EFFECT_DEFINITIONS } from "../../game/studio/monsterStatusEffects.mjs";

const DEFAULTS = Object.freeze({
  behavior: "melee", energyCost: 60, hp: 150, cooldownMs: 1800,
  damage: 30, range: 500, energyAmount: 15, energyIntervalMs: 12000,
  statusEffectId: "",
  projectileSpeed: 280, projectileHeight: 0, projectileSizePercent: 100,
  projectileCollisionRadius: 24, projectileRotation: 0,
  projectileTrajectoryType: "arc", projectileEffectColor: "#ffc247"
});

export default function AtlasCombatSettings({ value, onChange, type = "plant", disabled = false, assets = [], projectileId = "", onProjectileChange = () => {}, projectileEditorManaged = false }) {
  const settings = { ...DEFAULTS, ...(value || {}) };
  const set = (key, next) => onChange({ ...settings, [key]: next });
  const isMonster = type === "monster";
  return <section className="fx-panel fx-atlas-dashboard-card fx-atlas-combat-settings" aria-label={isMonster ? "سلوك الوحش في المعركة" : "سلوك النبتة في المعركة"}>
    <div className="fx-panel-heading"><div><small>إعدادات الشخصية داخل اللعبة</small><h2>{isMonster ? "سلوك الوحش في المعركة" : "سلوك النبتة في المعركة"}</h2></div></div>
    {!isMonster && <label>نظام القتال
      <select value={settings.behavior} disabled={disabled} onChange={event => set("behavior", event.target.value)}>
        <option value="projectile">إطلاق مقذوفات</option>
        <option value="melee">هجوم قريب</option>
        <option value="contact">ضرر تلامسي</option>
        <option value="blocker">حاجز دفاعي</option>
        <option value="energy">منتج طاقة</option>
      </select>
    </label>}
    <div className="fx-atlas-combat-grid">
      <label>نقاط الصحة<input type="number" min="1" max="5000" value={settings.hp} disabled={disabled} onChange={event => set("hp", Number(event.target.value))}/></label>
      <label>تكلفة {isMonster ? "استدعاء الوحش" : "زراعة النبتة"}<input type="number" min="0" max="250" value={settings.energyCost} disabled={disabled} onChange={event => set("energyCost", Number(event.target.value))}/></label>
      {!isMonster && settings.behavior !== "blocker" && settings.behavior !== "energy" && <>
        <label>الضرر<input type="number" min="1" max="1000" value={settings.damage} disabled={disabled} onChange={event => set("damage", Number(event.target.value))}/></label>
        <label>فاصل الهجوم (مللي ثانية)<input type="number" min="250" max="30000" value={settings.cooldownMs} disabled={disabled} onChange={event => set("cooldownMs", Number(event.target.value))}/></label>
        <div className="fx-attack-range-control" role="group" aria-label="عدد المربعات الفارغة بين النبتة والوحش"><span>عدد المربعات الفارغة بين النبتة والوحش</span><div className="fx-attack-range-cells">{Array.from({ length: 8 }, (_, cells) => { const selected = Math.max(0, Math.min(7, Math.round((Number(settings.range) - 1) / 160))) === cells; return <button type="button" key={cells} disabled={disabled} aria-pressed={selected} className={selected ? "is-selected" : ""} onClick={() => set("range", cells * 160 + 1)}><strong>{cells}</strong><small>{cells === 0 ? "تلامس" : "فارغ"}</small></button>; })}</div></div>
      </>}
      {!isMonster && settings.behavior === "energy" && <>
        <label>كمية الطاقة المنتجة<input type="number" min="1" max="100" value={settings.energyAmount} disabled={disabled} onChange={event => set("energyAmount", Number(event.target.value))}/></label>
        <label>فاصل إنتاج الطاقة (مللي ثانية)<input type="number" min="1000" max="120000" value={settings.energyIntervalMs} disabled={disabled} onChange={event => set("energyIntervalMs", Number(event.target.value))}/></label>
      </>}
    </div>
    {!isMonster && !projectileEditorManaged && settings.behavior === "projectile" && <label>القذيفة المرتبطة
      <select value={projectileId} disabled={disabled} onChange={event => onProjectileChange(event.target.value)}>
        <option value="">اختر قذيفة محفوظة</option>
        {assets.filter(asset => ["projectile", type === "monster" ? "monsterProjectile" : "plantProjectile"].includes(asset.type) && asset.status !== "archived").map(asset => <option key={asset.id} value={asset.id}>{asset.name || asset.id}</option>)}
      </select>
    </label>}
    {!isMonster && !projectileEditorManaged && settings.behavior === "projectile" && <div className="fx-atlas-combat-grid">
      <label>سرعة القذيفة<input type="number" min="0" max="1200" value={settings.projectileSpeed} disabled={disabled} onChange={event => set("projectileSpeed", Number(event.target.value))}/></label>
      <label>ارتفاع مسار القذيفة<input type="number" min="-300" max="300" value={settings.projectileHeight} disabled={disabled} onChange={event => set("projectileHeight", Number(event.target.value))}/></label>
      <label>حجم القذيفة (%)<input type="number" min="25" max="200" value={settings.projectileSizePercent} disabled={disabled} onChange={event => set("projectileSizePercent", Number(event.target.value))}/></label>
      <label>نصف قطر الإصابة<input type="number" min="4" max="100" value={settings.projectileCollisionRadius} disabled={disabled} onChange={event => set("projectileCollisionRadius", Number(event.target.value))}/></label>
      <label>دوران القذيفة<input type="number" min="-360" max="360" value={settings.projectileRotation} disabled={disabled} onChange={event => set("projectileRotation", Number(event.target.value))}/></label>
      <label>نوع المسار<select value={settings.projectileTrajectoryType} disabled={disabled} onChange={event => set("projectileTrajectoryType", event.target.value)}>
        <option value="straight">مستقيم</option><option value="arc">قوسي</option><option value="sine">متموج</option><option value="bezier">منحنى Bézier</option><option value="custom">مخصص</option>
      </select></label>
      <label>لون تأثير القذيفة<input type="color" value={settings.projectileEffectColor} disabled={disabled} onChange={event => set("projectileEffectColor", event.target.value)}/></label>
    </div>}
    {!isMonster && settings.behavior === "projectile" && type === "plant" && <label>تأثير الإصابة على الوحش
      <select value={settings.statusEffectId || ""} disabled={disabled} onChange={event => set("statusEffectId", event.target.value)}>
        <option value="">ضرر عادي دون حالة خاصة</option>
        {MONSTER_STATUS_EFFECT_DEFINITIONS.map(effect => <option key={effect.id} value={effect.id}>{effect.label}</option>)}
      </select>
    </label>}
    {isMonster
      ? <p className="fx-help">إعدادات هجمات الوحش ومدياتها وتوقيتها والقذائف تُدار من محرر محرك القتال الموحد في مكتبة الوحوش أسفل معاينة Atlas؛ لا تُنشئ إعداد هجوم موازياً هنا.</p>
      : <p className="fx-help">تُحفظ هذه الإعدادات في ملف القتال نفسه الذي تستخدمه اللعبة، ويمكن تعديلها لاحقاً من تفاصيل الأصل في Studio.</p> }
  </section>;
}
