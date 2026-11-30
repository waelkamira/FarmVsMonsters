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
        <p>
          {t("Each stage's waves, plants, and monsters are configured and published from Studio. Follow the live battle HUD for the current wave and remaining monsters.")}
        </p>

        <h2>{t("1. Choose your plant")}</h2>
        <p>{t("Select any plant available in the published stage. Its energy cost, role, and combat behavior are configured in Studio. You begin with 150 energy, and each defeated monster rewards you with 8 coins.")}</p>

        <h2>{t("2. Plant and collect")}</h2>
        <p>{t("Choose an empty soil cell. The farmer runs there, plants your selected seed, and returns. Each plant follows its Studio combat profile. Collect energy pickups before they expire. Energy is capped at 300.")}</p>

        <h2>{t("3. Protect the farmhouse")}</h2>
        <p>{t("Monsters stop to eat plants blocking their lane. If they break through, they attack the farmhouse over time. The battle is lost only when farmhouse health reaches zero.")}</p>

        <h2>{t("4. Emergency club combat")}</h2>
        <p>{t("If every defensive plant is destroyed, the caveman can use his club. Planting a new defender successfully ends emergency combat immediately.")}</p>

        <h2>{t("Controls")}</h2>
        <ul>
          {[
            "W A S D or Arrow keys: move the caveman.",
            "Space: use the club when emergency combat is active.",
            "P: pause or open the pause menu.",
            "Mouse: select a plant available in the stage, then plant it in an empty cell; collect energy pickups to refill your energy."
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
