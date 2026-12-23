/** @vitest-environment node */

import { describe, expect, it } from "vitest";
import { SHORT_TEST as T } from "@/copy/shortTest";
import { asExplanation, mainStep, shown, whereMissed } from "./afterwards";
import { finished, LESSON, question, type Mark } from "./testFixtures";

const [one, two] = LESSON.steps;
const from = (...rows: Array<[1 | 2 | 3, Mark]>) => rows.map(([step, mark], n) => question(n, mark, step));

describe("where to go back to", () => {
  it("names the step behind most of what was missed", () => {
    const where = whereMissed(from([1, "missed"], [2, "missed"], [2, "missed"], [3, "right"], [1, "right"]));
    expect(where).toMatchObject({ missed: 3, steps: [1, 2], start: 2, lead: "most" });
    expect(T.where(where)).toBe(`Most of what you missed comes from step 2, “${two.title.replace(/\.$/, "")}”, so start there.`);
  });

  it("says one look back will do when it all comes from one step", () => {
    const where = whereMissed(from([1, "missed"], [1, "missed"], [2, "right"], [2, "right"], [3, "right"]));
    expect(T.where(where)).toBe(`Both you missed come from step 1, “${one.title}”, so one look back should do it.`);
  });

  it("starts with the earliest step when none stands out, because the later ones build on it", () => {
    const pair = whereMissed(from([3, "missed"], [2, "missed"], [1, "right"], [1, "right"], [3, "right"]));
    expect(pair).toMatchObject({ steps: [2, 3], start: 2, lead: "none" });
    expect(T.where(pair)).toMatch(/^What you missed comes from steps 2 and 3\. Start with step 2, .+ Step 3 builds on it\.$/);
    const everywhere = whereMissed(from([3, "missed"], [2, "missed"], [1, "missed"], [2, "missed"], [3, "right"]));
    expect(everywhere).toMatchObject({ start: 1, lead: "none" });
    expect(T.where(everywhere)).toMatch(/^The other four are explained here\. Then go back to step 1, .+, because the other steps build on it\.$/);
  });

  it("never treats a blank as a mistake", () => {
    expect(T.where(whereMissed(finished(["right", "right", "right", "right", "blank"]).questions))).toMatch(/^The one you left blank comes from step 3, /);
    expect(T.where(whereMissed(finished(["blank", "blank", "blank", "blank", "blank"]).questions))).toBe("You left five blank, which is fine. Here's how each of them works out.");
  });

  it("claims an ability only when every question about it was right", () => {
    expect(shown(from([1, "right"], [1, "missed"], [2, "right"], [2, "right"], [3, "blank"]))).toEqual([two.goal]);
    expect(shown(finished(["right", "right", "right", "right", "right"]).questions)).toEqual(LESSON.steps.map((s) => s.goal));
  });
});

describe("the one main button", () => {
  const good: Mark[] = ["right", "right", "right", "right", "missed"];

  it("leads to the step they most need after two of five", () => {
    const { questions, ...rest } = finished(["missed", "missed", "right", "right", "missed"]);
    const { start } = whereMissed(questions);
    expect(mainStep({ ...rest, questions })).toEqual({ to: "step", step: start, href: `/learn/${LESSON.session_id}?step=${start}` });
  });

  it("leads to the next lesson after four of five", () => {
    expect(mainStep(finished(good))).toMatchObject({ to: "lesson", href: "/learn/session.1_03_balance_sheets" });
  });

  it("leads to the list when nothing comes next", () => {
    expect(mainStep(finished(good, { next_session_id: null, next_session_title: null }))).toEqual({ to: "lessons", href: "/learn" });
  });
});

describe("the words", () => {
  it("gives the count plainly, and never judges", () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => T.headline(n, 5, n >= 4))).toEqual([
      "None of the five yet. Worth another look.",
      "1 of 5. Worth another look.",
      "2 of 5. Worth another look.",
      "3 of 5. Nearly there.",
      "4 of 5. You know this.",
      "5 of 5. You know this.",
    ]);
  });

  it("drops the “Right.” from a reply when it explains an answer they didn't pick", () => {
    expect(asExplanation("Right. The work was done in June.")).toBe("The work was done in June.");
    expect(asExplanation("Right now it owes nothing.")).toBe("Right now it owes nothing.");
  });
});
