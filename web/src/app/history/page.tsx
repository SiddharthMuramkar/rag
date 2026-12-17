import type { Metadata } from "next";
import Link from "next/link";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { HistoryView } from "./HistoryView";

export const metadata: Metadata = { title: "History · Diversified" };

export default function HistoryPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar h-14">
        <div className="mx-auto flex h-full max-w-[960px] items-center justify-between gap-4 px-5">
          <Link href="/" aria-label="Diversified home">
            <DiversifiedLogo compact />
          </Link>
          <AuthNavControl variant="header" returnTo="/history" />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[960px] px-5 py-10 outline-none">
        <h1 className="font-display text-4xl font-semibold tracking-tight">History</h1>
        <HistoryView />
      </main>
    </div>
  );
}
