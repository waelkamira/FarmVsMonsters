import Link from "next/link";
import "../studio.css";
import FxStudioFrame from "./FxStudioFrame.jsx";

export const metadata = { title: "FX Studio | FarmVsMonsters" };

export default async function FxStudioWorkspacePage({ searchParams }) {
  const params = await searchParams;
  const assetId = typeof params?.asset === "string" ? params.asset : "";
  return (
    <main className="studio-shell fx-studio-workspace" dir="rtl">
      <header className="studio-head">
        <div>
          <small>FARM VS MONSTERS · ANIMATION & VFX</small>
          <h1>FX Studio الأصلي</h1>
          <p>محرر الحركة والمؤثرات الأصلي بكل أقسامه ومعاينته وأدوات ضبط نقاط التأثير.</p>
        </div>
        <div className="studio-head-actions">
          <Link href="/studio">العودة إلى Studio ↗</Link>
          <Link href="/studio/effects">مكتبة التأثيرات ↗</Link>
          {assetId && <Link href={"/studio/assets/" + encodeURIComponent(assetId)}>العودة إلى الأصل ↗</Link>}
        </div>
      </header>
      <FxStudioFrame assetId={assetId} />
    </main>
  );
}
