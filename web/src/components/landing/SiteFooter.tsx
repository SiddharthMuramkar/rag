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
      <div className="rex-pane px-[var(--pane-inset)] py-10 lg:py-9">
        <div className="mx-auto w-full max-w-[1240px]">
          <h2 className="sr-only">Site navigation</h2>

          <div className="grid grid-cols-1 gap-8 min-[1101px]:grid-cols-12">
            {/* Brand Column */}
            <div className="flex flex-col gap-4 min-[1101px]:col-span-5">
              <Link
                href="/"
                aria-label={BRAND.homeLabel}
                className="relative inline-flex min-h-[28px] max-[899px]:min-h-11 w-fit items-center rounded-full after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0"
              >
                <DiversifiedLogo compact />
              </Link>
              <p className="max-w-[340px] text-[13.5px] leading-[1.6] text-[var(--muted)]">
                Seven step-by-step interactive finance courses built on Prof. Aswath
                Damodaran&apos;s public finance curriculum — designed for real understanding, not
                stock tips.
              </p>
            </div>

            {/* 3 Clean Navigation Columns */}
            <nav
              aria-label="Footer"
              className="grid grid-cols-2 gap-x-8 gap-y-6 min-[641px]:grid-cols-3 min-[1101px]:col-span-7"
            >
              <div>
                <h3 className="text-[13.5px] font-semibold text-[var(--ink)]">Foundations</h3>
                <ul className="mt-2 space-y-0 text-[13.5px] text-[var(--muted)]">
                  {foundationCourses.map((course) => (
                    <li key={course.slug} className="min-[900px]:py-1">
                      <Link
                        href={courseJourneyHref(course.slug)}
                        data-course-content=""
                        className="transition-colors hover:text-[var(--ink)] max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:items-center min-[900px]:inline"
                      >
                        {course.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-[13.5px] font-semibold text-[var(--ink)]">
                  Business &amp; Value
                </h3>
                <ul className="mt-2 space-y-0 text-[13.5px] text-[var(--muted)]">
                  {businessCourses.map((course) => (
                    <li key={course.slug} className="min-[900px]:py-1">
                      <Link
                        href={courseJourneyHref(course.slug)}
                        data-course-content=""
                        className="transition-colors hover:text-[var(--ink)] max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:items-center min-[900px]:inline"
                      >
                        {course.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-[13.5px] font-semibold text-[var(--ink)]">Explore</h3>
                <ul className="mt-2 space-y-0 text-[13.5px] text-[var(--muted)]">
                  <li className="min-[900px]:py-1">
                    <Link
                      href={CURRICULUM_HREF}
                      className="transition-colors hover:text-[var(--ink)] max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:items-center min-[900px]:inline"
                    >
                      Full Curriculum
                    </Link>
                  </li>
                  <li className="min-[900px]:py-1">
                    <Link
                      href={HOW_IT_WORKS_HREF}
                      className="transition-colors hover:text-[var(--ink)] max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:items-center min-[900px]:inline"
                    >
                      How It Works
                    </Link>
                  </li>
                  <li className="min-[900px]:py-1">
                    <Link
                      href={BETA_VALUATOR_HREF}
                      className="transition-colors hover:text-[var(--ink)] max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:items-center min-[900px]:inline"
                    >
                      Valuation Workbench
                    </Link>
                  </li>
                  <li className="min-[900px]:py-1">
                    <Link
                      href={JOURNEY_HREF}
                      className="transition-colors hover:text-[var(--ink)] max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:items-center min-[900px]:inline"
                    >
                      All Lessons
                    </Link>
                  </li>
                </ul>
              </div>
            </nav>
          </div>

          {/* Bottom Hairline Disclaimer & Legal Bar */}
          <div className="mt-8 flex flex-col gap-3 border-t border-[var(--rule)] pt-5 text-[12.5px] text-[var(--muted)]">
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
                    className="transition-colors hover:text-[var(--ink)] max-[899px]:relative max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:min-w-11 max-[899px]:items-center max-[899px]:justify-center min-[900px]:relative min-[900px]:inline-flex min-[900px]:items-center min-[900px]:after:content-[''] min-[900px]:after:absolute min-[900px]:after:-inset-y-3.5 min-[900px]:after:-inset-x-1.5"
                  >
                    {FOOTER.privacy}
                  </Link>
                  <Link
                    href="/terms"
                    className="transition-colors hover:text-[var(--ink)] max-[899px]:relative max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:min-w-11 max-[899px]:items-center max-[899px]:justify-center min-[900px]:relative min-[900px]:inline-flex min-[900px]:items-center min-[900px]:after:content-[''] min-[900px]:after:absolute min-[900px]:after:-inset-y-3.5 min-[900px]:after:-inset-x-1.5"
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
