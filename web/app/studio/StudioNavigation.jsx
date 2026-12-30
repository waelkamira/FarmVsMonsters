"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS = [
  {
    label: "الرئيسية",
    links: [
      { href: "/studio", label: "لوحة الاستديو", exact: true, icon: "⌂" },
    ],
  },
  {
    label: "الاستيراد",
    links: [
      { href: "/studio/atlas-import", label: "استيراد الشخصيات", icon: "▦", featured: true },
    ],
  },
  {
    label: "إنشاء وتحرير",
    links: [
      { href: "/studio/single-image", label: "محرر الوحوش", icon: "✦" },
      { href: "/studio/effects", label: "مكتبة التأثيرات", icon: "✧" },
      { href: "/fx-studio", label: "FX Studio", icon: "⚡" },
    ],
  },
  {
    label: "المراحل والجودة",
    links: [
      { href: "/studio/stages", label: "محرر المراحل", icon: "🗺️", featured: true },
      { href: "/studio/stages/plants", label: "نباتات المراحل", icon: "🌿" },
      { href: "/studio/battle-hud", label: "محرر شاشة المعركة", icon: "🎛️", featured: true },
      { href: "/studio/plant-selection", label: "محرر اختر نباتاتك!", icon: "🌱", featured: true },
      { href: "/studio/battle-grid", label: "محرر هندسة الشبكة", icon: "⌗", featured: true },
      { href: "/studio/stages/monsters", label: "وحوش المراحل", icon: "👹" },
      { href: "/studio/stages/review", label: "مراجعة المراحل", icon: "✓" },
      { href: "/studio/testing", label: "اختبار الأصول", icon: "⌕" },
      { href: "/studio/release", label: "مركز الإصدار", icon: "⇧" },
    ],
  },
];

function isActive(pathname, href, exact) {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

export default function StudioNavigation() {
  const pathname = usePathname() || "/studio";

  return (
    <header className="studio-global-nav" dir="rtl">
      <div className="studio-global-nav-inner">
        <div className="studio-global-nav-brand">
          <span className="studio-global-nav-mark" aria-hidden="true">FvM</span>
          <div>
            <strong>FarmVsMonsters</strong>
            <small>STUDIO WORKSPACE</small>
          </div>
        </div>

        <nav className="studio-global-nav-groups" aria-label="التنقل الرئيسي في الاستديو">
          {GROUPS.map((group) => (
            <section className="studio-global-nav-group" key={group.label} aria-label={group.label}>
              <span className="studio-global-nav-group-label">{group.label}</span>
              <div className="studio-global-nav-links">
                {group.links.map((link) => {
                  const active = isActive(pathname, link.href, link.exact);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={[
                        "studio-global-nav-link",
                        active ? "is-active" : "",
                      ].filter(Boolean).join(" ")}
                      aria-current={active ? "page" : undefined}
                    >
                      <span className="studio-global-nav-icon" aria-hidden="true">{link.icon}</span>
                      <span>{link.label}</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>
      </div>
    </header>
  );
}
