import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AnnouncementBar, SiteFooter, SiteHeader } from "@/components/site-chrome";
import { dashboardStats, getSystemState } from "@/lib/db/queries";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Mintwatch — continuous token risk, with receipts",
    template: "%s · Mintwatch",
  },
  description:
    "An evidence-grounded risk watchdog for Solana tokens. Watches mint authority rotations, holder spikes and liquidity drains, verifies every claim, then prepares the exit.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  openGraph: {
    title: "Mintwatch — continuous token risk",
    description: "Watches your Solana tokens. Catches authority rotations and liquidity drains. Cites every claim.",
    type: "website",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const stats = await dashboardStats();
  const heartbeat = await getSystemState<{ at: number }>("worker:heartbeat");
  const workerAlive = Boolean(heartbeat && Date.now() - heartbeat.at < 3 * 60_000);

  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-paper">
        <AnnouncementBar />
        <SiteHeader workerAlive={workerAlive} openIncidents={stats.openIncidents} />
        <main className="min-h-[60vh]">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
