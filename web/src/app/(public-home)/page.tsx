import type { Metadata } from "next";
import { AppHeader } from "@/components/chrome/AppHeader";
import { LandingPage } from "@/components/landing/LandingPage";
import { CLASS_BLURBS, SITE_DESCRIPTION } from "@/copy/landing";
import { BRAND } from "@/copy/strings";
import { COURSE_OUTLINE, COURSE_TOTALS } from "@/generated/courseOutline";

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
  description: `${SITE_DESCRIPTION} ${COURSE_TOTALS.tracks} classes, ${COURSE_TOTALS.lessons} lessons, and ${COURSE_TOTALS.tests} short tests.`,
  url: `${SITE_URL}/`,
  inLanguage: "en",
  educationalLevel: "Beginner",
  about: "Finance",
  provider: {
    "@type": "Organization",
    name: BRAND.name,
    url: `${SITE_URL}/`,
  },
  syllabusSections: COURSE_OUTLINE.map((track, index) => ({
    "@type": "Syllabus",
    name: track.title,
    description: CLASS_BLURBS[track.id] ?? track.title,
    url: `${SITE_URL}/lessons#class-${index + 1}`,
  })),
};

const COURSE_JSON_LD_TEXT = JSON.stringify(COURSE_JSON_LD).replace(/</g, "\\u003c");

/** Public editorial storefront for Diversified (accessible both signed-out and signed-in). */
export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: COURSE_JSON_LD_TEXT }}
      />
      <AppHeader variant="public" active="home" />
      <LandingPage />
    </div>
  );
}
