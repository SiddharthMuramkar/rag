"use client";

import Link from "next/link";
import { DiversifiedLogo, swissButtonClass } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

const NAV_LINKS = [
  { href: "#curriculum", label: "Curriculum" },
  { href: "#how-it-works", label: "Pedagogy" },
  { href: "#widgets", label: "Widgets" },
  { href: "/learn", label: "Studio" },
] as const;

/**
 * Sticky 89px Swiss editorial header: solid --paper, no blur or shadow,
 * container-width 1px --rule hairline underneath.
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 bg-[var(--paper)]">
      <div className="swiss-wrap">
        <div className="flex min-h-[88px] flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
          <Link
            href="/"
            aria-label="Diversified home"
            className="inline-flex items-center rounded-[6px]"
          >
            <DiversifiedLogo />
          </Link>

          <nav
            aria-label="Primary"
            className="order-3 flex w-full flex-wrap items-center gap-x-6 gap-y-2 pt-1 max-[860px]:border-t max-[860px]:border-[var(--rule)] max-[860px]:pt-3 min-[861px]:order-2 min-[861px]:ml-auto min-[861px]:w-auto min-[861px]:gap-x-[34px] min-[861px]:pt-0"
          >
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-[15px] font-medium leading-[1.5] text-[var(--ink-2)] transition-colors duration-[140ms] hover:text-[var(--blue)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="order-2 flex items-center gap-2 min-[861px]:order-3 min-[861px]:ml-4">
            <Link href="/learn" className={swissButtonClass("primary-sm")}>
              Start learning
            </Link>
            <ThemeToggle />
          </div>
        </div>
        <div className="h-px w-full bg-[var(--rule)]" aria-hidden="true" />
      </div>
    </header>
  );
}
