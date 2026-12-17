import type { Metadata } from "next";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { HistoryView } from "./HistoryView";

export const metadata: Metadata = { title: "History · Diversified" };

export default function HistoryPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[960px] px-4 pb-16 pt-10 outline-none sm:px-6 sm:pt-14">
        <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] font-semibold tracking-[-0.038em]">
          History
        </h1>
        <HistoryView />
      </main>
    </div>
  );
}
