"use client";

import Link from "next/link";
import { useLocale, LanguageToggle } from "../LocaleProvider";

export default function HowToPlayPage() {
  const { t, locale } = useLocale();
  const arabic = locale === "ar";

  return (
    <main className="info-shell">
      <article className="info-card">
        <LanguageToggle />
        <p className="eyebrow">{t("FIELD GUIDE")}</p>
        <h1>{t("How to Play")}</h1>
        <p>{arabic
          ? "تُدار النباتات والوحوش وتشكيلات المراحل من Studio. لا يظهر في المعركة إلا المحتوى المنشور والمخصص للمرحلة."
          : "Plants, monsters, and stage rosters are managed in Studio. Only published content assigned to the active stage appears in battle."}</p>

        <h2>{t("1. Choose your plants")}</h2>
        <p>{arabic
          ? "اختر من بطاقات النباتات المتاحة لهذه المرحلة. يحدد Studio تكلفة الطاقة، والصحة، وطريقة الهجوم، وفترة إعادة الاستخدام لكل نبتة."
          : "Choose from the plant cards available for this stage. Studio defines each plant's energy cost, health, attack mode, and recharge time."}</p>

        <h2>{t("2. Plant and interact")}</h2>
        <p>{arabic
          ? "اختر خلية تربة فارغة لزراعة النبتة. تعتمد طريقة عملها وتأثيراتها ومقذوفاتها على إعداداتها وأصولها في Studio."
          : "Choose an empty soil cell to plant. Its behavior, effects, and projectiles come from its Studio configuration and assets."}</p>

        <h2>{t("3. Defend the farmhouse")}</h2>
        <p>{arabic
          ? "تظهر الوحوش المخصصة للموجات من إعدادات المرحلة في Studio. تفاعل معها وفق قدرات النباتات وإعدادات الوحوش المنشورة."
          : "Monsters assigned to the stage's waves in Studio appear during battle. Their behavior is driven by their published monster profiles and plant interactions."}</p>

        <h2>{t("4. Stage content")}</h2>
        <p>{arabic
          ? "إذا لم تكن هناك نباتات أو وحوش منشورة ومخصصة للمرحلة، فستبقى المرحلة بلا محتوى قتالي حتى تضيفه من Studio."
          : "If no plants or monsters are published and assigned to a stage, it remains without combat content until you add it in Studio."}</p>


        <h2>{t("Controls")}</h2>
        <ul>
          {[
            "W A S D or Arrow keys: move the caveman.",
            "Space: use the club when emergency combat is active.",
            "P: pause or open the pause menu.",
            "Mouse: select a configured plant card, then plant in an empty cell or interact with its generated pickups."
          ].map((item) => <li key={item}>{t(item)}</li>)}
        </ul>
        <nav className="info-nav">
          <Link className="primary-link" href="/game">{t("Start Game")}</Link>
          <Link className="secondary-link" href="/">{t("Main Menu")}</Link>
        </nav>
      </article>
    </main>
  );
}
