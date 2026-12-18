import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { SITE_DESCRIPTION } from "@/copy/landing";
import { BRAND } from "@/copy/strings";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";

const SITE_URL = "https://shipped-it.dev";
const PAGE_TITLE = `${BRAND.name} — Learn Finance, Step by Step`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    url: "/",
    siteName: BRAND.name,
    title: PAGE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

const COURSE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Course",
  name: BRAND.name,
  description: SITE_DESCRIPTION,
  url: `${SITE_URL}/`,
  inLanguage: "en",
  educationalLevel: "Beginner",
  about: "Finance",
  provider: {
    "@type": "Organization",
    name: BRAND.name,
    url: `${SITE_URL}/`,
  },
  hasCourseInstance: {
    "@type": "CourseInstance",
    courseMode: "online",
    courseWorkload: `${COURSE_STATS.courses} courses, ${COURSE_STATS.lessons} lessons, ${COURSE_STATS.tests} short tests`,
  },
  syllabusSections: COURSE_CATALOG.map((course) => ({
    "@type": "Syllabus",
    name: course.title,
    description: course.tagline,
    url: `${SITE_URL}/curriculum#${course.slug}`,
  })),
};

const COURSE_JSON_LD_TEXT = JSON.stringify(COURSE_JSON_LD).replace(/</g, "\\u003c");

/** Public editorial storefront for Diversified (accessible both signed-out and signed-in). */
export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: COURSE_JSON_LD_TEXT }}
      />
      <LandingPage />
    </>
  );
}
