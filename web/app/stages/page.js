"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, LanguageToggle } from "../LocaleProvider";
import { getPlayerSession, restoreOrInitializeCloudProgress } from "../../game/services/playerAccount.mjs";
import { loadUnlockedStage } from "../../game/rules/phaseOneRules.mjs";
import { CAMPAIGN_WORLD_NODES, getPublishedCampaignStages } from "../../game/data/campaignWorldMap.mjs";

const STAGE_HOTSPOTS = Object.freeze(Array.from({ length: 24 }, (_, index) => {
  const column = index % 6;
  const row = Math.floor(index / 6);
  return {
    id: index + 1,
    left: [14, 28, 43, 57, 72, 86][column],
    top: index === 23 ? 22 : [85, 69, 53, 37][row]
  };
}));

export default function StagesPage() {
  const router = useRouter();
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [stages, setStages] = useState({});
  const [unlockedStage, setUnlockedStage] = useState(1);
  const [completedStages, setCompletedStages] = useState([]);
  const [selectedStage, setSelectedStage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [response, session] = await Promise.all([
          fetch("/api/studio/stage-encounters", { cache: "no-store", credentials: "same-origin" }),
          getPlayerSession().catch(() => null)
        ]);
        if (!response.ok) throw new Error(ar ? "تعذر تحميل المراحل المنشورة." : "Published stages could not be loaded.");
        const config = await response.json();
        const published = getPublishedCampaignStages(config);
        let unlocked = 1, completed = [];
        try { unlocked = Math.max(1, Number(loadUnlockedStage(window.localStorage)) || 1); } catch {}
        if (session?.user) {
          try {
            const restored = await restoreOrInitializeCloudProgress();
            unlocked = Math.max(unlocked, Number(restored?.progress?.unlockedStage) || 1);
            completed = Array.isArray(restored?.progress?.completedStages) ? restored.progress.completedStages : [];
          } catch {}
        }
        if (!active) return;
        setStages(published);
        setUnlockedStage(Math.min(24, unlocked));
        setCompletedStages(completed);
      } catch (cause) {
        if (active) setError(cause?.message || (ar ? "حدث خطأ أثناء تحميل الخريطة." : "The campaign map failed to load."));
      } finally { if (active) setLoading(false); }
    }
    load();
    return () => { active = false; };
  }, [ar]);

  const publishedIds = useMemo(() => Object.keys(stages).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 24).sort((a,b) => a-b), [stages]);
  const currentStage = publishedIds.find(id => id === unlockedStage) || publishedIds.filter(id => id <= unlockedStage).at(-1) || null;
  const completedSet = useMemo(() => new Set(completedStages.map(Number)), [completedStages]);

  function enterStage(id) {
    if (!publishedIds.includes(id) || id > unlockedStage) return;
    setSelectedStage(id);
    window.setTimeout(() => router.push("/stage/" + id), 180);
  }

  function selectAdjacent(direction) {
    if (!publishedIds.length) return;
    const origin = selectedStage || currentStage || publishedIds[0];
    const candidates = publishedIds.filter(id => id <= unlockedStage);
    if (!candidates.length) return;
    const next = candidates.reduce((best, id) => {
      if (direction > 0 && id > origin && (best === null || id < best)) return id;
      if (direction < 0 && id < origin && (best === null || id > best)) return id;
      return best;
    }, null);
    const target = next ?? (direction > 0 ? candidates[0] : candidates[candidates.length - 1]);
    setSelectedStage(target);
    enterStage(target);
  }

  return (
    <main className="campaign-reference-page" dir={ar ? "rtl" : "ltr"}>
      <section className="campaign-reference-board" aria-label={ar ? "خريطة العوالم التفاعلية" : "Interactive world map"}>
        <Image
          className="campaign-reference-art"
          src="/assets/campaign/world-map-reference.webp"
          alt={ar ? "خريطة عوالم المزرعة ورحلة إنقاذ الأميرة" : "Farm worlds and princess rescue campaign map"}
          width={1344}
          height={756}
          priority
          sizes="100vw"
        />

        <div className="campaign-reference-controls">
          <div className="campaign-hotspot campaign-hotspot-language"><LanguageToggle /></div>
          <Link className="campaign-hotspot campaign-hotspot-account" href="/account" aria-label={ar ? "حساب اللاعب" : "Player account"} />
          <Link className="campaign-hotspot campaign-hotspot-home" href="/" aria-label={ar ? "القائمة الرئيسية" : "Main menu"} />

          {STAGE_HOTSPOTS.map(({ id, left, top }) => {
            const stage = stages[String(id)];
            const published = stage?.published === true;
            const unlocked = published && id <= unlockedStage;
            const current = id === currentStage;
            const selected = id === selectedStage;
            const completed = completedSet.has(id);
            const node = CAMPAIGN_WORLD_NODES[id - 1];
            if (!published) return null;
            const label = ar ? node.ar : node.en;
            const className = [
              "campaign-stage-hotspot",
              unlocked ? "is-unlocked" : "is-locked",
              current ? "is-current" : "",
              selected ? "is-selected" : "",
              completed ? "is-completed" : ""
            ].filter(Boolean).join(" ");
            return (
              <button
                key={id}
                type="button"
                className={className}
                style={{ left: left + "%", top: top + "%" }}
                disabled={!unlocked || loading}
                onClick={() => enterStage(id)}
                aria-label={(ar ? "المرحلة " : "Stage ") + id + ": " + label + (unlocked ? (ar ? "، مفتوحة" : ", unlocked") : (ar ? "، مقفلة" : ", locked"))}
                aria-current={current ? "step" : undefined}
                title={label}
              >
                <span className="campaign-stage-hotspot-focus" aria-hidden="true" />
                <span className="campaign-stage-hotspot-status" aria-hidden="true">{completed ? "★" : unlocked ? "✓" : "🔒"}</span>
              </button>
            );
          })}

          <button type="button" className="campaign-hotspot campaign-hotspot-prev" onClick={() => selectAdjacent(-1)} aria-label={ar ? "المرحلة المفتوحة السابقة" : "Previous unlocked stage"} disabled={!publishedIds.length || loading} />
          <button type="button" className="campaign-hotspot campaign-hotspot-next" onClick={() => selectAdjacent(1)} aria-label={ar ? "المرحلة المفتوحة التالية" : "Next unlocked stage"} disabled={!publishedIds.length || loading} />
        </div>

        {loading && <div className="campaign-reference-message" role="status">{ar ? "جارٍ تحميل تقدمك…" : "Loading your progress…"}</div>}
        {error && <div className="campaign-reference-message is-error" role="alert">{error}</div>}
        {!loading && !error && publishedIds.length === 0 && (
          <div className="campaign-reference-message">{ar ? "لا توجد مراحل منشورة بعد." : "No published stages yet."}</div>
        )}
      </section>
      <p className="campaign-reference-accessible-summary">
        {ar
          ? "المرحلة المفتوحة حالياً: " + (currentStage ?? "—") + " من 24. اختر أي مرحلة مفتوحة للانتقال إلى تجهيز النباتات."
          : "Current unlocked stage: " + (currentStage ?? "—") + " of 24. Select any unlocked stage to prepare your plants."}
      </p>
    </main>
  );
}
