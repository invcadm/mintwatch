"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "Watchlist", match: (p: string) => p === "/" || p.startsWith("/token") },
  { href: "/incidents", label: "Incidents", match: (p: string) => p.startsWith("/incidents") },
  { href: "/policy", label: "Policy", match: (p: string) => p.startsWith("/policy") },
  { href: "/audit", label: "Audit", match: (p: string) => p.startsWith("/audit") },
  { href: "/demo", label: "Demo", match: (p: string) => p.startsWith("/demo") },
];

function NavLinks({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((item) => {
        const active = item.match(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`${mobile ? "shrink-0" : ""} transition-colors ${active ? "text-ink" : "text-muted hover:text-ink"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

export function HeaderNav() {
  return (
    <nav className="hidden items-center gap-7 text-[13px] sm:flex">
      <NavLinks />
    </nav>
  );
}

export function MobileHeaderNav() {
  return (
    <nav className="flex items-center gap-5 overflow-x-auto border-t border-line px-6 py-2.5 text-[12px] sm:hidden">
      <NavLinks mobile />
    </nav>
  );
}
