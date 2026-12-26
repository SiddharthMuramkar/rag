import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { SITE_DESCRIPTION } from "@/copy/glass/landing";
import { BRAND } from "@/copy/glass/strings";
import type { StepLesson } from "@/generated/lesson-steps";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { loadLesson } from "@/lib/lessons";

const SITE_URL = "https://shipped-it.dev";
const PAGE_TITLE = `${BRAND.name} — Learn Finance, Step by Step`;

/** Primary lesson visitors explore first: why a profitable clinic can end up with less cash. */
const TRIED_LESSON_ID = "session.1_01_financial_statements_overview";

/** Additional real lessons whose interactive pictures populate the hero showcase. */
const SHOWCASE_LESSON_IDS = [
  "session.3_06_time_value_of_money",
  "session.4_13_hurdle_rates_weights_and_wacc",
  "session.5_02_intrinsic_value_foundations",
] as const;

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

/** Public Liquid Glass storefront for Diversified (accessible both signed-out and signed-in). */
export default async function HomePage() {
  const [tried, ...loadedShowcase] = await Promise.all([
    loadLesson(TRIED_LESSON_ID),
    ...SHOWCASE_LESSON_IDS.map((id) => loadLesson(id)),
  ]);
  const showcaseLessons = loadedShowcase.filter(
    (lesson): lesson is StepLesson => lesson !== null,
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: COURSE_JSON_LD_TEXT }}
      />
      <LandingPage tried={tried ?? undefined} showcaseLessons={showcaseLessons} />
    </>
  );
}
