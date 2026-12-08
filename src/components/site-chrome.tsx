import Link from "next/link";
import { HeaderNav, MobileHeaderNav } from "./header-nav";
import { LogoMark } from "./logo";

export function AnnouncementBar() {
  return (
    <div className="border-b border-line bg-accent-bg">
      <div className="mx-auto max-w-[1120px] px-6 py-2.5 text-center text-[12px] text-ink sm:text-[13px]">
        Built for the Long Tail hackathon
        <span className="text-muted"> — CoinGecko × Superteam</span>
        <span className="hidden text-muted sm:inline"> · AI Agents</span>
      </div>
    </div>
  );
}

export function SiteHeader({ workerAlive, openIncidents }: { workerAlive: boolean; openIncidents: number }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="text-accent">
              <LogoMark className="h-5 w-5" />
            </span>
            <span className="text-[16px] font-semibold tracking-[-0.03em]">Mintwatch</span>
          </Link>
          <HeaderNav />
        </div>
        <div className="flex items-center gap-3">
          {openIncidents > 0 ? (
            <Link href="/incidents" className="hidden items-center gap-1.5 text-[12px] text-muted transition-colors hover:text-ink sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-amber" />
              {openIncidents} open
            </Link>
          ) : null}
          <span className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className={`h-1.5 w-1.5 rounded-full ${workerAlive ? "live-dot bg-accent" : "bg-faint"}`} />
            {workerAlive ? "Live" : "Idle"}
          </span>
        </div>
      </div>
      <MobileHeaderNav />
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-4 px-6 py-7 text-[12px] text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>Mintwatch — continuous token risk, with receipts.</p>
        <div className="flex flex-wrap items-center gap-4">
          <a href="https://www.coingecko.com" target="_blank" rel="noreferrer" className="hover:text-ink">
            Data provided by CoinGecko
          </a>
          <span className="text-line2">·</span>
          <a href="https://solana.com" target="_blank" rel="noreferrer" className="hover:text-ink">
            Built on Solana
          </a>
          <span className="text-line2">·</span>
          <span>No autonomous signatures</span>
        </div>
      </div>
    </footer>
  );
}
