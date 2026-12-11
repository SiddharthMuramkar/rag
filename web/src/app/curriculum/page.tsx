import type { Metadata } from "next";
import { CurriculumExplorer } from "@/components/landing/CurriculumExplorer";
import { PageHeroBand, type PageHeroStat } from "@/components/landing/PageHeroBand";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";

export const metadata: Metadata = {
  title: "Curriculum — 7 Interactive Finance Courses · Diversified",
  description:
    "Explore all 7 sequential finance courses and 45 guided lessons built on Prof. Aswath Damodaran's NYU Stern curriculum — from reading financial statements to valuing a business.",
};

function computeTotalHours(): number {
  return COURSE_MODULES.reduce((sum, course) => {
    const match = course.estimatedHours.match(/\d+(?:\.\d+)?/);
    return sum + (match ? Number(match[0]) : 0);
  }, 0);
}

export default function CurriculumPage() {
  const totalCourses = COURSE_MODULES.length;
  const totalLessons = getTotalUnitCount();
  const totalHours = computeTotalHours();

  const stats: readonly PageHeroStat[] = [
    {
      label: "Courses",
      value: String(totalCourses),
      detail: "From Accounting to Business Life Cycles",
    },
    {
      label: "Lessons",
      value: String(totalLessons),
      detail: "Bite-sized ~25-minute guided lessons",
    },
    {
      label: "Total Time",
      value: `~${totalHours} hrs`,
      detail: "Self-paced, saved across devices",
    },
    {
      label: "Prerequisites",
      value: "None",
      detail: "Built for beginners — or jump ahead anytime",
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
            title="Seven courses, in order."
            titleAccent="From reading a balance sheet to valuing a business."
            lead="Preview every course, lesson, and hands-on topic before you begin. Start at Course 1 with zero finance background, or unlock all lessons anytime if you already know the basics."
            stats={stats}
            primaryAction={{
              label: "Start Course 1: Accounting",
              href: "/learn/accounting",
              showBars: true,
            }}
            secondaryAction={{
              label: "How It Works",
              href: "/how-it-works",
            }}
          />

          <CurriculumExplorer />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
