import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { PRIVACY } from "@/copy/landing";
import { BRAND } from "@/copy/strings";

const PAGE_TITLE = `${PRIVACY.title} — ${BRAND.name}`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PRIVACY.metaDescription,
  alternates: { canonical: "/privacy" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    url: "/privacy",
    siteName: BRAND.name,
    title: PAGE_TITLE,
    description: PRIVACY.metaDescription,
  },
  twitter: {
    card: "summary",
    title: PAGE_TITLE,
    description: PRIVACY.metaDescription,
  },
};

export default function PrivacyPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <div className="rex-pane-stack">
          <section className="rex-pane px-[var(--pane-inset)] py-10 sm:py-14">
            <div className="mx-auto w-full max-w-[740px]">
              <nav
                aria-label="Breadcrumb"
                className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]"
              >
                <Link href="/" className="transition-colors hover:text-[var(--ink)]">
                  Home
                </Link>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
                <span className="font-medium text-[var(--ink)]">Privacy</span>
              </nav>

              <h1 className="mt-5 font-display text-[clamp(28px,4vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                {PRIVACY.title}
              </h1>
              <p className="mt-3 text-[15px] leading-[1.6] text-[var(--ink-2)]">
                {PRIVACY.metaDescription}
              </p>
              <p className="mt-2 font-mono text-[12px] text-[var(--muted)]">
                Last updated December 2026
              </p>

              <div className="mt-8 space-y-6 border-t border-[var(--rule)] pt-7">
                {PRIVACY.sections.map((section) => (
                  <section key={section.title}>
                    <h2 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      {section.title}
                    </h2>
                    <p className="mt-2 text-[14.5px] leading-[1.65] text-[var(--ink-2)]">
                      {section.body}
                    </p>
                  </section>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
