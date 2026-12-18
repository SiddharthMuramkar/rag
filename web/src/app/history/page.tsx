import type { Metadata } from "next";
import { AppHeader } from "@/components/chrome/AppHeader";
import { HISTORY_COPY } from "@/copy/progress";
import { HistoryView } from "./HistoryView";

export const metadata: Metadata = {
  title: `${HISTORY_COPY.title} · Diversified`,
  robots: { index: false, follow: false },
};

export default function HistoryPage() {
  return (
    <div className="min-h-dvh bg-[var(--pane)] text-[var(--ink)]">
      <AppHeader variant="app" />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[880px] px-4 pb-24 pt-8 outline-none sm:px-6 sm:pt-12"
      >
        <h1 className="font-display text-[34px] font-semibold tracking-tight text-[var(--ink)]">
          {HISTORY_COPY.title}
        </h1>
        <HistoryView />
      </main>
    </div>
  );
}
