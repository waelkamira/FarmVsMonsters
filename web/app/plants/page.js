"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, LanguageToggle } from "../LocaleProvider";
import CatalogThumb from "../components/CatalogThumb";

function describePlant(plant, ar) {
  const mode = plant.combat?.mode;
  const labels = {
    projectile: ar ? "مهاجم بالمقذوفات" : "Projectile attacker",
    blocker: ar ? "حاجز دفاعي" : "Defensive blocker",
    melee: ar ? "مهاجم قريب" : "Close-range attacker",
    contact: ar ? "ضرر تلامسي" : "Contact damage",
    energy: ar ? "منتج للطاقة" : "Energy producer"
  };
  return labels[mode] || (ar ? "نبتة من Studio" : "Studio plant");
}

function plantStats(plant, ar) {
  const combat = plant.combat || {};
  return [
    combat.hp ? String(combat.hp) + " HP" : null,
    combat.damage ? String(combat.damage) + (ar ? " ضرر" : " damage") : null,
    combat.energyAmount ? "+" + String(combat.energyAmount) + (ar ? " طاقة" : " energy") : null,
    combat.cooldownMs ? String(combat.cooldownMs) + " ms" : null
  ].filter(Boolean).slice(0, 2);
}

export default function PlantsPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/assets/studio-plant-catalog.json", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load the published Studio plant catalog.");
        const data = await response.json();
        if (active) setPlants(Array.isArray(data.plants) ? data.plants : []);
      })
      .catch(() => { if (active) setPlants([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <main className="plant-v2" dir={ar ? "rtl" : "ltr"}>
      <header className="plant-v2-topbar">
        <Link href="/" className="plant-v2-back"><span aria-hidden="true">⌂</span>{ar ? "الرئيسية" : "Home"}</Link>
        <div className="plant-v2-brand"><span className="plant-v2-brand-mark">✦</span><span>FARM <i>VS</i> MONSTERS</span><small>{ar ? "دليل النباتات" : "PLANT FIELD GUIDE"}</small></div>
        <LanguageToggle />
      </header>

      <section className="plant-v2-intro">
        <div className="plant-v2-intro-copy">
          <span className="plant-v2-eyebrow"><i /> {ar ? "دليل المزرعة · مجموعة المعركة" : "FARM FIELD GUIDE · BATTLE COLLECTION"}</span>
          <h1>{ar ? "موسوعة النباتات" : "Plant <em>Codex</em>"}</h1>
          <p>{ar ? "تعرض الموسوعة النباتات المنشورة من Studio فقط." : "This codex is generated exclusively from plants published through Studio."}</p>
        </div>
        <div className="plant-v2-counter"><strong>{String(plants.length).padStart(2, "0")}</strong><span>{ar ? "نباتات منشورة" : "PUBLISHED PLANTS"}</span><i>{ar ? "من Studio" : "FROM STUDIO"}</i></div>
      </section>

      <div className="plant-v2-toolbar">
        <div><span className="plant-v2-toolbar-dot" />{ar ? "كتالوج Studio المنشور" : "PUBLISHED STUDIO CATALOG"}</div>
        <span>{ar ? "النباتات التي نشرها Studio" : "PLANTS RELEASED BY STUDIO"}</span>
      </div>

      <section className="plant-v2-grid" aria-label={ar ? "النباتات المنشورة" : "Published plants"}>
        {loading ? <p>{ar ? "جارٍ تحميل كتالوج النباتات…" : "Loading plant catalog…"}</p> : plants.length === 0 ? <p>{ar ? "لا توجد نباتات منشورة بعد. أضف النباتات وانشرها من Studio." : "No plants have been published yet. Add and publish plants from Studio."}</p> : plants.map((plant, index) => {
          const stats = plantStats(plant, ar);
          const name = ar ? (plant.nameAr || plant.name || plant.id) : (plant.name || plant.id);
          return (
            <article className="plant-v2-card" key={plant.id}>
              <div className="plant-v2-art">
                <span className="plant-v2-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="plant-v2-status" title={ar ? "منشور من Studio" : "Published by Studio"}>✓</span>
                <div className="plant-v2-orbit" />
                <CatalogThumb id={plant.id} src={plant.path} rows={plant.rows || 1} columns={plant.columns || 1} frameCount={plant.frameCount || 1} label={name} className="plant-v2-thumb" />
              </div>
              <div className="plant-v2-card-copy">
                <h2>{name}</h2>
                <p>{ar ? (plant.descriptionAr || describePlant(plant, true)) : (plant.description || describePlant(plant, false))}</p>
              </div>
              <div className="plant-v2-card-bottom">
                <div className="plant-v2-cost"><span>✦</span><strong>{Number(plant.combat?.energyCost) || 0}</strong><small>{ar ? "طاقة" : "ENERGY"}</small></div>
                <div className="plant-v2-stats">{stats.map((stat) => <span key={stat}>{stat}</span>)}</div>
              </div>
            </article>
          );
        })}
      </section>

      <footer className="plant-v2-footer">
        <p>{ar ? "هذه القائمة تُقرأ مباشرة من كتالوج النباتات المنشور في Studio، ولا تحتوي على نباتات مضافة يدوياً في الواجهة." : "This list reads directly from Studio’s published plant catalog; no manually maintained plant list is used."}</p>
        <nav><Link href="/monsters">{ar ? "موسوعة الوحوش ←" : "Monster Codex →"}</Link><Link href="/stage/1/select">{ar ? "اختيار النباتات ←" : "Choose Plants →"}</Link></nav>
      </footer>
    </main>
  );
}
