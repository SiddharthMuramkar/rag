import Link from "next/link";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";

export function SiteFooter() {
  const totalCourses = COURSE_MODULES.length;
  const totalUnits = getTotalUnitCount();
  const widgetCount = WIDGET_NAMES.length;

  return (
    <footer className="px-[var(--pane-gap)] pb-6 pt-0">
      <div className="rex-pane px-[var(--pane-inset)] py-12 lg:py-14">
        <div className="mx-auto w-full max-w-[1240px]">
          <h2 className="sr-only">Site navigation</h2>

          {/* Upper 12-Col Editorial Grid */}
          <div className="grid grid-cols-1 gap-10 min-[1101px]:grid-cols-12">
            {/* Brand Column */}
            <div className="flex flex-col gap-5 min-[1101px]:col-span-4">
              <DiversifiedLogo orientation="vertical" compact />
              <p className="max-w-[320px] text-[14px] leading-[1.55] text-[var(--muted)]">
                A patient, sequential {totalCourses}-class interactive finance course grounded in
                Professor Aswath Damodaran&apos;s public course archive — built for real intuition,
                not stock tips.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--ink-2)]">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--positive)]"
                    aria-hidden="true"
                  />
                  <span>
                    {totalCourses} Classes · {totalUnits} Lessons
                  </span>
                </span>
                <span className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--ink-2)]">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#b080f6]"
                    aria-hidden="true"
                  />
                  <span>{widgetCount} Live A2UI Widgets</span>
                </span>
                <span className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--ink-2)]">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#8ab0ff]"
                    aria-hidden="true"
                  />
                  <span>WorkOS + Postgres Sync</span>
                </span>
              </div>
            </div>

            {/* 4 Structured Link Columns */}
            <nav
              aria-label="Footer"
              className="grid grid-cols-2 gap-8 min-[641px]:grid-cols-4 min-[1101px]:col-span-8"
            >
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Foundations</h3>
                <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                  <li>
                    <Link
                      href="/learn/accounting"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Accounting
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/statistics"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Statistics
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/foundations-of-finance"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Foundations of Finance
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Corporate Finance</h3>
                <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                  <li>
                    <Link
                      href="/learn/corporate-finance"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Corporate Finance
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/corporate-finance?lesson=cf-04-cost-of-debt-and-wacc"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Cost of Capital &amp; WACC
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/corporate-finance?lesson=cf-05-investment-returns-npv-irr"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      NPV &amp; IRR
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/corporate-finance?lesson=cf-08-dividend-policy-returning-cash"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Dividend Policy
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                  Valuation &amp; Investing
                </h3>
                <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                  <li>
                    <Link
                      href="/learn/valuation"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Valuation
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/investment-philosophies"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Investment Philosophies
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/corporate-life-cycle"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      The Corporate Life Cycle
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/valuation?lesson=val-08-real-options-synergy-acquisitions"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      Real Options &amp; Acquisitions
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Platform</h3>
                <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                  <li>
                    <Link href="/curriculum" className="transition-colors hover:text-[var(--ink)]">
                      Curriculum
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/how-it-works"
                      className="transition-colors hover:text-[var(--ink)]"
                    >
                      How it works
                    </Link>
                  </li>
                  <li>
                    <Link href="/widgets" className="transition-colors hover:text-[var(--ink)]">
                      {widgetCount} Live Widgets
                    </Link>
                  </li>
                  <li>
                    <Link href="/learn" className="transition-colors hover:text-[var(--ink)]">
                      Open Lesson Studio
                    </Link>
                  </li>
                </ul>
              </div>
            </nav>
          </div>

          {/* Bottom Single-Row JetBrains Mono Hairline Bar */}
          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-5 font-mono text-[12px] text-[var(--muted)]">
            <p>Diversified · Educational Finance Course (Not Investment Advice)</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span className="tabular-nums">
                {totalCourses} Classes · {totalUnits} Lessons · {widgetCount} Widgets
              </span>
              <span className="text-[var(--ink-2)]">diversified.study</span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
