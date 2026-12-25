import type { Metadata } from "next";
import { swissButtonClass } from "@/components/brand/Logo";
import { SiteFooterWhenShown, SiteHeaderWhenShown } from "@/components/landing/WhenShown";
import { LOST } from "@/copy/lost";
import { BRAND } from "@/copy/strings";
import { CURRICULUM_HREF, JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";

export const metadata: Metadata = {
  title: `${LOST.missingTitle} · ${BRAND.name}`,
  description: LOST.missingText,
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeaderWhenShown />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <div className="rex-pane-stack">
          <section className="rex-pane px-[var(--pane-inset)] py-14 sm:py-20">
            <div className="mx-auto w-full max-w-[640px]">
              <p className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
                404 · Page Not Found
              </p>
              <h1 className="mt-3 font-display text-[clamp(28px,4vw,42px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                {LOST.missingTitle}
              </h1>
              <p className="mt-3.5 text-[15px] leading-[1.65] text-[var(--ink-2)]">
                {LOST.missingText}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a href={JOURNEY_HREF} className={swissButtonClass("primary-lg")}>
                  {LOST.lessons}
                </a>
                <a href={CURRICULUM_HREF} className={swissButtonClass("quiet-lg")}>
                  Explore Curriculum
                </a>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- next/link here would go with every route */}
                <a
                  href="/"
                  className="inline-flex min-h-[44px] items-center px-3 text-[14px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                >
                  Back to Home
                </a>
              </div>
            </div>
          </section>
        </div>
      </main>

      <SiteFooterWhenShown />
    </div>
  );
}
