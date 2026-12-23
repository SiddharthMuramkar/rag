import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/copy/landing";
import { BRAND } from "@/copy/strings";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { FIRST_LESSON_ID } from "@/lib/links";
import { loadLesson } from "@/lib/lessons";

const SITE_URL = "https://shipped-it.dev";

/** The lesson visitors play with. Its first idea is the hook: a business can make a profit and end up with less cash. */
const TRIED_LESSON = "1_01_financial_statements_overview";

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    url: "/",
    siteName: BRAND.name,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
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
    courseWorkload: `${COURSE_STATS.courses} courses, ${COURSE_STATS.lessons} lessons`,
  },
  syllabusSections: COURSE_CATALOG.map((course) => ({
    "@type": "Syllabus",
    name: course.title,
    description: COURSE_QUESTIONS[course.slug],
    url: `${SITE_URL}/curriculum#${course.slug}`,
  })),
};

const COURSE_JSON_LD_TEXT = JSON.stringify(COURSE_JSON_LD).replace(/</g, "\\u003c");

export default async function HomePage() {
  const [tried, first] = await Promise.all([loadLesson(TRIED_LESSON), loadLesson(FIRST_LESSON_ID)]);
  if (!tried || !first) throw new Error("The home page needs lesson 1 and the lesson visitors try. Publish them first.");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: COURSE_JSON_LD_TEXT }} />
      <LandingPage tried={tried} first={first} />
    </>
  );
}
