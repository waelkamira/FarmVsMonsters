"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, LanguageToggle } from "../LocaleProvider";
import SpriteThumbnail from "../components/SpriteThumbnail.jsx";

function toMonsterCard(asset) {
  const profile = asset?.monsterProfile;
  if (!asset || asset.type !== "monster" || !profile || asset.status === "archived") return null;
  return {
    id: asset.id,
    name: asset.name || asset.id,
    nameAr: asset.nameAr || asset.name || asset.id,
    description: asset.description || "Studio-authored monster",
    descriptionAr: asset.descriptionAr || asset.description || "وحش من Studio",
    image: asset.path || "",
    rows: Math.max(1, Number(asset.rows) || 1),
    columns: Math.max(1, Number(asset.columns) || 1),
    frameCount: Math.max(1, Number(asset.frameCount) || (Number(asset.rows || 1) * Number(asset.columns || 1))),
    hp: profile.hp,
    speed: profile.speed,
    plantDamage: profile.plantDamage,
    attackIntervalMs: profile.attackIntervalMs,
    spawnWeight: profile.spawnWeight,
    firstWave: profile.firstWave
  };
}

export default function MonstersPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [monsters, setMonsters] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/assets/studio-monster-catalog.json", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!active) return;
        setMonsters((Array.isArray(data?.monsters) ? data.monsters : []).map(toMonsterCard).filter(Boolean));
        setReady(true);
      })
      .catch(() => {
        if (active) {
          setMonsters([]);
          setReady(true);
        }
      });
    return () => { active = false; };
  }, []);

  return (
    <main className="monster-codex" dir={ar ? "rtl" : "ltr"}>
      <header className="monster-codex-header">
        <Link href="/" className="monster-codex-back">{ar ? "الرئيسية" : "Home"}</Link>
        <div className="monster-codex-brand">FARM <i>VS</i> MONSTERS <small>{ar ? "دليل الوحوش" : "MONSTER FIELD GUIDE"}</small></div>
        <LanguageToggle />
      </header>
      <section className="monster-codex-intro">
        <span>{ar ? "مجموعة الوحوش المنشورة من Studio" : "PUBLISHED STUDIO MONSTERS"}</span>
        <h1>{ar ? "موسوعة الوحوش" : "Monster Codex"}</h1>
        <p>{ar ? "تعرض الموسوعة الوحوش التي أنشأها Studio وخصائصها القتالية الفعلية." : "Every entry is authored in Studio; the displayed stats are the same profiles Phaser uses in battle."}</p>
        <strong>{String(monsters.length).padStart(2, "0")} {ar ? "وحوش" : "MONSTERS"}</strong>
      </section>
      <section className="monster-codex-grid">
        {!ready ? <p>{ar ? "جارٍ تحميل مكتبة الوحوش…" : "Loading Studio monster library…"}</p> : monsters.map((monster, index) => (
          <article className="monster-codex-card" key={monster.id}>
            <div className="monster-codex-art">
              <span>{String(index + 1).padStart(2, "0")}</span>
              <SpriteThumbnail src={monster.image} rows={monster.rows} columns={monster.columns} frameCount={monster.frameCount} alt={ar ? monster.nameAr : monster.name} decorative />
            </div>
            <div className="monster-codex-copy">
              <h2>{ar ? monster.nameAr : monster.name}</h2>
              <p>{ar ? monster.descriptionAr : monster.description}</p>
              <dl>
                <div><dt>{ar ? "الصحة" : "HP"}</dt><dd>{monster.hp}</dd></div>
                <div><dt>{ar ? "السرعة" : "SPEED"}</dt><dd>{monster.speed}</dd></div>
                <div><dt>{ar ? "ضرر النبات" : "PLANT DAMAGE"}</dt><dd>{monster.plantDamage}</dd></div>
                <div><dt>{ar ? "فاصل الهجوم" : "ATTACK INTERVAL"}</dt><dd>{monster.attackIntervalMs} ms</dd></div>
              </dl>
              <small>{ar ? "أول موجة: " : "FIRST WAVE: "}{monster.firstWave} · {ar ? "وزن الظهور: " : "SPAWN WEIGHT: "}{monster.spawnWeight}</small>
            </div>
          </article>
        ))}
        {ready && monsters.length === 0 && <p>{ar ? "لا توجد وحوش منشورة وجاهزة في Studio حالياً." : "No published, battle-ready Studio monsters are available yet."}</p>}
      </section>
      <footer className="monster-codex-footer">
        <p>{ar ? "مكتبة Studio هي المصدر الوحيد لهوية الوحوش وصورها وإحصاءاتها." : "Studio is the only source of monster identity, artwork, animation and combat stats."}</p>
        <Link href="/plants">{ar ? "موسوعة النباتات ←" : "Plant Codex →"}</Link>
      </footer>
    </main>
  );
}
