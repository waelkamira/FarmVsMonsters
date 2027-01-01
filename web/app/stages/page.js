"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLocale, LanguageToggle } from "../LocaleProvider";
import { getPlayerSession, restoreOrInitializeCloudProgress } from "../../game/services/playerAccount.mjs";
import { loadUnlockedStage } from "../../game/rules/phaseOneRules.mjs";

const WORLDS = [
  ["وادي المزرعة","Farm Valley","🌻","farm"],["ساحل النخيل","Palm Coast","🏝️","coast"],["حقول السكة المهجورة","Forgotten Rail Fields","🚂","frontier"],["هضبة الربيع المتجمد","Frozen Spring Highlands","❄️","ice"],["المدينة المائية الغارقة","Sunken Water City","🏛️","flood"],["حدائق التروس","Clockwork Gardens","⚙️","clockwork"],["واحة الأرواح","Spirit Oasis","🌙","spirit"],["مهرجان الزهور","Flower Festival","🎪","festival"],["الأدغال البدائية","Primeval Jungle","🌴","jungle"],["كهف الكريستال المتوهج","Glowing Crystal Cave","💎","crystal"],["واحة النخيل العذبة","Fresh Palm Oasis","🌴","oasis"],["هضبة الينابيع الدافئة","Warm Springs Plateau","♨️","spring"],["غابة الفطر العجيبة","Wonder Mushroom Forest","🍄","mushroom"],["وادي العظام المزهر","Blooming Bone Valley","🦴","bone"],["جزيرة السندباد الخضراء","Sindbad's Green Island","🌿","island"],["جزيرة السحاب الطائرة","Floating Cloud Island","☁️","cloud"],["مستنقع الزنبق","Lily Marsh","🪷","marsh"],["وادي البلورات المزهرة","Blooming Crystal Valley","🔮","gem"],["وادي نسيم العواصف","Stormwind Valley","🌪️","storm"],["غابة الرعد الجوية","Sky Thunder Forest","🌩️","thunder"],["القلعة الحجرية الخضراء","Green Stone Castle","🏰","castle"],["وادي النهر المتدفق","Rushing River Valley","🌊","river"],["وادي الديناصورات العشبي","Dinosaur Grasslands","🦕","dinosaur"],["قلعة الزهور الكبرى","Grand Flower Castle","🌸","final"]
];

export default function StagesPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [stages, setStages] = useState({});
  const [unlockedStage, setUnlockedStage] = useState(1);
  const [completedStages, setCompletedStages] = useState([]);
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
        const published = Object.fromEntries(Object.entries(config?.stages || {}).filter(([, stage]) => stage?.published === true));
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
  const completedSet = useMemo(() => new Set(completedStages), [completedStages]);

  return (
    <main className="campaign-worldmap-shell" dir={ar ? "rtl" : "ltr"}>
      <header className="campaign-worldmap-topbar">
        <Link href="/" className="worldmap-wood-button">{ar ? "← القائمة الرئيسية" : "← Main menu"}</Link>
        <div className="worldmap-brand">Farm <span>vs</span> Monsters</div>
        <div className="worldmap-top-actions"><Link href="/account" className="worldmap-wood-button">{ar ? "حساب اللاعب" : "Player account"}</Link><LanguageToggle /></div>
      </header>
      <section className="campaign-worldmap-title">
        <span className="worldmap-title-flourish">✦ 🌿 ✦</span>
        <p>{ar ? "رحلة إنقاذ الأميرة" : "THE PRINCESS RESCUE JOURNEY"}</p>
        <h1>{ar ? "خريطة العوالم" : "World Map"}</h1>
        <div className="worldmap-title-sub">{ar ? "24 عالماً تنتظر المزارع… افتح الطريق وأنقذ المزرعة!" : "24 worlds await. Follow the trail and save the farm!"}</div>
        <div className="worldmap-progress"><span>{ar ? "العوالم المنشورة" : "PUBLISHED WORLDS"}</span><strong>{publishedIds.length} / 24</strong><i><b style={{ width: (publishedIds.length / 24 * 100) + "%" }} /></i></div>
      </section>
      <section className="campaign-worldmap-board" aria-label={ar ? "مسار عوالم الحملة" : "Campaign world path"}>
        <div className="worldmap-landscape worldmap-landscape-back" aria-hidden="true"><span>🌲</span><span>⛰️</span><span>🏡</span><span>🌳</span><span>🏰</span></div>
        <svg className="worldmap-path" viewBox="0 0 1200 700" preserveAspectRatio="none" aria-hidden="true"><path d="M100 110 C260 20 390 190 550 110 S850 20 1100 110 S1000 280 800 280 S400 200 100 390 S400 540 600 500 S950 390 1100 600" /></svg>
        <div className="campaign-worldmap-grid">
          {WORLDS.map(([nameAr,nameEn,icon,theme], index) => {
            const id=index+1, stage=stages[String(id)], published=stage?.published===true;
            if (!published) return null;
            const unlocked=id<=unlockedStage, completed=completedSet.has(id), current=id===currentStage;
            const label=ar?nameAr:nameEn;
            const href=id===1?"/stage/1":id===2?"/stage/2":"/stage/"+id;
            return <article key={id} className={"worldmap-stage theme-"+theme+(unlocked?" is-unlocked":" is-locked")+(current?" is-current":"")}>
              {unlocked ? <Link href={href} className="worldmap-stage-link" aria-label={(ar?"افتح المرحلة ":"Open stage ")+id+": "+label}>
                <span className="worldmap-stage-art"><span>{icon}</span><i>{completed?"✓":"★"}</i></span>
                <span className="worldmap-stage-caption"><b>{ar?"العالم":"WORLD"} {String(id).padStart(2,"0")}</b><strong>{label}</strong></span>
                <span className="worldmap-stage-status">{completed?(ar?"مكتملة · العب مجدداً":"Complete · Replay"):current?(ar?"تابع اللعب":"Continue"):(ar?"مفتوحة":"UNLOCKED")}</span>
              </Link> : <div className="worldmap-stage-link" aria-label={(ar?"المرحلة ":"Stage ")+id+" "+(ar?"مقفلة":"locked")}>
                <span className="worldmap-stage-art"><span>{icon}</span><i>🔒</i></span>
                <span className="worldmap-stage-caption"><b>{ar?"العالم":"WORLD"} {String(id).padStart(2,"0")}</b><strong>{label}</strong></span>
                <span className="worldmap-stage-status">{ar?"أكمل المرحلة السابقة لفتحها":"Complete the previous stage"}</span>
              </div>}
            </article>;
          })}
        </div>
        {!loading && publishedIds.length===0 && <div className="worldmap-empty"><span>🌱</span><h2>{ar?"العوالم قيد التجهيز":"Worlds are being prepared"}</h2><p>{ar?"ستظهر هنا كل مرحلة فور نشرها من الاستديو.":"Every stage will appear here as soon as it is published from Studio."}</p></div>}
        {loading && <div className="worldmap-empty">{ar?"جارٍ تحميل العوالم…":"Loading worlds…"}</div>}
        {error && <div className="worldmap-error" role="alert">{error}</div>}
        <div className="worldmap-board-decor" aria-hidden="true">🌼 🌿 🪨 🌻 🍄 🌱</div>
      </section>
      <footer className="campaign-worldmap-footer">
        <div><strong>{ar?"تقدم رحلتك":"YOUR JOURNEY"}</strong><span>{ar?"المرحلة المفتوحة":"CURRENT STAGE"}: {currentStage?String(currentStage).padStart(2,"0"):"—"}</span><span>{ar?"المراحل المكتملة":"COMPLETED"}: {completedStages.length}</span></div>
        {currentStage && <Link href={currentStage===1?"/stage/1":currentStage===2?"/stage/2":"/stage/"+currentStage} className="worldmap-continue">{ar?"تابع المرحلة":"CONTINUE"} <b>➜</b></Link>}
      </footer>
    </main>
  );
}
