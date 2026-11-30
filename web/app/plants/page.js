"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale, LanguageToggle } from "../LocaleProvider";
import SpriteThumbnail from "../components/SpriteThumbnail.jsx";

export default function PlantsPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/assets/studio-plant-catalog.json", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!active) return;
        setPlants(Array.isArray(data?.plants) ? data.plants : []);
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
          <p>{ar ? "تعرض الموسوعة النباتات التي أُنشئت ونُشرت من Studio." : "The codex lists plants created and published through Studio."}</p>
        </div>
        <div className="plant-v2-counter"><strong>{String(plants.length).padStart(2, "0")}</strong><span>{ar ? "نباتات منشورة" : "PUBLISHED"}</span><i>{ar ? "من Studio" : "FROM STUDIO"}</i></div>
      </section>

      <div className="plant-v2-toolbar">
        <div><span className="plant-v2-toolbar-dot" />{ar ? "كتالوج Studio المنشور" : "PUBLISHED STUDIO CATALOG"}</div>
        <span>{ar ? "تُدار الأصول من الاستديو" : "ASSETS MANAGED IN STUDIO"}</span>
      </div>

      <section className="plant-v2-grid" aria-label={ar ? "النباتات المنشورة" : "Published plants"}>
        {loading ? <p>{ar ? "جارٍ تحميل كتالوج النباتات…" : "Loading plant catalog…"}</p> : plants.length === 0 ? (
          <p className="plant-v2-empty">{ar ? "لا توجد نباتات منشورة بعد. أضف أول نبتة من Studio." : "No plants are published yet. Create your first plant in Studio."}</p>
        ) : plants.map((plant, index) => {
          const combat = plant.combat || {};
          const rows = Math.max(1, Number(plant.rows) || 1);
          const columns = Math.max(1, Number(plant.columns) || 1);
          const frameCount = Math.max(1, Number(plant.frameCount) || rows * columns);
          const stats = [
            Number.isFinite(Number(combat.hp)) ? `${Number(combat.hp)} HP` : null,
            Number.isFinite(Number(combat.energyCost)) ? `${Number(combat.energyCost)} energy` : null,
            Number.isFinite(Number(combat.damage)) && Number(combat.damage) > 0 ? `${Number(combat.damage)} damage` : null
          ].filter(Boolean);
          return (
            <article className="plant-v2-card" key={plant.id}>
              <div className="plant-v2-art">
                <span className="plant-v2-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="plant-v2-status" title={ar ? "منشور من Studio" : "Published from Studio"}>✓</span>
                <div className="plant-v2-orbit" />
                <SpriteThumbnail src={plant.path} rows={rows} columns={columns} frameCount={frameCount} alt={ar ? plant.nameAr || plant.name : plant.name} className="plant-v2-thumb" />
              </div>
              <div className="plant-v2-card-copy">
                <h2>{ar ? plant.nameAr || plant.name : plant.name}</h2>
                <p>{ar ? plant.descriptionAr || plant.description || "" : plant.description || plant.descriptionAr || ""}</p>
              </div>
              <div className="plant-v2-card-bottom">
                <div className="plant-v2-cost"><span>✦</span><strong>{Number(combat.energyCost) || 0}</strong><small>{ar ? "طاقة" : "ENERGY"}</small></div>
                <div className="plant-v2-stats">{stats.slice(0, 2).map(stat => <span key={stat}>{stat}</span>)}</div>
              </div>
            </article>
          );
        })}
      </section>

      <footer className="plant-v2-footer">
        <p>{ar ? "هذه القائمة مرتبطة مباشرة بكتالوج Studio؛ حذف الأصل من Studio يزيله من الموسوعة." : "This list is driven by the Studio catalog; deleting an asset in Studio removes it from the codex."}</p>
        <nav><Link href="/monsters">{ar ? "موسوعة الوحوش ←" : "Monster Codex →"}</Link><Link href="/stage/1/select">{ar ? "اختيار النباتات ←" : "Choose Plants →"}</Link></nav>
      </footer>
    </main>
  );
}
