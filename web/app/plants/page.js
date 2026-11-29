"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, LanguageToggle } from "../LocaleProvider";
import SpriteThumbnail from "../components/SpriteThumbnail.jsx";

function toPlantCard(asset) {
  const combat = asset?.combat;
  if (!asset || asset.type !== "plant" || !combat?.mode || asset.status === "archived") return null;
  const stats = [];
  if (Number.isFinite(combat.hp)) stats.push(combat.hp + " HP");
  if (combat.mode === "energy") {
    stats.push("+" + combat.energyAmount + " energy");
    stats.push((combat.energyIntervalMs / 1000) + " sec production");
  } else if (combat.mode === "blocker") {
    stats.push("Lane blocker");
  } else {
    if (Number.isFinite(combat.damage)) stats.push(combat.damage + " damage");
    if (Number.isFinite(combat.cooldownMs)) stats.push(combat.cooldownMs + " ms cooldown");
  }
  return {
    id: asset.id,
    name: asset.name || asset.id,
    nameAr: asset.nameAr || asset.name || asset.id,
    description: asset.description || combat.mode,
    descriptionAr: asset.descriptionAr || asset.description || combat.mode,
    image: asset.path || "",
    rows: Math.max(1, Number(asset.rows) || 1),
    columns: Math.max(1, Number(asset.columns) || 1),
    frameCount: Math.max(1, Number(asset.frameCount) || (Number(asset.rows || 1) * Number(asset.columns || 1))),
    spriteSheet: Boolean(asset.spriteSheet),
    energyCost: combat.energyCost,
    stats,
    statsAr: stats
  };
}

export default function PlantsPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [plants, setPlants] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/assets/studio-plant-catalog.json", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!active) return;
        setPlants((Array.isArray(data?.plants) ? data.plants : []).map(toPlantCard).filter(Boolean));
        setReady(true);
      })
      .catch(() => {
        if (active) {
          setPlants([]);
          setReady(true);
        }
      });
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
          <p>{ar ? "تعرّف إلى النباتات التي أعدّها Studio وقدراتها وتكلفة استدعائها إلى ساحة المعركة." : "Explore plants authored in Studio, their abilities, battle roles and energy costs."}</p>
        </div>
        <div className="plant-v2-counter"><strong>{String(plants.length).padStart(2, "0")}</strong><span>{ar ? "نباتات منشورة" : "PUBLISHED PLANTS"}</span><i>{ar ? "من مكتبة Studio" : "FROM STUDIO"}</i></div>
      </section>

      <div className="plant-v2-toolbar">
        <div><span className="plant-v2-toolbar-dot" />{ar ? "نباتات Studio المنشورة" : "PUBLISHED STUDIO PLANTS"}</div>
        <span>{ar ? "مصدر البيانات: Studio" : "SOURCE: STUDIO"}</span>
      </div>

      <section className="plant-v2-grid" aria-label={ar ? "النباتات المتاحة" : "Available plants"}>
        {!ready ? <p>{ar ? "جارٍ تحميل مكتبة النباتات…" : "Loading Studio plant library…"}</p> : plants.map((plant, index) => (
          <article className="plant-v2-card" key={plant.id}>
            <div className="plant-v2-art">
              <span className="plant-v2-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="plant-v2-status" title={ar ? "منشور من Studio" : "Published by Studio"}>✓</span>
              <div className="plant-v2-orbit" />
              <SpriteThumbnail src={plant.image} rows={plant.rows} columns={plant.columns} frameCount={plant.frameCount} alt={ar ? plant.nameAr : plant.name} className="plant-v2-thumb" decorative />
            </div>
            <div className="plant-v2-card-copy">
              <h2>{ar ? plant.nameAr : plant.name}</h2>
              <p>{ar ? plant.descriptionAr : plant.description}</p>
            </div>
            <div className="plant-v2-card-bottom">
              <div className="plant-v2-cost"><span>✦</span><strong>{plant.energyCost}</strong><small>{ar ? "طاقة" : "ENERGY"}</small></div>
              <div className="plant-v2-stats">{(ar ? plant.statsAr : plant.stats).slice(0, 2).map(stat => <span key={stat}>{stat}</span>)}</div>
            </div>
          </article>
        ))}
        {ready && plants.length === 0 && <p>{ar ? "لا توجد نباتات منشورة وجاهزة في Studio حالياً." : "No published, battle-ready Studio plants are available yet."}</p>}
      </section>

      <footer className="plant-v2-footer">
        <p>{ar ? "تعرض الموسوعة النباتات المنشورة والجاهزة للاستخدام في المعارك من مكتبة Studio فقط." : "This codex displays only published, battle-ready plants from Studio."}</p>
        <nav><Link href="/monsters">{ar ? "موسوعة الوحوش ←" : "Monster Codex →"}</Link><Link href="/stage/1/select">{ar ? "اختيار النباتات ←" : "Choose Plants →"}</Link></nav>
      </footer>
    </main>
  );
}
