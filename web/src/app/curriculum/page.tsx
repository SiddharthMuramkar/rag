import type { Metadata } from "next";
import { AllLessons } from "@/components/landing/AllLessons";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { COURSES_PAGE } from "@/copy/landing";
import { BRAND } from "@/copy/strings";
import { COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { loadOutline } from "@/lib/lessons";

const PAGE_TITLE = COURSES_PAGE.metaTitle(COURSE_STATS.lessons);
const PAGE_DESCRIPTION = COURSES_PAGE.metaDescription(COURSE_STATS.lessons);

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/curriculum" },
  openGraph: {
    siteName: BRAND.name,
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: "/curriculum",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

export default async function CurriculumPage() {
  return (
    <div className="pl site">
      <SiteHeader at="courses" />
      <AllLessons outline={await loadOutline()} />
      <SiteFooter />
    </div>
  );
}
