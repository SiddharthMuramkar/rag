// The seven courses and all their lessons, for the pages that list them. The list comes from the curriculum itself
// (scripts/generate_ts_types.py). It is long, so a page that only needs a link takes it from lib/links.ts instead.

import { COURSE_OUTLINE, COURSE_TOTALS, type CourseOutlineLesson } from "@/generated/courseOutline";

export interface CourseCatalogEntry {
  trackId: string;
  /** Its name in an address: /learn?course=valuation. */
  slug: string;
  title: string;
  shortTitle: string;
  lessons: readonly CourseOutlineLesson[];
  lessonCount: number;
}

/** What to call a course in an address, and where its full title is too long. */
const NAMES: Readonly<Record<string, readonly [slug: string, shortTitle?: string]>> = {
  "track.1_accounting": ["accounting"],
  "track.2_statistics": ["statistics"],
  "track.3_foundations": ["foundations-of-finance", "Foundations"],
  "track.4_corporate_finance": ["corporate-finance"],
  "track.5_valuation": ["valuation"],
  "track.6_investment_philosophies": ["investment-philosophies"],
  "track.7_corporate_life_cycle": ["corporate-life-cycle", "Life Cycle"],
};

export const COURSE_CATALOG: readonly CourseCatalogEntry[] = COURSE_OUTLINE.map(({ id, title, lessons, lessonCount }) => {
  const [slug, shortTitle = title] = NAMES[id];
  return { trackId: id, slug, title, shortTitle, lessons, lessonCount };
});

/** Every lesson ends with a test. */
export const COURSE_STATS = { courses: COURSE_TOTALS.tracks, lessons: COURSE_TOTALS.lessons, tests: COURSE_TOTALS.lessons } as const;

export function courseBySlug(slug: string): CourseCatalogEntry | undefined {
  const wanted = slug.trim().toLowerCase();
  return COURSE_CATALOG.find((c) => c.slug === wanted);
}
