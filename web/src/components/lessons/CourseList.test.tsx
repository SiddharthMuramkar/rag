import { act, configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { lessonHref } from "@/lib/links";
import { forgetProgress } from "@/lib/keptProgress";
import { LESSON_ORDER } from "@/lib/progress";
import { fakeBackend, firstLessons, lessonAt, type Learner } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import { LessonsPage } from "./LessonsPage";
import { LESSON_TITLES } from "./listInfo";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./LessonPicture", () => ({ LessonPicture: () => null }));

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
  const page = renderSignedIn(<LessonsPage />);
  await waitFor(() => expect(openAllSwitch()).toBeEnabled());
  return { backend, ...page };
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
    COURSE_CATALOG.forEach((c, n) => expect(course(n)).toHaveTextContent(COURSE_QUESTIONS[c.slug]));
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
