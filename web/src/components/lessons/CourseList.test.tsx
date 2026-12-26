import { useState } from "react";
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { LESSON_STATUS_LABELS, TEST_LABELS } from "@/copy/glass/labels";
import { JOURNEY_COPY, LESSON_ROW, opensAfter } from "@/copy/glass/lessons";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import {
  CourseJourneyList,
  buildJourneyCourses,
  buildJourneyCoursesFromProgress,
  isCourseInProgress,
} from "@/components/studio/CourseJourneyList";
import { UnlockAllToggle } from "@/components/studio/UnlockAllToggle";
import type { CurriculumOverviewResponse } from "@/generated/api";
import { COURSE_CATALOG, COURSE_TRACK_GROUPS, testHref } from "@/lib/curriculum/courseCatalog";
import { PRACTICE_LABS, labHref } from "@/lib/curriculum/practiceLabs";
import { forgetProgress } from "@/lib/keptProgress";
import { EMPTY, storeKey } from "@/lib/lessonMemory";
import { lessonHref } from "@/lib/links";
import { LESSON_ORDER, readProgress } from "@/lib/progress";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, firstLessons, lessonAt, type Learner } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import { CourseList } from "./CourseList";
import { FindLesson, FoundLessons } from "./FindLesson";
import { LESSON_TITLES, useListInfo } from "./listInfo";
import { useProgress } from "./useProgress";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./LessonPicture", () => ({ LessonPicture: () => null }));

function CourseListHarness() {
  const [typed, setTyped] = useState("");
  const view = useProgress();
  const info = useListInfo(view);
  return (
    <main>
      <FindLesson typed={typed} onType={setTyped} />
      {typed.trim() ? <FoundLessons typed={typed} info={info} /> : <CourseList info={info} />}
      <div className="open-all">
        <UnlockAllToggle openAll={info.openAll} />
      </div>
    </main>
  );
}

const titleOf = (id: string) => LESSON_TITLES.get(id)!;
// The whole course is a lot of page for jsdom, so a busy machine gets more time, and these look only where they need to.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });
const course = (n: number) => document.querySelector<HTMLElement>(`[data-course="${COURSE_CATALOG[n].slug}"]`);
const head = (n: number) => course(n)!.querySelector<HTMLElement>("h3 > button")!;
const row = (id: string) => [...document.querySelectorAll<HTMLElement>(".row")].find((r) => r.querySelector(".row-text")?.firstChild?.textContent === titleOf(id))!;
const why = (id: string) => document.getElementById(row(id).getAttribute("aria-controls")!)!;
const box = () => screen.getByLabelText(LESSONS.find);
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });
const openAllSwitch = () => within(document.querySelector<HTMLElement>(".open-all")!).getByRole("switch", { name: LESSONS.openAll });

async function open(learner: Learner = {}) {
  const backend = fakeBackend(learner);
  const page = renderSignedIn(<CourseListHarness />);
  await waitFor(() => expect(openAllSwitch()).toBeEnabled());
  return { backend, ...page };
}

async function fetchCurriculum(learner: Learner = {}): Promise<CurriculumOverviewResponse> {
  fakeBackend(learner);
  const response = await fetch("/api/bff/api/curriculum");
  return (await response.json()) as CurriculumOverviewResponse;
}

beforeEach(() => {
  window.localStorage.clear();
  forgetProgress();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("the seven courses", () => {
  it("has every lesson, both practice labs, and the question each course answers", async () => {
    const { container } = await open({ openAll: true });
    expect(container.querySelectorAll("a.row")).toHaveLength(LESSON_ORDER.length + 2);
    expect(screen.getByText(LAB_TITLES["lab.1_1"]).closest("a")).toHaveAttribute("href", "/learn/lab/lab.1_1");
    COURSE_CATALOG.forEach((c, n) => {
      expect(course(n)).toHaveTextContent(COURSE_QUESTIONS[c.slug]);
      expect(course(n)).toHaveClass("lg-glass-card");
    });
    for (const group of COURSE_TRACK_GROUPS) {
      expect(container).toHaveTextContent(group.label);
    }
    assertNoJargon(container);
  });

  it("opens the course someone is in, folds the rest, and says how far they are in each", async () => {
    await open({ finished: [...firstLessons(14)], labsDone: ["lab.1_2"] });
    expect(COURSE_CATALOG.map((_, n) => head(n).getAttribute("aria-expanded"))).toEqual(["false", "true", "false", "false", "false", "false", "false"]);
    expect(head(0)).toHaveTextContent("All 12 done");
    expect(head(1)).toHaveTextContent("2 of 14 done");
    expect(head(4)).toHaveTextContent("25 lessons");
  });

  it("keeps a course the way someone left it", async () => {
    const { backend } = await open();
    fireEvent.click(head(0));
    fireEvent.click(head(4));
    backend.learner = { finished: firstLessons(13), labsDone: ["lab.1_2"] };
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(head(1)).toHaveTextContent("1 of 14 done"));
    expect(COURSE_CATALOG.map((_, n) => head(n).getAttribute("aria-expanded"))).toEqual(["false", "false", "false", "false", "true", "false", "false"]);
  });

  it("lets the browser's own search find a lesson in a folded course", async () => {
    await open();
    const folded = document.getElementById(head(5).getAttribute("aria-controls")!)!;
    expect(folded).toHaveAttribute("hidden", "until-found");
    act(() => void folded.dispatchEvent(new Event("beforematch")));
    expect(head(5)).toHaveAttribute("aria-expanded", "true");
  });

  it("opens the course an old link asks for", async () => {
    window.history.replaceState(null, "", "/learn?course=valuation");
    await open();
    expect(head(4)).toHaveAttribute("aria-expanded", "true");
    expect(head(0)).toHaveAttribute("aria-expanded", "false");
  });
});

describe("a lesson in the list", () => {
  it("says in words or a labelled icon whether it's done, where they are, or not open yet", async () => {
    await open({ finished: firstLessons(1), begun: { [lessonAt(1)]: 2 } });
    expect(within(row(lessonAt(0))).getByRole("img", { name: LESSONS.done })).toBeInTheDocument();
    expect(row(lessonAt(1))).toHaveTextContent(LESSONS.here);
    expect(within(row(lessonAt(2))).getByRole("img", { name: LESSONS.notOpen })).toBeInTheDocument();
  });

  it("explains what comes first when it's closed, and leads there if that one is open", async () => {
    await open({ finished: firstLessons(1) });
    expect(why(lessonAt(2))).not.toBeVisible();
    fireEvent.click(row(lessonAt(2)));
    expect(why(lessonAt(2))).toBeVisible();
    expect(why(lessonAt(2))).toHaveTextContent(LESSONS.opensAfter(titleOf(lessonAt(1))));
    expect(within(why(lessonAt(2))).getByRole("link", { name: LESSONS.goThere })).toHaveAttribute("href", lessonHref(lessonAt(1)));

    fireEvent.click(row(lessonAt(9)));
    expect(why(lessonAt(9))).toHaveTextContent(LESSONS.opensAfter(titleOf(lessonAt(8))));
    expect(within(why(lessonAt(9))).queryByRole("link")).toBeNull();
  });

  it("can open every lesson from there, and keeps someone on the row they asked from", async () => {
    const { backend } = await open();
    fireEvent.click(row(lessonAt(2)));
    fireEvent.click(within(why(lessonAt(2))).getByRole("button", { name: LESSONS.openAll }));
    await waitFor(() => expect(row(lessonAt(2)).tagName).toBe("A"));
    expect(row(lessonAt(2))).toHaveFocus();
    expect(backend.calls).toContain("PUT /api/curriculum/preferences");
    expect(openAllSwitch()).toBeChecked();
  });

  it("stays closed and says so when that couldn't be saved", async () => {
    const { backend } = await open();
    backend.state = "down";
    fireEvent.click(row(lessonAt(2)));
    fireEvent.click(within(why(lessonAt(2))).getByRole("button", { name: LESSONS.openAll }));
    expect(await within(why(lessonAt(2))).findByRole("alert")).toBeInTheDocument();
    expect(row(lessonAt(2)).tagName).toBe("BUTTON");
    expect(openAllSwitch()).not.toBeChecked();
  });
});

describe("the switch that opens every lesson", () => {
  it("turns on and off, and the list follows", async () => {
    const { backend } = await open();
    fireEvent.click(openAllSwitch());
    await waitFor(() => expect(row(lessonAt(100)).tagName).toBe("A"));
    expect(screen.getByText(LESSONS.openAllOn)).toBeInTheDocument();
    fireEvent.click(openAllSwitch());
    await waitFor(() => expect(row(lessonAt(100)).tagName).toBe("BUTTON"));
    expect(backend.learner.openAll).toBe(false);
  });
});

describe("finding a lesson", () => {
  it("finds one in any course as you type, and gives the list back when cleared", async () => {
    await open();
    type("inflation");
    const found = await screen.findByText(LESSONS.found(1));
    expect(found.parentElement!.querySelector(".row-text")).toHaveTextContent(titleOf("session.3_10_inflation"));
    expect(course(0)).toBeNull();
    fireEvent.click(screen.getByLabelText(LESSONS.clear));
    expect(course(0)).toBeInTheDocument();
    expect(box()).toHaveFocus();
  });

  it("finds one by the question a step asks, and shows that question", async () => {
    await open();
    type("why is there less in the bank");
    await waitFor(() => expect(document.querySelector(".found .row small")).toHaveTextContent(/less in the bank/));
    expect(document.querySelector(".found .row-text")).toHaveTextContent(titleOf(lessonAt(1)));
  });

  it("helps when nothing matches, and Escape clears the box", async () => {
    await open();
    type("zebra");
    expect(await screen.findByText(LESSONS.none("zebra"))).toBeInTheDocument();
    expect(screen.getByText(LESSONS.noneHelp)).toBeInTheDocument();
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(box()).toHaveValue("");
    expect(course(0)).toBeInTheDocument();
  });
});

describe("CourseJourneyList", () => {
  it("renders all 7 Liquid Glass course cards, 3 track groups, plain titles, 3-step & short-test indicators, and inline optional labs", async () => {
    const data = await fetchCurriculum({
      finished: firstLessons(2),
      begun: { [lessonAt(2)]: 2 },
      halfTest: { lesson: lessonAt(1), test: "asmt.42" },
    });
    // Include a disabled stub lab to prove disabled labs never leak into the UI.
    data.tracks[1].labs.push({
      lab_id: "lab.2_1",
      track_id: "track.2_statistics",
      class_number: 2,
      after_session_id: COURSE_CATALOG[1].lessons[0].id,
      title: "Unpublished lab",
      summary: "Should stay hidden",
      enabled: false,
      unlocked: false,
      completed: false,
      locked_reason: null,
    });

    const courses = buildJourneyCourses(data);
    expect(courses).toHaveLength(7);
    expect(courses.reduce((sum, c) => sum + c.totalCount, 0)).toBe(LESSON_ORDER.length);
    expect(courses.reduce((sum, c) => sum + c.testCount, 0)).toBe(LESSON_ORDER.length);
    expect(isCourseInProgress(courses[0])).toBe(true);
    expect(courses[1].locked).toBe(true);
    expect(courses[1].labs).toHaveLength(0);

    const onUnlockAll = vi.fn();
    const { container } = render(
      <CourseJourneyList
        courses={courses}
        recommendedSessionId={lessonAt(2)}
        unlockAll={false}
        onUnlockAll={onUnlockAll}
      />,
    );

    // 7 Liquid Glass cards and 3 track group headers.
    expect(container.querySelectorAll("li.lg-glass-card")).toHaveLength(7);
    for (const group of COURSE_TRACK_GROUPS) {
      expect(container).toHaveTextContent(group.label);
    }

    // Course 1 expanded by default with progressbar and plain lesson titles.
    const firstCard = screen.getByTestId(`journey-course-${COURSE_CATALOG[0].slug}`);
    expect(within(firstCard).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByTestId(`journey-toggle-${COURSE_CATALOG[0].slug}`)).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId(`journey-toggle-${COURSE_CATALOG[1].slug}`)).toHaveAttribute("aria-expanded", "false");

    // Lesson 1: done, plain title, 3 steps filled. No per-row "Short test" pill (163 of them were noise).
    const doneRow = screen.getByTestId(`journey-lesson-${lessonAt(0)}`);
    expect(doneRow).toHaveAttribute("data-state", "completed");
    expect(doneRow).toHaveTextContent(titleOf(lessonAt(0)));
    expect(doneRow).toHaveTextContent(LESSON_STATUS_LABELS.done);
    expect(doneRow).not.toHaveTextContent(TEST_LABELS.shortTest);
    expect(container).not.toHaveTextContent(TEST_LABELS.shortTest);
    expect(doneRow.querySelector("[data-steps]")).toHaveAttribute("data-steps", "3");

    // Lesson 2: done + in-progress short test link.
    const halfTestRow = screen.getByTestId(`journey-lesson-${lessonAt(1)}`);
    expect(within(halfTestRow).getByRole("link", { name: LESSON_ROW.finishTest })).toHaveAttribute("href", testHref("asmt.42"));

    // Lesson 3: in progress at step 2 of 3 (spoken status + quiet step bars) + a single plain "Up next" cue.
    const activeRow = screen.getByTestId(`journey-lesson-${lessonAt(2)}`);
    expect(activeRow).toHaveAttribute("data-state", "in_progress");
    expect(activeRow).toHaveTextContent("In progress · Step 2 of 3");
    expect(activeRow).toHaveTextContent(LESSON_STATUS_LABELS.next);
    expect(activeRow.querySelector("[data-steps]")).toHaveAttribute("data-steps", "2");

    // Lesson 4: locked preview expands with plain prerequisite message & unlock-all action.
    const lockedRow = screen.getByTestId(`journey-lesson-${lessonAt(3)}`);
    expect(lockedRow).toHaveAttribute("data-state", "locked");
    const lockedButton = within(lockedRow).getByRole("button");
    fireEvent.click(lockedButton);
    expect(lockedRow).toHaveTextContent(opensAfter(titleOf(lessonAt(2))));
    expect(within(lockedRow).getByRole("link", { name: LESSONS.goThere })).toHaveAttribute("href", lessonHref(lessonAt(2)));
    fireEvent.click(within(lockedRow).getByRole("button", { name: JOURNEY_COPY.unlockAllLabel }));
    expect(onUnlockAll).toHaveBeenCalledTimes(1);

    // Optional practice labs appear inline after their anchor lesson, labeled Optional lab, never blocking.
    for (const lab of PRACTICE_LABS) {
      const labItem = screen.getByTestId(`journey-lab-${lab.id}`);
      expect(labItem).toHaveAttribute("data-optional", "true");
      expect(labItem).toHaveAttribute("data-gate", "false");
      expect(labItem).toHaveTextContent(LAB_TITLES[lab.id]);
      expect(labItem).toHaveTextContent(JOURNEY_COPY.optionalLabBadge);
      expect(labItem).not.toHaveTextContent("Try lab");
      expect(labItem.previousElementSibling).toHaveAttribute("data-testid", `journey-lesson-${lab.after}`);
    }
    expect(screen.queryByTestId("journey-lab-lab.2_1")).toBeNull();

    // Expand/collapse toggle works cleanly.
    fireEvent.click(screen.getByTestId(`journey-toggle-${COURSE_CATALOG[1].slug}`));
    expect(screen.getByTestId(`journey-toggle-${COURSE_CATALOG[1].slug}`)).toHaveAttribute("aria-expanded", "true");

    assertNoJargon(container);
  });

  it("merges local lessonMemory step progress and opens optional labs once their anchor lesson finishes", async () => {
    const anchorCount = LESSON_ORDER.indexOf(PRACTICE_LABS[0].after) + 1;
    const nextLesson = lessonAt(anchorCount);
    const data = await fetchCurriculum({ finished: firstLessons(anchorCount) });
    const progress = readProgress(data);
    // Simulate a learner who reached step 3 locally on the next lesson before backend sync.
    window.localStorage.setItem(storeKey(nextLesson), JSON.stringify({ ...EMPTY, place: 3, furthest: 3 }));

    const courses = buildJourneyCoursesFromProgress(progress);
    const { container } = render(
      <CourseJourneyList
        courses={courses}
        recommendedSessionId={nextLesson}
        unlockAll={false}
        progressSteps={progress.steps}
      />,
    );

    const localStepRow = screen.getByTestId(`journey-lesson-${nextLesson}`);
    expect(localStepRow).toHaveAttribute("data-state", "in_progress");
    expect(localStepRow).toHaveTextContent("In progress · Step 3 of 3");
    expect(localStepRow.querySelector("[data-steps]")).toHaveAttribute("data-steps", "3");

    // Anchor lesson for lab.1_1 is finished, so lab.1_1 is open and links cleanly.
    const openLab = screen.getByTestId("journey-lab-lab.1_1");
    expect(openLab).toHaveAttribute("data-locked", "false");
    expect(within(openLab).getByRole("link")).toHaveAttribute("href", labHref("lab.1_1"));

    assertNoJargon(container);
  });
});
