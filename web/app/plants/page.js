"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale, LanguageToggle } from "../LocaleProvider";

export default function PlantsPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/assets/studio-plant-catalog.json", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (active) setPlants(Array.isArray(data?.plants) ? data.plants : []);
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
          <p>{ar ? "تعرض الموسوعة النباتات المنشورة من الاستديو فقط." : "Only plants published from Studio appear in this field guide."}</p>
        </div>
        <div className="plant-v2-counter"><strong>{String(plants.length).padStart(2, "0")}</strong><span>{ar ? "نباتات منشورة" : "PUBLISHED PLANTS"}</span><i>{ar ? "مصدرها الاستديو" : "STUDIO SOURCE"}</i></div>
      </section>

      <div className="plant-v2-toolbar">
        <div><span className="plant-v2-toolbar-dot" />{ar ? "كتالوج الاستديو المنشور" : "PUBLISHED STUDIO CATALOG"}</div>
        <span>{ar ? "المحتوى المعتمد فقط" : "APPROVED CONTENT ONLY"}</span>
      </div>

      <section className="plant-v2-grid" aria-label={ar ? "النباتات المنشورة" : "Published plants"}>
        {loading ? <p>{ar ? "جارٍ تحميل كتالوج الاستديو…" : "Loading Studio catalog…"}</p> : plants.length === 0
          ? <p className="plant-v2-empty">{ar ? "لا توجد نباتات منشورة حالياً. أضف أول نبتة من Studio." : "No plants are published yet. Add the first plant in Studio."}</p>
          : plants.map((plant, index) => {
            const combat = plant.combat || {};
            const name = ar ? (plant.nameAr || plant.name || plant.id) : (plant.name || plant.id);
            const stats = [combat.hp ? combat.hp + " HP" : null, combat.damage ? combat.damage + " damage" : null, combat.energyCost !== undefined ? combat.energyCost + " energy" : null].filter(Boolean);
            return (
              <article className="plant-v2-card" key={plant.id}>
                <div className="plant-v2-art">
                  <span className="plant-v2-number">{String(index + 1).padStart(2, "0")}</span>
                  <span className="plant-v2-status" title={ar ? "منشورة من الاستديو" : "Published from Studio"}>✓</span>
                  <div className="plant-v2-orbit" />
                  {plant.path ? <img className="plant-v2-thumb" src={plant.path} alt={name} loading="lazy" /> : <span aria-hidden="true">🌱</span>}
                </div>
                <div className="plant-v2-card-copy">
                  <h2>{name}</h2>
                  <p>{ar ? (plant.descriptionAr || plant.description || "نبتة منشورة من الاستديو.") : (plant.description || "A plant published from Studio.")}</p>
                </div>
                <div className="plant-v2-card-bottom">
                  <div className="plant-v2-cost"><span>✦</span><strong>{combat.energyCost ?? "—"}</strong><small>{ar ? "طاقة" : "ENERGY"}</small></div>
                  <div className="plant-v2-stats">{stats.slice(0, 2).map((stat) => <span key={stat}>{stat}</span>)}</div>
                </div>
              </article>
            );
          })}
      </section>

      <footer className="plant-v2-footer">
        <p>{ar ? "المصدر الوحيد لهوية النباتات وأصولها هو كتالوج Studio المنشور." : "Studio's published catalog is the sole source of plant identities and assets."}</p>
        <nav><Link href="/monsters">{ar ? "موسوعة الوحوش ←" : "Monster Codex →"}</Link><Link href="/stage/1/select">{ar ? "اختيار النباتات ←" : "Choose Plants →"}</Link></nav>
      </footer>
    </main>
  );
}
