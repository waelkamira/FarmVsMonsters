"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale, LanguageToggle } from "../LocaleProvider";

export default function MonstersPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [monsters, setMonsters] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/assets/studio-monster-catalog.json", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (active) setMonsters(Array.isArray(data?.monsters) ? data.monsters : []);
      })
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
          <p>{ar ? "تعرض الموسوعة الوحوش المنشورة من الاستديو فقط." : "Only monsters published from Studio appear in this bestiary."}</p>
        </div>
        <div className="monster-codex-total">
          <strong>{String(monsters.length).padStart(2, "0")}</strong>
          <span>{ar ? "وحوش منشورة" : "PUBLISHED MONSTERS"}</span>
        </div>
      </section>

      <section className="monster-codex-progress" aria-label={ar ? "حالة الكتالوج" : "Catalog status"}>
        <div className="monster-codex-progress-label">
          <span>{ar ? "مصدر بيانات الوحوش" : "MONSTER DATA SOURCE"}</span>
          <strong>{ar ? "Studio" : "Studio"}</strong>
        </div>
        <div className="monster-codex-progress-track"><span style={{ width: monsters.length ? "100%" : "0%" }} /></div>
        <div className="monster-codex-stats">
          <span><i className="is-found" />{ar ? "منشور" : "Published"} <b>{monsters.length}</b></span>
          <span><i className="is-hidden" />{ar ? "قيد الإعداد أو غير منشور" : "Draft / unpublished"} <b>—</b></span>
          <span><i className="is-planned" />{ar ? "قائمة مستقبلية ثابتة" : "Hardcoded future roster"} <b>0</b></span>
        </div>
      </section>

      <section className="monster-codex-section">
        <div className="monster-codex-section-heading">
          <div><span>{ar ? "01 / سجل الاستديو" : "01 / STUDIO RECORD"}</span><h2>{ar ? "الوحوش المنشورة" : "Published monsters"}</h2></div>
          <b>{monsters.length}</b>
        </div>
        <div className="monster-codex-grid">
          {loading ? <p>{ar ? "جارٍ تحميل كتالوج الاستديو…" : "Loading Studio catalog…"}</p> : monsters.length === 0
            ? <p>{ar ? "لا توجد وحوش منشورة حالياً. أضف أول وحش من Studio." : "No monsters are published yet. Add the first monster in Studio."}</p>
            : monsters.map((monster, index) => {
              const name = ar ? (monster.nameAr || monster.name || monster.id) : (monster.name || monster.id);
              return (
                <article className="monster-entry is-discovered" key={monster.id}>
                  <div className="monster-entry-art">
                    <span className="monster-entry-index">{String(index + 1).padStart(2, "0")}</span>
                    {monster.path ? <img className="monster-entry-thumb" src={monster.path} alt={name} loading="lazy" /> : <div className="monster-entry-silhouette">👾</div>}
                  </div>
                  <div className="monster-entry-copy">
                    <span className="monster-entry-status">{ar ? "✓ منشور من الاستديو" : "✓ PUBLISHED FROM STUDIO"}</span>
                    <h3>{name}</h3>
                    <p>{ar ? (monster.descriptionAr || monster.description || "وحش منشور من الاستديو.") : (monster.description || "A monster published from Studio.")}</p>
                    <div className="monster-entry-tags">
                      <span>{monster.monsterProfile?.baseArchetype || "standard"}</span>
                      <span>{ar ? "معتمد في كتالوج Studio" : "Studio catalog asset"}</span>
                    </div>
                  </div>
                </article>
              );
            })}
        </div>
      </section>

      <nav className="monster-codex-nav">
        <Link href="/plants">{ar ? "موسوعة النباتات" : "Plant encyclopedia"} <span>←</span></Link>
        <Link href="/stage/1/select">{ar ? "اختيار النباتات" : "Choose plants"} <span>←</span></Link>
      </nav>
    </main>
  );
}
