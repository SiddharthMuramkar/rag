// The reading page behind Privacy and Terms.

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { LEGAL_UPDATED, type LegalText } from "@/copy/legal";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

export interface LegalPageProps {
  text: LegalText;
  /** Short breadcrumb label shown next to Home (defaults to text.title). */
  crumb?: string;
}

export function LegalPage({ text, crumb }: LegalPageProps) {
  const crumbLabel = crumb ?? text.title;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <div className="rex-pane-stack">
          <section className="rex-pane px-[var(--pane-inset)] py-10 sm:py-14">
            <article className="mx-auto w-full max-w-[740px]">
              <nav
                aria-label="Breadcrumb"
                className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]"
              >
                <Link
                  href="/"
                  className="relative transition-colors hover:text-[var(--ink)] after:content-[''] after:absolute after:-inset-x-3 after:-inset-y-3.5"
                >
                  Home
                </Link>
                <ChevronRight
                  className="pointer-events-none h-3.5 w-3.5 text-[var(--faint)]"
                  aria-hidden="true"
                />
                <span className="font-medium text-[var(--ink)]">{crumbLabel}</span>
              </nav>

              <h1 className="mt-5 font-display text-[clamp(28px,4vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                {text.title}
              </h1>
              <p className="mt-3 text-[15px] leading-[1.6] text-[var(--ink-2)]">
                {text.lead}
              </p>
              <p className="mt-2 font-mono text-[12px] text-[var(--muted)]">
                {LEGAL_UPDATED}
              </p>

              <div className="mt-8 space-y-6 border-t border-[var(--rule)] pt-7">
                {text.sections.map((section) => (
                  <section key={section.title}>
                    <h2 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      {section.title}
                    </h2>
                    {section.text.map((paragraph, index) => (
                      <p
                        key={paragraph}
                        className={
                          index === 0
                            ? "mt-2 text-[14.5px] leading-[1.65] text-[var(--ink-2)] [overflow-wrap:anywhere]"
                            : "mt-3 text-[14.5px] leading-[1.65] text-[var(--ink-2)] [overflow-wrap:anywhere]"
                        }
                      >
                        {paragraph}
                      </p>
                    ))}
                    {section.list ? (
                      <dl className="lg-glass-card mt-4 divide-y divide-[var(--glass-divider-color)] overflow-hidden rounded-[16px]">
                        {section.list.map(([what, where]) => (
                          <div
                            key={what}
                            className="grid grid-cols-1 gap-x-6 gap-y-1 px-4 py-3 text-[14px] leading-[1.58] sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:px-5"
                          >
                            <dt className="font-medium text-[var(--ink)] [overflow-wrap:anywhere]">
                              {what}
                            </dt>
                            <dd className="text-[var(--ink-2)] [overflow-wrap:anywhere]">
                              {where}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                    {section.after ? (
                      <p className="mt-3.5 text-[14.5px] leading-[1.65] text-[var(--ink-2)] [overflow-wrap:anywhere]">
                        {section.after}
                      </p>
                    ) : null}
                  </section>
                ))}
              </div>
            </article>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
