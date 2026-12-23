import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage, { metadata } from "./page";
import robots from "../robots";
import sitemap from "../sitemap";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { ATTRIBUTION, DISCLAIMER, HOME, SITE, SITE_DESCRIPTION } from "@/copy/landing";
import { PLAYER } from "@/copy/player";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { FIRST_LESSON_HREF, LESSONS_HREF, START_HREF } from "@/lib/links";
import { loadLesson } from "@/lib/lessons";
import { assertNoJargon } from "@/test/assertNoJargon";
import { flipped, saidAt } from "@/test/pictureWords";

const VISITOR: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const LEARNER: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: { id: "user_test", email: "learner@example.com", firstName: "Alex", lastName: "Learner" },
};
const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));

async function show(auth: DiversifiedAuthState = VISITOR) {
  return render(<DiversifiedAuthContext.Provider value={auth}>{await HomePage()}</DiversifiedAuthContext.Provider>);
}
const lesson = async () => (await loadLesson("1_01_financial_statements_overview"))!;
const step = async () => (await lesson()).steps[0];
/** The picture a visitor plays with; the page shows a second one further down. */
const picture = async () => screen.getByRole("figure", { name: (await step()).scene.title });

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("the way in", () => {
  it("sends a visitor to lesson 1 through sign-in, from the top and from the bottom", async () => {
    await show();
    const buttons = screen.getAllByRole("link", { name: SITE.start });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).toHaveAttribute("href", START_HREF);
    expect(new URL(START_HREF, "http://x").searchParams.get("returnTo")).toBe(FIRST_LESSON_HREF);
    expect(screen.getByText(HOME.tryFirst)).toBeVisible();
  });

  it("shows a visitor the same page while sign-in is still being checked, so nothing changes under them", async () => {
    await show({ ...VISITOR, loading: true });
    expect(screen.getAllByRole("link", { name: SITE.start })).toHaveLength(2);
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("takes someone signed in back to their lessons instead", async () => {
    await show(LEARNER);
    for (const link of screen.getAllByRole("link", { name: SITE.back })) expect(link).toHaveAttribute("href", LESSONS_HREF);
    expect(screen.queryByRole("link", { name: SITE.start })).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.getByText(HOME.tryFirst)).not.toBeVisible();
    expect(await screen.findByRole("button", { name: "Account menu" })).toBeInTheDocument();
  });
});

describe("the step anyone can try", () => {
  it("moves the picture, rewrites the sentence under it and notices the thing to try", async () => {
    await show();
    const fig = await picture();
    const { scene } = await step();
    expect(fig).toHaveTextContent(saidAt(scene));
    fireEvent.click(within(fig).getByRole("switch"));
    expect(fig).toHaveTextContent(saidAt(scene, flipped(scene)));
    expect(saidAt(scene, flipped(scene))).not.toBe(saidAt(scene));
    expect(within(fig).getByText("Done")).toBeInTheDocument();
  });

  it("answers a wrong pick with its own reason, keeps the others open, then settles on the right one", async () => {
    await show();
    const { choices } = (await step()).question;
    const wrong = choices.findIndex((c) => !c.correct);
    const right = choices.findIndex((c) => c.correct);
    const button = (i: number) => screen.getByRole("button", { name: new RegExp(`^${choices[i].text.replace(/[.?]/g, "\\$&")}`) });
    fireEvent.click(button(wrong));
    expect(button(wrong)).toHaveTextContent(choices[wrong].reply);
    expect(button(right)).toBeEnabled();
    fireEvent.click(button(right));
    expect(button(right)).toHaveTextContent(choices[right].reply);
    expect(button(wrong)).toHaveAttribute("aria-disabled", "true");
  });

  it("plays the professor where the picture was, and gives the picture back as it was left", async () => {
    const { container } = await show();
    fireEvent.click(within(await picture()).getByRole("switch"));
    expect(container.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(PLAYER.clip) }));
    const clip = (await step()).clip!;
    expect(container.querySelector("iframe")).toHaveAttribute("src", expect.stringContaining(`${clip.video_id}?start=${clip.start}&end=${clip.end}`));
    fireEvent.click(screen.getByRole("button", { name: PLAYER.clipBack }));
    expect(container.querySelector("iframe")).toBeNull();
    expect(within(await picture()).getByRole("switch")).toBeChecked();
  });

  it("comes in the order a phone shows it, so a half-loaded page never has to push the picture down", async () => {
    await show();
    const inOrder = [screen.getByRole("heading", { level: 2, name: (await step()).title }), await picture(), screen.getByRole("region", { name: "Question" })];
    const inPage = [...inOrder].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    expect(inPage).toEqual(inOrder);
  });

  it("asks nothing of any server", async () => {
    await show();
    fireEvent.click(within(await picture()).getByRole("switch"));
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("the rest of the page", () => {
  it("names the three steps and shows a real exchange with the tutor", async () => {
    await show();
    const { steps } = await lesson();
    const inside = screen.getByRole("region", { name: HOME.insideTitle.join(" ") });
    expect(inside).toHaveAttribute("id", "how-it-works");
    expect(within(inside).getAllByRole("listitem").map((li) => li.textContent)).toEqual(steps.map((s) => s.title));
    expect(within(inside).getByText(PLAYER.simpler)).toBeInTheDocument();
    expect(within(inside).getByText(steps[0].simpler)).toBeInTheDocument();
  });

  it("introduces each course by the question it answers and links to its lessons", async () => {
    await show();
    const rows = within(screen.getByRole("region", { name: HOME.coursesTitle })).getAllByRole("listitem");
    expect(rows).toHaveLength(7);
    COURSE_CATALOG.forEach((course, i) => {
      const link = within(rows[i]).getByRole("link");
      expect(link).toHaveAttribute("href", `/curriculum#${course.slug}`);
      expect(link).toHaveTextContent(`${COURSE_QUESTIONS[course.slug]} ${course.title} ${course.lessonCount} lessons`);
    });
  });

  it("keeps the legal lines word for word and never shows our own jargon", async () => {
    const { container } = await show();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText(DISCLAIMER)).toBeInTheDocument();
    expect(within(footer).getByText(ATTRIBUTION)).toBeInTheDocument();
    expect(within(footer).getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(within(footer).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    assertNoJargon(container);
  });
});

describe("what search engines get", () => {
  it("describes the page and the seven courses, with no price", async () => {
    expect(metadata.description).toBe(SITE_DESCRIPTION);
    expect(metadata.alternates?.canonical).toBe("/");
    expect(metadata.robots).toEqual({ index: true, follow: true });
    const { container } = await show();
    const data = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!) as Record<string, unknown> & { syllabusSections: Array<{ url: string }> };
    expect(data["@type"]).toBe("Course");
    expect(data).not.toHaveProperty("offers");
    expect(data.syllabusSections.map((s) => s.url)).toEqual(COURSE_CATALOG.map((c) => `https://shipped-it.dev/curriculum#${c.slug}`));
  });

  it("lists only addresses that still have a page", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual(["/", "/curriculum", "/privacy", "/terms"].map((path) => `https://shipped-it.dev${path}`));
    const { rules } = robots();
    const rule = Array.isArray(rules) ? rules[0] : rules;
    expect(rule.allow).toEqual(["/", "/curriculum", "/privacy", "/terms"]);
    expect(rule.disallow).toEqual(expect.arrayContaining(["/learn", "/login", "/test", "/dev", "/api/"]));
  });
});
