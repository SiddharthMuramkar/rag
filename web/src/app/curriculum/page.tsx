import type { Metadata } from "next";
import { CurriculumExplorer } from "@/components/landing/CurriculumExplorer";
import { PageHeroBand, type PageHeroStat } from "@/components/landing/PageHeroBand";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";

export const metadata: Metadata = {
  title: "Curriculum — 7-Class Finance Syllabus · Diversified",
  description:
    "Explore Diversified's 7 sequential Damodaran finance classes, 45 guided lessons, 169 interactive concept steps, and 45 graded Mastery Tests — from Accounting (ACC-101) to The Corporate Life Cycle (CLC-501).",
};

function computeTotalHours(): number {
  return COURSE_MODULES.reduce((sum, course) => {
    const match = course.estimatedHours.match(/\d+(?:\.\d+)?/);
    return sum + (match ? Number(match[0]) : 0);
  }, 0);
}

function computeTotalSteps(): number {
  return COURSE_MODULES.reduce(
    (sum, course) =>
      sum + course.units.reduce((unitSum, unit) => unitSum + unit.steps.length, 0),
    0,
  );
}

export default function CurriculumPage() {
  const totalCourses = COURSE_MODULES.length;
  const totalLessons = getTotalUnitCount();
  const totalSteps = computeTotalSteps();
  const totalHours = computeTotalHours();
  const widgetCount = WIDGET_NAMES.length;

  const firstCourse = COURSE_MODULES[0];
  const lastCourse = COURSE_MODULES[COURSE_MODULES.length - 1];

  const stats: readonly PageHeroStat[] = [
    {
      label: "Classes",
      value: String(totalCourses),
      detail: `${firstCourse.code} to ${lastCourse.code} · ~${totalHours} hrs`,
    },
    {
      label: "Lessons",
      value: String(totalLessons),
      detail: "3 tracks · sequential by default",
    },
    {
      label: "Concept Steps",
      value: String(totalSteps),
      detail: `Paired with ${widgetCount} live A2UI widgets`,
    },
    {
      label: "Mastery Tests",
      value: String(totalLessons),
      detail: ">= 75% unlocks next · step remediation",
    },
  ];

  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          <PageHeroBand
            crumb="Curriculum"
            eyebrow="One Guided Path · Zero Prerequisites"
            metaBadge="Damodaran Unified Archive"
            title="Seven classes, in order."
            titleAccent="From Balance Sheets to Real Options."
            lead="Inspect every class, lesson, concept step, and interactive A2UI widget before you enter the Studio. Start at Accounting (ACC-101) with zero prerequisites, or toggle Unlock All inside /learn to jump straight to Valuation or The Corporate Life Cycle."
            stats={stats}
            primaryAction={{
              label: "Start Course 1: Accounting",
              href: "/learn/accounting",
              showBars: true,
            }}
            secondaryAction={{
              label: `Explore ${widgetCount} live widgets`,
              href: "/widgets",
            }}
          />

          <CurriculumExplorer />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
