/**
 * Proves that the picture test (web/pictures/, `pnpm --dir web test:pictures`) sees what a learner would trip over.
 * It draws two small pictures, finds nothing wrong with them, and then spoils them in one way at a time.
 */
import { faintWords, faults, openGallery, show } from "../pictures/gallery.mjs";
import { POSITIONS, SCREENS } from "../pictures/plan.mjs";
import { describe as tell, worthTelling } from "../pictures/report.mjs";
import { expect, test, URLS } from "./fixtures";

const [START, PHONE] = [POSITIONS[0], SCREENS[1]];
const bar = (label: string, value: string) => ({ label, note: null, value, tone: "blue" });
const axis = (label: string, hi: string, fmt: string) => ({ label, lo: "0", hi, fmt });
const picture = (title: string, view: object) => ({ title, controls: [], values: [], say: [{ when: null, text: "That's all there is to it." }], task: null, view });

const LESSON = {
  name: "a_made_up_lesson",
  session_id: "a_made_up_lesson",
  steps: [
    { step: 1, scene: picture("What the shop pays in a month", { kind: "bars", fmt: "$", items: [bar("Rent", "900"), bar("Power", "300"), bar("Phone", "60")], groups: [], line: { value: "500", label: "Last year" } }) },
    { step: 2, scene: picture("What a longer day brings in", { kind: "curve", x: axis("Hours open", "10", "n"), y: axis("Sales", "100", "$"), lines: [{ label: "Sales", y: "10*x", tone: "blue", dashed: false, fill: false }], dots: [{ x: "5", line: 0, label: "Today", tone: null }], line: null, zones: [], drag: null }) },
  ],
};

/** Each way to spoil the first picture or the second, as something that happens in the page, and what the test has to say about it. */
const SPOILED = [
  {
    what: "words that touch",
    fault: { step: 1, says: "“$900” and “$300” touch." },
    spoil: () => {
      const [first, second] = document.querySelectorAll<HTMLElement>(".sc-value");
      second.style.left = first.style.left;
      second.style.top = first.style.top;
    },
  },
  {
    what: "words that are cut off",
    fault: { step: 1, says: "“Power” is cut off." },
    spoil: () => { document.querySelectorAll<HTMLElement>(".sc-name")[1].style.cssText += "; width: 20px; overflow: hidden"; },
  },
  {
    what: "a line through a word",
    fault: { step: 1, says: "A line runs through “$900”." },
    spoil: () => {
      const [line, word] = [document.querySelector<HTMLElement>(".sc-dash")!, document.querySelector<HTMLElement>(".sc-value")!];
      line.style.cssText = `left: 0; width: 100%; top: ${parseFloat(word.style.top) + 10}px`;
    },
  },
  {
    what: "a label on the corner of a bar",
    fault: { step: 1, says: "“Last year” covers the corner of a bar." },
    spoil: () => {
      const [label, bar] = [document.querySelector<HTMLElement>(".sc-pill")!, document.querySelector<HTMLElement>(".sc-block")!];
      label.style.left = bar.style.left;
      label.style.top = `${parseFloat(bar.style.top) + 60}px`;
    },
  },
  {
    what: "a dot on a number",
    fault: { step: 2, says: "A dot lies on “$0”." },
    spoil: () => {
      const [dot, number] = [document.querySelector("circle[r='8.5']")!, [...document.querySelectorAll(".sc-tick")].find((el) => el.textContent === "$0")!];
      number.setAttribute("x", dot.getAttribute("cx")!);
      number.setAttribute("y", dot.getAttribute("cy")!);
    },
  },
];

test.describe("the picture test", () => {
  test.beforeEach(async ({ page }) => {
    await openGallery(page, URLS.web, PHONE);
    await show(page, LESSON, START);
  });

  test("has nothing to say about pictures that are fine", async ({ page }) => {
    expect(await faults(page)).toEqual([]);
    for (const mode of ["light", "dark"]) expect(await faintWords(page, mode)).toEqual([]);
  });

  for (const { what, fault, spoil } of SPOILED) {
    test(`sees ${what}`, async ({ page }) => {
      await page.evaluate(spoil);
      expect(await faults(page)).toContainEqual(fault);
    });
  }

  test("sees text that is too faint, in the mode where it is", async ({ page }) => {
    await page.evaluate(() => { document.querySelector<HTMLElement>(".sc-name")!.style.color = "#3c424c"; });
    expect(await faintWords(page, "light")).toEqual([]);
    expect(await faintWords(page, "dark")).toEqual([{ step: 1, says: expect.stringMatching(/^“Rent” is too faint to read/) }]);
  });

  test("says where a fault is in one sentence, and once however often it shows", () => {
    const fault = { lesson: LESSON.name, step: 1, screen: PHONE, says: "“Rent” is cut off." };
    const found = worthTelling([{ ...fault, position: START }, { ...fault, position: POSITIONS[2] }]);
    expect(tell(LESSON.name, found)).toContain("Step 1, on a phone, at the start and in 1 other position: “Rent” is cut off.");
  });
});
