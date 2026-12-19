import type { Metadata } from "next";
import Link from "next/link";
import { swissButtonClass } from "@/components/brand/BrandMark";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { BRAND } from "@/copy/strings";
import { CURRICULUM_HREF, JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";

export const metadata: Metadata = {
  title: `Page Not Found — ${BRAND.name}`,
  description: "The requested page could not be found on Diversified.",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <div className="rex-pane-stack">
          <section className="rex-pane px-[var(--pane-inset)] py-14 sm:py-20">
            <div className="mx-auto w-full max-w-[640px]">
              <p className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
                404 · Page Not Found
              </p>
              <h1 className="mt-3 font-display text-[clamp(28px,4vw,42px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                We couldn&apos;t find that page.
              </h1>
              <p className="mt-3.5 text-[15px] leading-[1.65] text-[var(--ink-2)]">
                The link may have moved or the address might be misspelled. Head back to the
                curriculum or pick up where you left off in your lessons.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link href={JOURNEY_HREF} className={swissButtonClass("primary-lg")}>
                  Go to Lessons
                </Link>
                <Link href={CURRICULUM_HREF} className={swissButtonClass("quiet-lg")}>
                  Explore Curriculum
                </Link>
                <Link
                  href="/"
                  className="inline-flex min-h-[40px] items-center px-3 text-[14px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                >
                  Back to Home
                </Link>
              </div>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
