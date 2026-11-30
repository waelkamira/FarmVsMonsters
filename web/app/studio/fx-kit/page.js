import Link from "next/link";

export const metadata = { title: "FX Studio | FarmVsMonsters" };

export default function FxStudioWorkspacePage() {
  return (
    <main className="studio-shell fx-studio-workspace" dir="rtl">
      <header className="studio-head">
        <div>
          <small>FARM VS MONSTERS · ANIMATION & VFX</small>
          <h1>FX Studio الأصلي</h1>
          <p>محرر الحركة والمؤثرات الكامل: الحركة، الانضغاط، الغبار، الدخان، الهجوم، المقذوفات، الإصابة والموت.</p>
        </div>
        <div className="studio-head-actions">
          <Link href="/studio">العودة إلى Studio ↗</Link>
          <Link href="/studio/effects">مكتبة التأثيرات ↗</Link>
        </div>
      </header>
      <section className="studio-detail-panel fx-studio-workspace-info">
        <b>طريقة الاستخدام</b>
        <p>اختر وحدة تجريبية أو افتح أطلس اللعبة وملفات بياناتها من داخل المحرر. تعديلات المحرر تُحفظ محلياً في هذا المتصفح، ويمكن تصديرها بصيغة fx_profiles.json ثم استيرادها على الأصل من صفحة تفاصيله.</p>
        <p>المحرر يعمل في مساحة معزولة ويستخدم إصدار Phaser 3.90 المتوافق مع محرك اللعبة؛ لا يحمّل Phaser 4 منفصلاً ولا يغيّر شاشة المعركة.</p>
      </section>
      <iframe className="fx-studio-workspace-frame" src="/fx-kit/fx_studio.html" title="FX Studio الأصلي لتحرير الحركة والمؤثرات" loading="eager" allow="clipboard-read; clipboard-write" />
    </main>
  );
}
