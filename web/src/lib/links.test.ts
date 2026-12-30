import { describe, expect, it } from "vitest";
import { COURSE_CATALOG } from "./curriculum/courseCatalog";
import {
  FIRST_LESSON_HREF,
  FIRST_LESSON_ID,
  lessonHref,
  lessonSlug,
  NOTEBOOK_DONE_HREF,
  NOTEBOOK_HREF,
  NOTEBOOK_REVIEW_HREF,
  notebookHref,
  plainTitle,
  practiceHref,
  signInHref,
  START_HREF,
  stepHref,
  testHref,
} from "./links";

describe("links", () => {
  it("lead to a lesson, a step of it, a short test and a practice", () => {
    expect(lessonHref("session.1_00_preview")).toBe("/learn/session.1_00_preview");
    expect(stepHref("session.1_00_preview", 2)).toBe("/learn/session.1_00_preview?step=2");
    expect(testHref("asmt.1_02")).toBe("/test/asmt.1_02");
    expect(practiceHref("lab.1_1")).toBe("/learn/lab/lab.1_1");
    expect(practiceHref("lab.1_1", "coca-cola")).toBe("/learn/lab/lab.1_1/coca-cola");
    expect(lessonSlug("session.1_00_preview")).toBe("1_00_preview");
  });

  it("can't be bent into another address by an odd name", () => {
    expect(lessonHref("session 1/a?b")).toBe("/learn/session%201%2Fa%3Fb");
    expect(testHref("asmt 1/2")).toBe("/test/asmt%201%2F2");
    expect(signInHref("/learn/a?step=2&x=1")).toBe("/login?returnTo=%2Flearn%2Fa%3Fstep%3D2%26x%3D1");
  });

  it("start a visitor at the first lesson of the course", () => {
    expect(FIRST_LESSON_ID).toBe(COURSE_CATALOG[0].lessons[0].id);
    expect(new URL(START_HREF, "http://x").searchParams.get("returnTo")).toBe(FIRST_LESSON_HREF);
  });

  it("builds Notebook tab, open widget, and done-section links cleanly", () => {
    expect(NOTEBOOK_HREF).toBe("/notebook");
    expect(NOTEBOOK_REVIEW_HREF).toBe("/notebook?tab=review");
    expect(NOTEBOOK_DONE_HREF).toBe("/notebook?tab=review&section=done");
    expect(notebookHref()).toBe("/notebook");
    expect(notebookHref({ tab: "widgets" })).toBe("/notebook");
    expect(notebookHref({ tab: "widgets", open: "sw.abc" })).toBe("/notebook?open=sw.abc");
    expect(notebookHref({ tab: "formulas" })).toBe("/notebook?tab=formulas");
    expect(notebookHref({ tab: "review" })).toBe("/notebook?tab=review");
    expect(notebookHref({ tab: "review", section: "done" })).toBe(
      "/notebook?tab=review&section=done",
    );
  });

  it("show a lesson's title without the lecture's own numbering", () => {
    expect(plainTitle("Preview: Why Accounting Matters in Finance")).toBe("Why Accounting Matters in Finance");
    expect(plainTitle("1. Financial Statements: An Overview")).toBe("Financial Statements: An Overview");
    expect(plainTitle("2A. Income Statements: Illustrations")).toBe("Income Statements: Illustrations");
    for (const { title } of COURSE_CATALOG.flatMap((c) => c.lessons)) expect(plainTitle(title)).toMatch(/^[^\d\s]/);
  });
});
