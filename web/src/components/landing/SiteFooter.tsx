import Link from "next/link";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";

export function SiteFooter() {
  const totalCourses = COURSE_MODULES.length;
  const totalLessons = getTotalUnitCount();
  const foundationCourses = COURSE_MODULES.slice(0, 3);
  const businessCourses = COURSE_MODULES.slice(3);

  return (
    <footer className="pl-[max(var(--pane-gap),var(--safe-left))] pr-[max(var(--pane-gap),var(--safe-right))] pb-[calc(1.5rem+var(--safe-bottom))] pt-0">
      <div className="rex-pane px-[var(--pane-inset)] py-12 lg:py-14">
        <div className="mx-auto w-full max-w-[1240px]">
          <h2 className="sr-only">Site navigation</h2>

          <div className="grid grid-cols-1 gap-10 min-[1101px]:grid-cols-12">
            {/* Brand Column */}
            <div className="flex flex-col gap-4 min-[1101px]:col-span-5">
              <Link
                href="/"
                aria-label="Diversified home"
                className="inline-flex min-h-[44px] w-fit items-center rounded-full sm:min-h-0"
              >
                <DiversifiedLogo compact />
              </Link>
              <p className="max-w-[340px] text-[14.5px] leading-[1.6] text-[var(--muted)]">
                Seven step-by-step interactive finance courses built on Prof. Aswath
                Damodaran&apos;s NYU Stern curriculum — designed for real understanding, not stock
                tips.
              </p>
            </div>

            {/* 3 Balanced Navigation Columns */}
            <nav
              aria-label="Footer"
              className="grid grid-cols-2 gap-x-6 gap-y-8 min-[641px]:grid-cols-3 min-[641px]:gap-8 min-[1101px]:col-span-7"
            >
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Foundations</h3>
                <ul className="mt-3 space-y-0.5 text-[14px] text-[var(--muted)] min-[641px]:mt-4 min-[641px]:space-y-3">
                  {foundationCourses.map((course) => (
                    <li key={course.slug}>
                      <Link
                        href={`/learn/${course.slug}`}
                        className="inline-flex min-h-[44px] items-center py-1.5 transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] min-[641px]:min-h-0 min-[641px]:py-0"
                      >
                        {course.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                  Business &amp; Value
                </h3>
                <ul className="mt-3 space-y-0.5 text-[14px] text-[var(--muted)] min-[641px]:mt-4 min-[641px]:space-y-3">
                  {businessCourses.map((course) => (
                    <li key={course.slug}>
                      <Link
                        href={`/learn/${course.slug}`}
                        className="inline-flex min-h-[44px] items-center py-1.5 transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] min-[641px]:min-h-0 min-[641px]:py-0"
                      >
                        {course.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="col-span-2 border-t border-[var(--rule)] pt-6 min-[641px]:col-span-1 min-[641px]:border-t-0 min-[641px]:pt-0">
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Explore</h3>
                <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-0.5 text-[14px] text-[var(--muted)] min-[641px]:mt-4 min-[641px]:block min-[641px]:space-y-3">
                  <li>
                    <Link
                      href="/curriculum"
                      className="inline-flex min-h-[44px] items-center py-1.5 transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] min-[641px]:min-h-0 min-[641px]:py-0"
                    >
                      Curriculum
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/how-it-works"
                      className="inline-flex min-h-[44px] items-center py-1.5 transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] min-[641px]:min-h-0 min-[641px]:py-0"
                    >
                      How It Works
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn"
                      className="inline-flex min-h-[44px] items-center py-1.5 transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] min-[641px]:min-h-0 min-[641px]:py-0"
                    >
                      Start Learning
                    </Link>
                  </li>
                </ul>
              </div>
            </nav>
          </div>

          {/* Bottom Hairline Disclaimer & Legal Bar */}
          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-5 text-[12.5px] text-[var(--muted)]">
            <p>Diversified · Financial education only (not investment advice).</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="font-mono text-[12px] tabular-nums">
                {totalCourses} Courses · {totalLessons} Lessons
              </span>
              <nav aria-label="Account and legal" className="flex items-center gap-x-4">
                {/* Native anchor prevents prefetch on auth route */}
                <a
                  href="/login"
                  className="inline-flex min-h-[44px] items-center py-1.5 transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] sm:min-h-0 sm:py-0"
                >
                  Sign in
                </a>
                <Link
                  href="/privacy"
                  className="inline-flex min-h-[44px] items-center py-1.5 transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] sm:min-h-0 sm:py-0"
                >
                  Privacy
                </Link>
                <Link
                  href="/terms"
                  className="inline-flex min-h-[44px] items-center py-1.5 transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] sm:min-h-0 sm:py-0"
                >
                  Terms
                </Link>
              </nav>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
