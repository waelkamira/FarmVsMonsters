"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale, LanguageToggle } from "../LocaleProvider";
import SpriteThumbnail from "../components/SpriteThumbnail.jsx";

export default function MonstersPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [monsters, setMonsters] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/assets/studio-monster-catalog.json", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (active) setMonsters(Array.isArray(data?.monsters) ? data.monsters : []); })
      .catch(() => { if (active) setMonsters([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <main className="monster-codex">
      <header className="monster-codex-topbar">
        <Link href="/" className="monster-codex-back">{ar ? "العودة للقائمة" : "Back to menu"}</Link>
        <span className="monster-codex-brand">FARM <i>VS</i> MONSTERS</span>
        <LanguageToggle />
      </header>

      <section className="monster-codex-hero">
        <div className="monster-codex-heading">
          <span className="monster-codex-kicker">{ar ? "أرشيف المواجهات · سجل المخلوقات" : "ENCOUNTER ARCHIVE · CREATURE INDEX"}</span>
          <h1>{ar ? "موسوعة الوحوش" : "Monster Bestiary"}</h1>
          <p>{ar ? "تعرض الموسوعة الوحوش التي أُنشئت ونُشرت من Studio." : "The bestiary lists monsters created and published through Studio."}</p>
        </div>
        <div className="monster-codex-total">
          <strong>{String(monsters.length).padStart(2, "0")}</strong>
          <span>{ar ? "وحوش منشورة" : "PUBLISHED MONSTERS"}</span>
        </div>
      </section>

      <section className="monster-codex-section">
        <div className="monster-codex-section-heading">
          <div><span>{ar ? "01 / سجل الوحوش" : "01 / MONSTER CATALOG"}</span><h2>{ar ? "الوحوش المنشورة" : "Published monsters"}</h2></div>
          <b>{monsters.length}</b>
        </div>
        {loading ? <p>{ar ? "جارٍ تحميل كتالوج الوحوش…" : "Loading monster catalog…"}</p> : monsters.length === 0 ? (
          <p className="monster-future-note">{ar ? "لا توجد وحوش منشورة بعد. أضف أول وحش من Studio." : "No monsters are published yet. Create your first monster in Studio."}</p>
        ) : <div className="monster-codex-grid">
          {monsters.map((monster, index) => {
            const rows = Math.max(1, Number(monster.rows) || 1);
            const columns = Math.max(1, Number(monster.columns) || 1);
            const frameCount = Math.max(1, Number(monster.frameCount) || rows * columns);
            const profile = monster.monsterProfile || {};
            return (
              <article className="monster-entry is-discovered" key={monster.id}>
                <div className="monster-entry-art">
                  <span className="monster-entry-index">{String(index + 1).padStart(2, "0")}</span>
                  <SpriteThumbnail src={monster.path} rows={rows} columns={columns} frameCount={frameCount} alt={ar ? monster.nameAr || monster.name : monster.name} className="monster-entry-thumb" />
                </div>
                <div className="monster-entry-copy">
                  <span className="monster-entry-status">{ar ? "✓ منشور من Studio" : "✓ PUBLISHED FROM STUDIO"}</span>
                  <h3>{ar ? monster.nameAr || monster.name : monster.name}</h3>
                  <p>{ar ? monster.descriptionAr || monster.description || "" : monster.description || monster.descriptionAr || ""}</p>
                  <div className="monster-entry-tags">
                    {Number.isFinite(Number(profile.baseHp)) && <span>{Number(profile.baseHp)} HP</span>}
                    {Number.isFinite(Number(profile.speed)) && <span>{Number(profile.speed)} speed</span>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>}
      </section>

      <nav className="monster-codex-nav">
        <Link href="/plants">{ar ? "موسوعة النباتات" : "Plant encyclopedia"} <span>←</span></Link>
        <Link href="/stage/1/select">{ar ? "اختيار النباتات" : "Choose plants"} <span>←</span></Link>
      </nav>
    </main>
  );
}
