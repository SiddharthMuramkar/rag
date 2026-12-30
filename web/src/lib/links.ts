// The address of every page, and the title a link to a lesson shows. Nothing here knows which lessons there are, so
// a page can link to another without carrying the whole course list, and the short test can use it too.

export type NotebookTabId = "widgets" | "formulas" | "review";

export const LESSONS_HREF = "/learn";
export const CURRICULUM_HREF = "/curriculum";
export const NOTEBOOK_HREF = "/notebook";
export const NOTEBOOK_REVIEW_HREF = "/notebook?tab=review";
export const NOTEBOOK_DONE_HREF = "/notebook?tab=review&section=done";
export const HISTORY_HREF = "/history";
export const VALUE_HREF = "/value";
export const WORKBOOK_HREF = "/value/full";

export function notebookHref(options?: {
  tab?: NotebookTabId;
  open?: string;
  section?: "done";
}): string {
  const params = new URLSearchParams();
  if (options?.tab && options.tab !== "widgets") {
    params.set("tab", options.tab);
  }
  if (options?.open) {
    params.set("open", options.open);
  }
  if (options?.section) {
    params.set("section", options.section);
  }
  const query = params.toString();
  return query ? `${NOTEBOOK_HREF}?${query}` : NOTEBOOK_HREF;
}

export const lessonSlug = (sessionId: string): string => sessionId.replace(/^session\./, "");
export const lessonHref = (sessionId: string): string => `/learn/${encodeURIComponent(sessionId)}`;
/** The exact step that teaches something. The lesson page reads `step` from the address. */
export const stepHref = (sessionId: string, step: number): string => `${lessonHref(sessionId)}?step=${step}`;
export const testHref = (assessmentId: string): string => `/test/${encodeURIComponent(assessmentId)}`;
/** Where to choose a company for a practice, or the page about one of them. */
export const practiceHref = (labId: string, company?: string): string => `/learn/lab/${encodeURIComponent(labId)}${company ? `/${company}` : ""}`;
/** Signs in once, then goes on to where they were heading. Anyone already signed in skips the first part. */
export const signInHref = (then: string): string => `/login?returnTo=${encodeURIComponent(then)}`;

export const FIRST_LESSON_ID = "session.1_00_preview";
export const FIRST_LESSON_HREF = lessonHref(FIRST_LESSON_ID);
/** The way in for a visitor. */
export const START_HREF = signInHref(FIRST_LESSON_HREF);

/** A lesson's title without the lecture's own numbering ("2A.", "Preview:"). */
export const plainTitle = (title: string): string => title.replace(/^(?:\d+[A-Z]?\.|Preview:|Intro:|Overview:)\s*/, "");
