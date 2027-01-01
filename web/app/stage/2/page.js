"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, LanguageToggle } from "../../LocaleProvider";
import { getPlayerSession, readLocalPlayerProgress, restoreOrInitializeCloudProgress } from "../../../game/services/playerAccount.mjs";

export default function StageTwoIntroPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const router = useRouter();
  const [state, setState] = useState("checking");

  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const [response, session] = await Promise.all([
          fetch("/api/studio/stage-encounters", { cache: "no-store" }),
          getPlayerSession().catch(() => null)
        ]);
        if (!response.ok) throw new Error("stage-load");
        const config = await response.json();
        if (config?.stages?.["2"]?.published !== true) { if (active) setState("unpublished"); return; }
        let unlocked = readLocalPlayerProgress().unlockedStage;
        if (session?.user) {
          const progress = await restoreOrInitializeCloudProgress();
          unlocked = Number(progress?.progress?.unlockedStage) || 1;
        }
        if (!active) return;
        if (unlocked >= 2) setState("unlocked");
        else { setState("locked"); router.replace("/stages"); }
      } catch { if (active) setState("error"); }
    }
    check();
    return () => { active = false; };
  }, [router]);

  return <main className="info-shell" dir={ar ? "rtl" : "ltr"}>
    <article className="info-card stage-intro-card stage-two-intro-card">
      <div className="stages-top"><span className="eyebrow">{ar ? "العالم الثاني" : "WORLD TWO"}</span><LanguageToggle /></div>
      {state === "checking" && <p>{ar ? "جارٍ التحقق من تقدم الحملة…" : "Checking campaign progress…"}</p>}
      {state === "error" && <p role="alert">{ar ? "تعذر تحميل المرحلة. حاول مجدداً." : "Could not load this stage. Please try again."}</p>}
      {state === "unpublished" && <><h1>{ar ? "المرحلة غير منشورة" : "Stage not published"}</h1><p>{ar ? "ستظهر في خريطة العوالم بعد نشرها من الاستديو." : "This world will appear after it is published from Studio."}</p></>}
      {state === "locked" && <p>{ar ? "أكمل المرحلة الأولى لفتح هذا العالم." : "Complete Stage 1 to unlock this world."}</p>}
      {state === "unlocked" && <><h1>{ar ? "المرحلة الثانية: مغامرة جديدة" : "Stage Two: A New Adventure"}</h1><p className="stage-story">{ar ? "أرض جديدة تنتظرك. جهّز نباتاتك وتابع رحلة إنقاذ الأميرة." : "A new land awaits. Prepare your plants and continue the princess rescue journey."}</p><nav className="info-nav"><Link className="primary-link" href="/stage/1/select?stage=2">{ar ? "اختر النباتات وابدأ" : "Choose Plants & Begin"}</Link></nav></>}
      <nav className="info-nav"><Link className="secondary-link" href="/stages">{ar ? "العودة إلى خريطة العوالم" : "Back to World Map"}</Link><Link className="secondary-link" href="/">{ar ? "القائمة الرئيسية" : "Main Menu"}</Link></nav>
    </article>
  </main>;
}
