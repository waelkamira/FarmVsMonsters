"use client";

import Link from "next/link";
import { useLocale, LanguageToggle } from "../LocaleProvider";
import stageConfig from "../../game/data/stageEncounterConfig.json";
import { CAMPAIGN_WORLDS, MISSIONS_PER_WORLD, getCampaignMissionAvailability } from "../../game/data/campaignWorlds.mjs";

function MissionNode({ world, mission, ar, stageConfig }) {
  const availability = getCampaignMissionAvailability(world.id, mission, stageConfig);
  const isPlayable = availability.playable;
  const className = [
    "campaign-mission-node",
    isPlayable ? "is-playable" : "",
    !isPlayable ? "is-locked" : ""
  ].filter(Boolean).join(" ");

  const content = (
    <>
      <span className="campaign-mission-number">{String(mission).padStart(2, "0")}</span>
      <span className="campaign-mission-state">
        {isPlayable ? "▶" : "🔒"}
      </span>
    </>
  );

  if (isPlayable) {
    return <Link className={className} href={`/stage/${availability.stageId}`} aria-label={ar ? `ابدأ المهمة ${mission}` : `Start mission ${mission}`}>{content}</Link>;
  }
  const label = availability.implemented
    ? (ar ? "المرحلة قيد الإعداد أو لم تُنشر بعد" : "Stage is configured or awaiting publication")
    : (ar ? "مهمة مخططة لم تُنفذ بعد" : "Planned mission is not implemented");
  return <span className={className} aria-label={`${ar ? `المهمة ${mission}: ` : `Mission ${mission}: `}${label}`}>{content}</span>;
}

export default function StagesPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const playableMissionCount = CAMPAIGN_WORLDS.reduce((count, world) =>
    count + Array.from({ length: MISSIONS_PER_WORLD }, (_, index) =>
      getCampaignMissionAvailability(world.id, index + 1, stageConfig).playable ? 1 : 0
    ).reduce((sum, value) => sum + value, 0), 0);

  return (
    <main className="campaign-map-shell" dir={ar ? "rtl" : "ltr"}>
      <div className="campaign-map-topbar">
        <Link className="campaign-map-back" href="/">{ar ? "← القائمة الرئيسية" : "← Main Menu"}</Link>{" "}
        <Link className="campaign-map-secondary" href="/account">{ar ? "حساب اللاعب" : "Player Account"}</Link>
        <LanguageToggle />
      </div>

      <header className="campaign-map-heading">
        <span className="campaign-map-eyebrow">{ar ? "رحلة إنقاذ الأميرة" : "THE RESCUE CAMPAIGN"}</span>
        <h1>{ar ? "خريطة العوالم" : "World Map"}</h1>
        <p>{ar
          ? "11 أرضاً تنتظر المزارع. افتح الطريق تدريجياً، ودافع عن كل أرض ضد موجات الوحوش."
          : "Eleven lands await the farmer. Open the path step by step and defend each land against its unique monster forces."}</p>
        <div className="campaign-map-stats">
          <span><strong>11</strong>{ar ? " عالماً مخططاً" : " planned worlds"}</span>
          <span><strong>10</strong>{ar ? " مهمات لكل عالم" : " planned missions per world"}</span>
          <span><strong>{playableMissionCount}</strong>{ar ? " مهمة منشورة وقابلة للعب" : " published playable missions"}</span>
        </div>
      </header>

      <section className="campaign-map-legend" aria-label={ar ? "دليل الخريطة" : "Map legend"}>
        <span><i className="legend-dot legend-playable" />{ar ? "قابلة للعب" : "Playable"}</span>
        <span><i className="legend-dot legend-locked" />{ar ? "مخططة أو بانتظار النشر" : "Planned or awaiting publication"}</span>
      </section>

      <section className="campaign-world-list" aria-label={ar ? "مناطق الحملة" : "Campaign regions"}>
        {CAMPAIGN_WORLDS.map((world, index) => {
          const worldPlayable = Array.from({ length: MISSIONS_PER_WORLD }, (_, missionIndex) =>
            getCampaignMissionAvailability(world.id, missionIndex + 1, stageConfig).playable
          ).some(Boolean);
          return (
            <article className={`campaign-world-card theme-${world.theme} ${worldPlayable ? "world-is-open" : "world-is-locked"}`} key={world.id}>
              <div className="campaign-world-main">
                <div className="campaign-world-emblem" aria-hidden="true">{world.icon}</div>
                <div className="campaign-world-copy">
                  <div className="campaign-world-kicker">
                    <span>{ar ? `العالم ${String(index + 1).padStart(2, "0")}` : `WORLD ${String(index + 1).padStart(2, "0")}`}</span>
                    <b>{worldPlayable ? (ar ? "متاح" : "AVAILABLE") : (ar ? "مخطط" : "PLANNED")}</b>
                  </div>
                  <h2>{ar ? world.ar : world.name}</h2>
                  <p className="campaign-world-subtitle">{ar ? world.subtitleAr : world.subtitle}</p>
                  <p className="campaign-world-description">{ar ? world.descriptionAr : world.description}</p>
                </div>
              </div>

              <div className="campaign-mission-track">
                <div className="campaign-track-label">
                  <span>{ar ? "مسار المهمات" : "MISSION PATH"}</span>
                  <small>{ar ? "10 مهمات مخططة" : "10 planned missions"}</small>
                </div>
                <div className="campaign-mission-nodes">
                  {Array.from({ length: MISSIONS_PER_WORLD }, (_, missionIndex) => (
                    <MissionNode
                      key={missionIndex + 1}
                      world={world}
                      mission={missionIndex + 1}
                      ar={ar}
                      stageConfig={stageConfig}
                    />
                  ))}
                </div>
                <div className="campaign-world-footnote">
                  {worldPlayable
                    ? (ar ? "تظهر المهمة القابلة للعب فقط بعد تنفيذ المرحلة وإعدادها ونشرها." : "A mission is playable only after its stage is implemented, configured, and published.")
                    : (ar ? "منطقة مخططة؛ المهمات غير المنشورة أو غير المنفذة لا تفتح اللعب." : "Planned region; unpublished or unimplemented missions do not unlock gameplay.")}
                </div>
              </div>
            </article>
          );
        })}
      </section>

      <footer className="campaign-map-footer">
        <p>{ar
          ? "الخريطة تعرض الخطة طويلة المدى، ولا تعني أن جميع المهمات أو المناطق جاهزة للعب. لن تُفتح أي معركة قبل تنفيذها واختبارها."
          : "This map shows the long-term campaign plan; it does not mean every mission or region is playable. No battle will unlock before it is implemented and tested."}</p>
        <Link href="/plants" className="campaign-map-secondary">{ar ? "موسوعة النباتات" : "Plant Codex"}</Link>
        <Link href="/monsters" className="campaign-map-secondary">{ar ? "موسوعة الوحوش" : "Monster Codex"}</Link>
      </footer>
    </main>
  );
}
