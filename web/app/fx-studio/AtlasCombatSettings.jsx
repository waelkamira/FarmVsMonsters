"use client";

import { MONSTER_STATUS_EFFECT_DEFINITIONS } from "../../game/studio/monsterStatusEffects.mjs";
import AttackRangeCellsControl from "./AttackRangeCellsControl.jsx";
import { normalizeAttackRangeStage } from "../../game/studio/attackRangeCells.mjs";

const DEFAULTS = Object.freeze({
  behavior: "melee", energyCost: 60, hp: 150, cooldownMs: 1800,
  damage: 30, rangeStage: 8, attackCount: 1, attackCooldownsMs: [1800],
  energyAmount: 15, energyIntervalMs: 12000,
  statusEffectId: "",
  projectileSpeed: 280, projectileHeight: 0, projectileSizePercent: 100,
  projectileCollisionRadius: 24, projectileRotation: 0,
  projectileTrajectoryType: "arc", projectileEffectColor: "#ffc247"
});

export default function AtlasCombatSettings({ value, onChange, type = "plant", disabled = false, assets = [], projectileId = "", onProjectileChange = () => {}, projectileEditorManaged = false }) {
  const settings = { ...DEFAULTS, ...(value || {}) };
  const set = (key, next) => onChange({ ...settings, [key]: next, ...(key === "rangeStage" ? { rangeStageUserEdited: true } : {}) });
  const setAttackCount = (nextCount) => {
    const count = Math.max(1, Math.min(8, Math.floor(Number(nextCount) || 1)));
    const current = Array.isArray(settings.attackCooldownsMs) ? settings.attackCooldownsMs : [];
    const cooldowns = Array.from({ length: count }, (_, index) =>
      Math.max(100, Number(current[index]) || Number(settings.cooldownMs) || 1800));
    onChange({ ...settings, attackCount: count, attackCooldownsMs: cooldowns });
  };
  const setAttackCooldown = (index, next) => {
    const cooldowns = Array.from({ length: settings.attackCount }, (_, slot) =>
      Number(settings.attackCooldownsMs?.[slot]) || Number(settings.cooldownMs) || 1800);
    cooldowns[index] = Math.max(100, Math.min(120000, Number(next) || 100));
    set("attackCooldownsMs", cooldowns);
  };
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
        <label>عدد الهجمات المستقلة<input type="number" min="1" max="8" step="1" value={settings.attackCount} disabled={disabled} onChange={event => setAttackCount(event.target.value)}/></label>
        <AttackRangeCellsControl label="مدى الهجوم (خلايا الشبكة)" value={normalizeAttackRangeStage(settings.rangeStage ?? 8)} onChange={(stage) => set("rangeStage", stage)} disabled={disabled}/>
        {Array.from({ length: settings.attackCount }, (_, index) => <label key={"attack-cooldown-" + index}>فاصل الهجمة {index + 1} (ms)
          <input type="number" min="100" max="120000" value={settings.attackCooldownsMs?.[index] ?? settings.cooldownMs}
            disabled={disabled} onChange={event => setAttackCooldown(index, event.target.value)}/>
        </label>)}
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
      : <p className="fx-help">كل هجمة لها مؤقت مستقل، وتُعاد دورة الهجمات تلقائياً ما دام هناك هدف صالح ضمن المدى. مدى الهجوم يُحسب من خلايا الشبكة ولا يتأثر بسرعة القذيفة.</p> }
  </section>;
}
