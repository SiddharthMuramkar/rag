import Link from "next/link";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { FooterSignInLink } from "@/components/landing/FooterSignInLink";
import { ATTRIBUTION, DISCLAIMER, FOOTER } from "@/copy/glass/landing";
import { BRAND } from "@/copy/glass/strings";
import {
  BETA_VALUATOR_HREF,
  COURSE_CATALOG,
  COURSE_STATS,
  courseJourneyHref,
  CURRICULUM_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
} from "@/lib/curriculum/courseCatalog";

export function SiteFooter() {
  const foundationCourses = COURSE_CATALOG.slice(0, 3);
  const businessCourses = COURSE_CATALOG.slice(3);

  return (
    <footer className="px-[var(--pane-gap)] pb-6 pt-0">
      <div className="rex-pane px-[var(--pane-inset)] py-12 lg:py-14">
        <div className="mx-auto w-full max-w-[1240px]">
          <h2 className="sr-only">Site navigation</h2>

          <div className="grid grid-cols-1 gap-10 min-[1101px]:grid-cols-12">
            {/* Brand Column */}
            <div className="flex flex-col gap-4 min-[1101px]:col-span-5">
              <Link
                href="/"
                aria-label={BRAND.homeLabel}
                className="relative inline-flex min-h-[28px] max-[899px]:min-h-11 w-fit items-center rounded-full after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0"
              >
                <DiversifiedLogo compact />
              </Link>
              <p className="max-w-[340px] text-[14.5px] leading-[1.6] text-[var(--muted)]">
                Seven step-by-step interactive finance courses built on Prof. Aswath
                Damodaran&apos;s public finance curriculum — designed for real understanding, not
                stock tips.
              </p>
            </div>

            {/* 3 Clean Navigation Columns */}
            <nav
              aria-label="Footer"
              className="grid grid-cols-2 gap-8 min-[641px]:grid-cols-3 min-[1101px]:col-span-7"
            >
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Foundations</h3>
                <ul className="mt-2.5 space-y-0 text-[14px] text-[var(--muted)]">
                  {foundationCourses.map((course) => (
                    <li key={course.slug}>
                      <Link
                        href={courseJourneyHref(course.slug)}
                        data-course-content=""
                        className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--ink)]"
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
                <ul className="mt-2.5 space-y-0 text-[14px] text-[var(--muted)]">
                  {businessCourses.map((course) => (
                    <li key={course.slug}>
                      <Link
                        href={courseJourneyHref(course.slug)}
                        data-course-content=""
                        className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--ink)]"
                      >
                        {course.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Explore</h3>
                <ul className="mt-2.5 space-y-0 text-[14px] text-[var(--muted)]">
                  <li>
                    <Link
                      href={CURRICULUM_HREF}
                      className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--ink)]"
                    >
                      Full Curriculum
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={HOW_IT_WORKS_HREF}
                      className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--ink)]"
                    >
                      How It Works
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={BETA_VALUATOR_HREF}
                      className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--ink)]"
                    >
                      Valuation Workbench
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={JOURNEY_HREF}
                      className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--ink)]"
                    >
                      All Lessons
                    </Link>
                  </li>
                </ul>
              </div>
            </nav>
          </div>

          {/* Bottom Hairline Disclaimer & Legal Bar */}
          <div className="mt-12 flex flex-col gap-3 border-t border-[var(--rule)] pt-5 text-[12.5px] text-[var(--muted)]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p>
                {BRAND.name} · {DISCLAIMER}
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <span className="font-mono text-[12px] tabular-nums">
                  {COURSE_STATS.courses} Courses · {COURSE_STATS.lessons} Lessons ·{" "}
                  {COURSE_STATS.tests} Tests
                </span>
                <nav aria-label="Account and legal" className="flex items-center gap-x-4">
                  <FooterSignInLink />
                  <Link
                    href="/privacy"
                    className="relative inline-flex min-h-[26px] max-[899px]:min-h-11 items-center transition-colors hover:text-[var(--ink)] after:content-[''] after:absolute after:-inset-y-2.5 after:-inset-x-1.5"
                  >
                    {FOOTER.privacy}
                  </Link>
                  <Link
                    href="/terms"
                    className="relative inline-flex min-h-[26px] max-[899px]:min-h-11 max-[899px]:min-w-11 max-[899px]:justify-center items-center transition-colors hover:text-[var(--ink)] after:content-[''] after:absolute after:-inset-y-2.5 after:-inset-x-1.5"
                  >
                    {FOOTER.terms}
                  </Link>
                </nav>
              </div>
            </div>
            <p className="text-[12px] leading-[1.5] text-[var(--muted)]">{ATTRIBUTION}</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
