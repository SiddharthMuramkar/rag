import type { Metadata } from "next";
import { CourseCatalog } from "@/components/catalog/CourseCatalog";
import { AppHeader } from "@/components/chrome/AppHeader";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { BRAND } from "@/copy/strings";
import { COURSE_TOTALS } from "@/generated/courseOutline";

const PAGE_TITLE = `All ${COURSE_TOTALS.lessons} Lessons — Diversified`;
const PAGE_DESCRIPTION = `Browse all ${COURSE_TOTALS.tracks} classes, ${COURSE_TOTALS.lessons} plain-English finance lessons, and ${COURSE_TOTALS.tests} short end-of-lesson tests in order — from reading financial statements to valuing a real company.`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/lessons" },
  openGraph: {
    siteName: BRAND.name,
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: "/lessons",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

export default function PublicLessonsPage() {
  return (
    <div
      className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]"
      data-public-surface=""
    >
      <AppHeader variant="public" active="lessons" />
      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <CourseCatalog />
      </main>
      <SiteFooter />
    </div>
  );
}
