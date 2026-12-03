"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// SPEC v2: 動態 · 地圖 · 口袋 · 我的. Pages that belong to a tab light it up too.
const TABS = [
  { href: "/feed", label: "動態", also: ["/friends", "/invite", "/notifications"] },
  { href: "/map", label: "地圖", also: [] },
  { href: "/pocket", label: "口袋", also: ["/lists"] },
  { href: "/me", label: "我的", also: [] },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-1/2 z-20 w-full max-w-[430px] -translate-x-1/2 border-t border-hairline bg-surface pb-[env(safe-area-inset-bottom)]">
      <ul className="flex">
        {TABS.map((tab) => {
          const active = [tab.href, ...tab.also].some((p) => pathname.startsWith(p));
          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                // Text sits near the top of the row, away from the iPhone's swipe-up bar.
                className={`flex h-16 flex-col items-center justify-start gap-1 pt-2 text-[13px] font-medium ${
                  active ? "text-ink" : "text-muted-2"
                }`}
              >
                {tab.label}
                <span
                  className={`h-1 w-1 rounded-full ${active ? "bg-accent" : "bg-transparent"}`}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
