"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useLocale, LanguageToggle } from "../../LocaleProvider";
import { getPlayerSession, restoreOrInitializeCloudProgress } from "../../../game/services/playerAccount.mjs";

export default function CampaignStagePage() {
  const params = useParams();
  const router = useRouter();
  const { locale } = useLocale();
  const ar = locale === "ar";
  const stageId = String(params?.id || "");
  const [stage, setStage] = useState(null);
  const [state, setState] = useState("loading");

  useEffect(() => {
    let active = true;
    async function load() {
      const number = Number(stageId);
      if (!Number.isInteger(number) || number < 3 || number > 24) { setState("missing"); return; }
      try {
        const [response, session] = await Promise.all([
          fetch("/api/studio/stage-encounters", { cache: "no-store" }),
          getPlayerSession().catch(() => null)
        ]);
        if (!response.ok) throw new Error("stage-load");
        const config = await response.json();
        const published = config?.stages?.[stageId]?.published === true ? config.stages[stageId] : null;
        if (!published) { if (active) setState("missing"); return; }
        let unlocked = 1;
        if (session?.user) {
          try {
            const progress = await restoreOrInitializeCloudProgress();
            unlocked = Number(progress?.progress?.unlockedStage) || 1;
          } catch {}
        }
        if (!active) return;
        if (number > unlocked) { setState("locked"); return; }
        setStage(published);
        setState("ready");
      } catch { if (active) setState("error"); }
    }
    load();
    return () => { active = false; };
  }, [stageId]);

  const title = ar ? "المرحلة " + stageId : "Stage " + stageId;
  return <main className="info-shell" dir={ar ? "rtl" : "ltr"}>
    <article className="info-card stage-intro-card">
      <div className="stages-top"><span className="eyebrow">{ar ? "رحلة إنقاذ الأميرة" : "PRINCESS RESCUE CAMPAIGN"}</span><LanguageToggle /></div>
      {state === "loading" && <p>{ar ? "جارٍ التحقق من المرحلة وتقدمك…" : "Checking stage publication and progress…"}</p>}
      {state === "error" && <p role="alert">{ar ? "تعذر تحميل بيانات المرحلة. حاول مجدداً." : "Could not load this stage. Please try again."}</p>}
      {state === "missing" && <><h1>{ar ? "هذه المرحلة غير منشورة" : "This stage is not published"}</h1><p>{ar ? "ستظهر المرحلة في خريطة العوالم بعد نشرها من الاستديو." : "This world will appear on the campaign map after it is published from Studio."}</p></>}
      {state === "locked" && <><h1>{ar ? "المرحلة مقفلة" : "Stage locked"}</h1><p>{ar ? "أكمل المرحلة السابقة لفتح هذا العالم." : "Complete the previous stage to unlock this world."}</p></>}
      {state === "ready" && <><h1>{title}</h1><p className="stage-story">{ar ? "العالم جاهز للمغامرة. جهّز نباتاتك ثم ابدأ المعركة." : "This world is ready for your adventure. Prepare your plants and enter the battle."}</p><nav className="info-nav"><Link className="primary-link" href={"/stage/1/select?stage=" + stageId}>{ar ? "اختر النباتات وابدأ" : "Choose Plants & Begin"}</Link></nav></>}
      <nav className="info-nav"><Link className="secondary-link" href="/stages">{ar ? "العودة إلى خريطة العوالم" : "Back to World Map"}</Link><Link className="secondary-link" href="/">{ar ? "القائمة الرئيسية" : "Main Menu"}</Link></nav>
    </article>
  </main>;
}
