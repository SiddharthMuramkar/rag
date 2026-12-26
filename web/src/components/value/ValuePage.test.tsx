import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { QUESTIONS_COPY as Q, TIPS, VALUE } from "@/copy/value";
import { OWN_VALUATION_INPUTS } from "@/lib/finance/guidedValuation";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ValuePage } from "./ValuePage";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const LESSONS = VALUE.titles.map((_, n) => ({ title: `Lesson ${n + 1}`, href: `/learn/session.${n + 1}` }));
const KEY = "diversified:guided-valuation:v1:learner_1";
const signedIn = (id: string): DiversifiedAuthState => ({ enabled: true, loading: false, user: { id, email: "a@example.com", firstName: "Asha", lastName: null } });
const page = (auth = signedIn("learner_1")) => <DiversifiedAuthContext.Provider value={auth}><ValuePage lessons={LESSONS} /></DiversifiedAuthContext.Provider>;
/** Opens the page at an address, the way a link or a reload does. */
function open(search = "", auth?: DiversifiedAuthState) {
  window.history.replaceState(null, "", `/value${search}`);
  return render(page(auth));
}

const said = () => document.querySelector("figcaption")?.textContent;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const line = (short: string) => screen.getByRole("button", { name: new RegExp(`^${short.replace(/[$()]/g, "\\$&")} `) });
const box = () => screen.getByRole<HTMLInputElement>("textbox");
/** Types an answer and presses Next straight away, before the page has had a moment to catch up. */
function answer(typed: string) {
  fireEvent.change(box(), { target: { value: typed } });
  press(VALUE.next);
}
const pickCountry = (name: string) => fireEvent.change(screen.getByRole("combobox"), { target: { value: name } });
const saved = () => JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { revenue: number; answered: string[] } | null;

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("This page asks nobody for anything"))));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("valuing the clinic", () => {
  it("starts filled in, and the picture follows a number that changes", () => {
    vi.useFakeTimers();
    const { container } = open();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(VALUE.title);
    expect(said()).toBe("Out of $600,000 in sales, $90,000 is left at the end of the year.");

    fireEvent.click(line(Q.tax.short));
    expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent(Q.tax.ask);
    expect(box()).toHaveFocus();
    expect(box()).toHaveAccessibleName(Q.tax.ask);
    press(VALUE.more);
    expect(said()).toContain("$88,400 is left");
    press(VALUE.done);
    act(() => vi.runAllTimers());
    expect(line(Q.tax.short)).toHaveFocus();
    expect(line(Q.tax.short)).toHaveTextContent("26%");

    // Typing is left alone until it stops.
    fireEvent.click(line(Q.sales.short));
    fireEvent.change(box(), { target: { value: "7" } });
    expect(said()).toContain("$600,000");
    fireEvent.change(box(), { target: { value: "700,000" } });
    act(() => vi.advanceTimersByTime(500));
    expect(said()).toContain("Out of $700,000 in sales");

    act(() => vi.runAllTimers());
    press(VALUE.done);
    press(VALUE.putBack);
    expect(said()).toContain("$90,000 is left");
    assertNoJargon(container);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("goes from step to step, and the address goes with it", () => {
    open();
    for (const [n, title] of VALUE.titles.entries()) {
      expect(screen.getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: VALUE.goTo(n + 1, title) })).toHaveAttribute("aria-current", "step");
      expect(screen.getByRole("link", { name: `Lesson ${n + 1}` })).toBeInTheDocument();
      expect(window.location.search).toBe(n === 0 ? "" : `?step=${n + 1}`);
      if (n < 3) press(VALUE.onward);
    }
    expect(screen.getByRole("heading", { level: 2, name: VALUE.titles[3] })).toHaveFocus();
    expect(said()).toMatch(/^Somewhere between \$950,000 and \$1.3 million/);
    // 1.23 million, less 200,000, plus 60,000: anyone can check it.
    expect(document.body.textContent).toContain("The whole business is worth about $1.23 million. Take off the $200,000 it owes and add its $60,000 of spare cash, and its owners have about $1.09 million.");
    expect(document.body.textContent).not.toMatch(/undervalued|overvalued|good deal|buy it/i);
    press(VALUE.back);
    expect(screen.getByRole("heading", { level: 2, name: VALUE.titles[2] })).toBeInTheDocument();
    expect(window.location.search).toBe("?step=3");
  });

  it("opens at the step in the address, and shows every sum behind it", () => {
    open("?step=4");
    const years = screen.getByRole("table", { name: "Three years of cash", hidden: true });
    expect(within(years).getByRole("row", { name: "Cash left over $90,000 $96,000 $102,000", hidden: true })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /^Left for its owners \$1,08\d,\d{3}$/, hidden: true })).toBeInTheDocument();
  });

  it("says what's in the way when there is no answer", () => {
    open("?step=4");
    fireEvent.click(line(Q.forever.short));
    fireEvent.change(box(), { target: { value: "12" } });
    press(VALUE.done);
    expect(screen.getByRole("alert")).toHaveTextContent(VALUE.problems.growth);
    expect(document.querySelector("figure")).toBeNull();
  });
});

describe("valuing a business of their own", () => {
  it("asks one question at a time, needs some sales, and draws only what it has been told", () => {
    const { container } = open();
    fireEvent.click(screen.getByRole("radio", { name: VALUE.mine }));
    expect(window.location.search).toBe("?own=1");
    expect(document.querySelectorAll("form")).toHaveLength(1);
    expect(screen.getByRole("combobox", { name: Q.place.ask })).toHaveDisplayValue(VALUE.choose);
    expect(screen.queryByRole("button", { name: VALUE.onward })).not.toBeInTheDocument();
    for (const n of [2, 3, 4]) expect(screen.getByRole("button", { name: VALUE.goTo(n, VALUE.titles[n - 1]) })).toBeDisabled();

    press(VALUE.next);
    expect(screen.getByRole("alert")).toHaveTextContent(VALUE.chooseOne);
    expect(screen.getByRole("combobox")).toHaveFocus();
    pickCountry("elsewhere");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    press(VALUE.next);
    expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent(Q.sales.ask);
    expect(box()).toHaveValue("");
    press(VALUE.next);
    expect(screen.getByRole("alert")).toHaveTextContent(VALUE.needsSales);
    expect(box()).toHaveFocus();
    answer("eighty");
    expect(screen.getByRole("alert")).toHaveTextContent(VALUE.notNumber);

    answer("80k");
    expect(said()).toBe("Out of $80,000 in sales, $80,000 is left so far.");
    expect(saved()).toMatchObject({ revenue: 80, answered: ["place", "sales"] });
    answer("$52,000");
    expect(said()).toBe("Out of $80,000 in sales, $28,000 is left so far.");
    for (const typed of ["2000", "25", "3,000", "0"]) answer(typed);
    expect(said()).toBe("Out of $80,000 in sales, $18,500 is left at the end of the year.");
    expect(document.querySelector("form")).toBeNull();
    expect(line(Q.costs.short)).toHaveTextContent("$52,000");
    assertNoJargon(container);

    // The years ahead start out like the year they described.
    press(VALUE.onward);
    press(VALUE.next);
    expect(screen.getAllByRole("textbox").map((b) => (b as HTMLInputElement).value)).toEqual(["32.5", "32.5"]);
  });

  it("is still there after a reload, at the same place, and only for them", () => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...OWN_VALUATION_INPUTS, revenue: 80, operatingExpenses: 52, answered: ["place", "sales", "costs"] }));
    const { rerender } = open("?own=3");
    // Step 3 can't open yet, so they're back where they stopped.
    expect(screen.getByRole("heading", { level: 2, name: VALUE.titles[0] })).toBeInTheDocument();
    expect(screen.getByText(VALUE.question(4, 7))).toBeInTheDocument();
    expect(line(Q.sales.short)).toHaveTextContent("$80,000");
    expect(saved()?.answered).toHaveLength(3);

    rerender(page(signedIn("learner_2")));
    expect(screen.getByText(VALUE.question(1, 7))).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("$80,000");
  });

  it("is about a business in their own country, from the money to how careful people are", () => {
    open("?own=1");
    pickCountry("India");
    press(VALUE.next);
    for (const typed of ["1.2 crore", "85 lakh", "2 lakh"]) answer(typed);
    expect(said()).toBe("Out of ₹1,20,00,000 in sales, ₹35,00,000 is left so far.");
    // The usual tax rate is already filled in.
    expect(box()).toHaveValue("30");
    expect(screen.getByText(TIPS.tax("India", "30%"))).toBeInTheDocument();
    for (const typed of ["30", "4 lakh", "0"]) answer(typed);
    expect(line(Q.sales.short)).toHaveTextContent("₹1,20,00,000");

    press(VALUE.onward);
    expect(screen.getByText(TIPS.growth("India", "4%"))).toBeInTheDocument();
    press(VALUE.next);
    expect(screen.getByText(TIPS.margin)).toBeInTheDocument();
    press(VALUE.next);
    press(VALUE.onward);
    expect(screen.getByText(VALUE.inCountry("India", "2.9%"))).toBeInTheDocument();
    // They know what they owe. How much of the business that makes is ours to work out.
    answer("10 lakh");
    expect(said()).toMatch(/^About \d% of what it's worth is owed to the bank/);
    expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent(Q.interest.ask);
    expect(screen.getByText(TIPS.interest("9.6%"))).toBeInTheDocument();
    press(VALUE.next);
    press(VALUE.next);
    press(VALUE.onward);
    press(VALUE.next);
    answer("3 lakh");
    expect(said()).toMatch(/^Somewhere between ₹[\d.]+ crore and ₹[\d.]+ crore/);
    expect(document.body.textContent).toMatch(/worth about ₹[\d.]+ crore\. Take off the ₹10,00,000 it owes and add its ₹3,00,000 of spare cash, and its owners have about ₹[\d.]+ crore\./);
  });

  it("doesn't ask what a loan would cost when there isn't one", () => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...OWN_VALUATION_INPUTS, revenue: 80, answered: ["place", "sales", "costs", "wear", "tax", "equipment", "tied", "growth", "margin"] }));
    open("?own=3");
    expect(screen.getByText(VALUE.question(1, 2))).toBeInTheDocument();
    answer("0");
    expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent(Q.swing.ask);
    press(VALUE.next);
    expect(document.querySelector("form")).toBeNull();
    // A loan they remember later brings its question back.
    fireEvent.click(line(Q.owes.short));
    fireEvent.change(box(), { target: { value: "20,000" } });
    press(VALUE.done);
    expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent(Q.interest.ask);
  });

  it("takes a form somebody filled in before questions came one at a time, and asks where it is", () => {
    const before = Object.fromEntries(Object.entries(OWN_VALUATION_INPUTS).filter(([key]) => key !== "country"));
    window.localStorage.setItem(KEY, JSON.stringify({ ...before, currency: "INR", revenue: 900, operatingExpenses: 500 }));
    open("?own=4");
    pickCountry("India");
    press(VALUE.next);
    expect(screen.getByRole("heading", { level: 2, name: VALUE.titles[3] })).toBeInTheDocument();
    expect(said()).toMatch(/^Somewhere between ₹[\d.]+ lakh and ₹[\d.]+ lakh/);
    press(VALUE.clear);
    expect(screen.getByText(VALUE.question(1, 7))).toBeInTheDocument();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it.each(["not json", "{}", JSON.stringify({ ...OWN_VALUATION_INPUTS, revenue: "lots" }), JSON.stringify({ ...OWN_VALUATION_INPUTS, laterYears: [] })])("starts afresh when what was saved makes no sense: %s", (text) => {
    window.localStorage.setItem(KEY, text);
    open("?own=1");
    expect(screen.getByText(VALUE.question(1, 7))).toBeInTheDocument();
  });

  it("waits to hear who they are before showing anybody's numbers", () => {
    open("?own=1", { enabled: true, loading: true, user: null });
    expect(document.querySelector("form")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeInTheDocument();
  });
});

describe("Liquid Glass Valuation Workbench shell", () => {
  it("renders LearnerHeader active on Value, glass header band, segmented toggle, and step pills", () => {
    const { container } = open();
    const header = screen.getByRole("banner");
    const valueNav = within(header).getByRole("link", { name: "Value" });
    expect(valueNav).toHaveAttribute("href", "/value");
    expect(valueNav).toHaveAttribute("aria-current", "page");

    const headerBand = container.querySelector(".value-header");
    expect(headerBand).toHaveClass("lg-glass-card");
    expect(within(headerBand as HTMLElement).getByText("Valuation Workbench")).toHaveClass("lg-glass-pill");

    const segmented = container.querySelector("fieldset.who");
    expect(segmented).toHaveClass("lg-glass-segment");
    const clinicRadio = screen.getByRole("radio", { name: VALUE.clinic });
    const ownRadio = screen.getByRole("radio", { name: VALUE.mine });
    expect(clinicRadio.closest("label")).toHaveClass("lg-glass-segment-active");
    expect(ownRadio.closest("label")).not.toHaveClass("lg-glass-segment-active");

    fireEvent.click(ownRadio);
    expect(ownRadio.closest("label")).toHaveClass("lg-glass-segment-active");
    expect(clinicRadio.closest("label")).not.toHaveClass("lg-glass-segment-active");

    fireEvent.click(clinicRadio);
    const stepNav = screen.getByRole("navigation", { name: VALUE.steps });
    const stepButtons = within(stepNav).getAllByRole("button");
    expect(stepButtons).toHaveLength(4);
    expect(stepButtons[0]).toHaveClass("lg-btn-primary");
    expect(stepButtons[0]).toHaveAttribute("aria-current", "step");
    expect(stepButtons[1]).toHaveClass("lg-btn-glass");

    fireEvent.click(stepButtons[2]);
    expect(stepButtons[0]).toHaveAttribute("data-done", "true");
    expect(stepButtons[1]).toHaveAttribute("data-done", "true");
    expect(stepButtons[2]).toHaveClass("lg-btn-primary");
    expect(stepButtons[2]).toHaveAttribute("aria-current", "step");
  });

  it("renders two-pane Liquid Glass layout, docked .value-bar, and Full workbook glass card", () => {
    const { container } = open("?step=4");
    const picturePane = container.querySelector(".value-picture");
    expect(picturePane).toHaveClass("lg-glass-pane");
    expect(picturePane?.querySelector("figure.scene")).toBeInTheDocument();

    const panel = container.querySelector(".value-panel");
    expect(panel).toHaveClass("lg-glass-card");
    expect(panel?.querySelector(".value-callout")).toHaveClass("lg-glass-tile");

    const bar = container.querySelector(".value-bar");
    expect(bar).toBeInTheDocument();
    const backBtn = within(bar as HTMLElement).getByRole("button", { name: VALUE.back });
    const tryMineBtn = within(bar as HTMLElement).getByRole("button", { name: VALUE.tryMine });
    expect(backBtn).toHaveClass("lg-btn-glass");
    expect(tryMineBtn).toHaveClass("lg-btn-primary");
    expect(tryMineBtn).toHaveAttribute("data-ready", "true");

    const further = container.querySelector(".value-further");
    expect(further).toHaveClass("lg-glass-card");
    const fullLink = within(further as HTMLElement).getByRole("link", { name: VALUE.fullLink });
    expect(fullLink).toHaveAttribute("href", "/value/full");
    expect(fullLink).toHaveClass("lg-btn-glass");
    expect(within(further as HTMLElement).getByText("Full workbook")).toHaveClass("lg-glass-pill");

    // Zero Studio copy, zero /dev or /map links, zero banned jargon.
    expect(container.textContent).not.toMatch(/\bstudio\b/i);
    for (const anchor of container.querySelectorAll("a[href]")) {
      const href = anchor.getAttribute("href") ?? "";
      expect(href).not.toMatch(/^\/dev(\/|$)/);
      expect(href).not.toMatch(/^\/map(\/|$)/);
    }
    assertNoJargon(container);
  });

  it("focuses the primary .value-bar action on desktop after the final answer in a step", () => {
    open("?own=1");
    pickCountry("elsewhere");
    press(VALUE.next);
    for (const typed of ["80k", "52,000", "2000", "25", "3,000", "0"]) answer(typed);

    const onward = screen.getByRole("button", { name: VALUE.onward });
    expect(onward.closest(".value-bar")).toBeInTheDocument();
    expect(onward).toHaveFocus();
  });

  it("shows the primary Save button in .value-bar on step 4 for a completed own business", () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        ...OWN_VALUATION_INPUTS,
        revenue: 600,
        operatingExpenses: 428,
        depreciation: 12,
        taxRate: 25,
        capex: 32,
        workingCapitalChange: 10,
        debt: 200,
        costOfDebt: 6,
        beta: 1.6,
        excessCash: 60,
        answered: ["place", "sales", "costs", "wear", "tax", "equipment", "tied", "growth", "margin", "owes", "interest", "swing", "forever", "spare"],
      }),
    );
    const { container } = open("?own=4");
    const bar = container.querySelector(".value-bar");
    expect(bar).toBeInTheDocument();
    const saveBtn = within(bar as HTMLElement).getByRole("button", { name: VALUE.save });
    expect(saveBtn).toHaveClass("lg-btn-primary");
    expect(saveBtn).toHaveAttribute("data-ready", "true");
    assertNoJargon(container);
  });
});
