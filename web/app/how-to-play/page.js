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
          {arabic
            ? "يتم تحديد تشكيلات النباتات والوحوش ومواعيد الموجات لكل مرحلة من خلال الاستديو."
            : "Each stage's plant and monster roster and wave timing are configured in Studio."}
        </p>

        <h2>{arabic ? "1. اختر نباتك" : t("1. Choose your plant")}</h2>
        <p>{arabic ? "اختر بطاقة نبات متاحة في شريط المرحلة. تكلفة الطاقة وسلوك كل نبات محددان في الاستديو." : "Choose an available plant card from the current stage's seed bar. Each plant's energy cost and behavior are configured in Studio."}</p>

        <h2>{arabic ? "2. ازرع واجمع الطاقة" : t("2. Plant and collect")}</h2>
        <p>{arabic ? "اختر خلية تراب فارغة. يتحرك الفلاح إليها ويزرع البطاقة ثم يعود إلى مكانه. النباتات المنتجة للطاقة تنشئ وحدات طاقة قابلة للجمع وفق إعدادات الاستديو. اجمعها قبل انتهاء صلاحيتها؛ ويُطبق الحد الأقصى للطاقة عند الجمع." : "Choose an empty soil cell. The caveman walks there, plants the selected seed, and returns to his original position. Energy-producing plants create collectible energy pickups according to their Studio settings. Collect each pickup before it expires; the energy cap applies when you collect it."}</p>

        <h2>{arabic ? "3. احمِ المزرعة" : t("3. Protect the farmhouse")}</h2>
        <p>{arabic ? "تتوقف الوحوش لالتهام النباتات الدفاعية التي يضبطها الاستديو لإغلاق مسارها. إذا تجاوزتها تهاجم المزرعة. تخسر المعركة عندما تصل صحة المزرعة إلى الصفر." : "Monsters stop to eat defensive plants configured to block their lane. If they break through, they attack the farmhouse. The battle is lost when farmhouse health reaches zero."}</p>

        <h2>{arabic ? "4. قتال الطوارئ بالعصا" : t("4. Emergency club combat")}</h2>
        <p>{arabic ? "إذا دُمّرت جميع النباتات الدفاعية، يستطيع الفلاح استخدام عصاه. زراعة مدافع جديد تنهي قتال الطوارئ فوراً." : "If every defensive plant is destroyed, the caveman can use his club. Planting a new defender successfully ends emergency combat immediately."}</p>

        <h2>{arabic ? "التحكم" : t("Controls")}</h2>
        <ul>
          {(arabic
            ? [
                "W A S D أو الأسهم: تحريك الفلاح.",
                "المسافة: استخدام العصا أثناء قتال الطوارئ.",
                "P: الإيقاف المؤقت أو فتح قائمة التوقف.",
                "الفأرة: اختر نباتاً متاحاً من الاستديو ثم ازرعه في خلية فارغة؛ واجمع وحدات الطاقة التي تنتجها نباتات الطاقة."
              ]
            : [
                "W A S D or Arrow keys: move the caveman.",
                "Space: use the club when emergency combat is active.",
                "P: pause or open the pause menu.",
                "Mouse: select an available Studio plant, then plant in an empty cell; collect energy pickups produced by energy plants."
              ]).map((item) => <li key={item}>{item}</li>)}
        </ul>
        <nav className="info-nav">
          <Link className="primary-link" href="/game">{t("Start Game")}</Link>
          <Link className="secondary-link" href="/">{t("Main Menu")}</Link>
        </nav>
      </article>
    </main>
  );
}
