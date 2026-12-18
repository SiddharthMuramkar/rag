import type { Metadata } from "next";
import { AppHeader } from "@/components/chrome/AppHeader";
import { LessonsHome } from "@/components/lessons/LessonsHome";
import { LESSONS_PAGE } from "@/copy/lessons";

export const metadata: Metadata = {
  title: LESSONS_PAGE.metaTitle,
  description: LESSONS_PAGE.metaDescription,
  robots: { index: false, follow: false },
};

// Static shell (header + heading); the lesson list loads in the browser
// through the signed BFF, so nothing here reads cookies or request data.
export default function LessonsPage() {
  return (
    <div className="min-h-dvh bg-[var(--pane)] text-[var(--ink)]">
      <AppHeader variant="app" active="lessons" />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[880px] px-4 pb-24 pt-8 outline-none sm:px-6 sm:pt-12"
      >
        <h1 className="font-display mb-8 text-[34px] font-semibold tracking-tight text-[var(--ink)]">
          {LESSONS_PAGE.title}
        </h1>
        <LessonsHome />
      </main>
    </div>
  );
}
