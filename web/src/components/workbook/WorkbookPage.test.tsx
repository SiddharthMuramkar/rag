import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VALUE } from "@/copy/value";
import { COMPANY_QUESTIONS as Q, SAVED, TWO_AT_ONCE, WORKBOOK as W } from "@/copy/workbook";
import { evaluateFcffModel } from "@/lib/finance/fcffValuator";
import { ALMARAI_BASELINE_INPUTS, STARTING_COMPANIES } from "@/lib/finance/startingCompanies";
import { assertNoJargon } from "@/test/assertNoJargon";
import { renderSignedIn } from "@/test/signedIn";
import { WorkbookPage } from "./WorkbookPage";
import { rangeOf } from "./pictures";
import { share, writingFor } from "./writing";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const KEY = "diversified:fcff-valuator:v1:pat";
const saved = () => JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { presetId: string; inputs: Record<string, unknown> } | null;
/** The sentence under the first picture: the range. */
const said = () => document.querySelector("figcaption")?.textContent;
const line = (short: string) => screen.getByRole("button", { name: new RegExp(`^${short.replace(/[$()]/g, "\\$&")} `), hidden: true });
const start = () => screen.getByRole("combobox", { name: W.start });

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("This page asks nobody for anything"))));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("the full version", () => {
  it("says it's advanced, points beginners to the clinic, and starts from the example in the spreadsheet", () => {
    const { container } = renderSignedIn(<WorkbookPage />);
    expect(screen.getByRole("heading", { level: 1, name: W.title })).toBeInTheDocument();
    expect(screen.getByText(W.level)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: W.short })).toHaveAttribute("href", "/value");
    expect(start()).toHaveDisplayValue(W.starts.almarai);
    expect(said()).toMatch(/^Somewhere between SAR [\d.]+ and SAR [\d.]+ a share/);
    // The guesses are open. The rest waits behind its title.
    expect([...container.querySelectorAll(".numbers details")].map((d) => (d as HTMLDetailsElement).open)).toEqual([false, true, false, false]);
    expect(container.textContent).not.toMatch(/undervalued|overvalued|\b(WACC|EBIT|FCFF|ROIC|NOL|ERP)\b/);
    assertNoJargon(container);
    expect(fetch).not.toHaveBeenCalled();
    expect(saved(), "nothing is kept until something changes").toBeNull();
  });

  it("renders the Liquid Glass hero valuation card with exact tabular value, range, price gap, and collapsible glass input cards", () => {
    const { container } = renderSignedIn(<WorkbookPage />);
    const baseline = evaluateFcffModel(ALMARAI_BASELINE_INPUTS);
    const writing = writingFor(ALMARAI_BASELINE_INPUTS.currencySymbol);
    const range = rangeOf({ company: ALMARAI_BASELINE_INPUTS, output: baseline });
    expect(range).not.toBeNull();

    const hero = screen.getByTestId("workbook-hero");
    expect(hero).toHaveClass("lg-glass-card");
    expect(within(hero).getByRole("heading", { level: 2, name: ALMARAI_BASELINE_INPUTS.companyName })).toHaveClass("font-display");
    expect(screen.getByTestId("workbook-hero-value")).toHaveTextContent(writing.price.said(baseline.estimatedValuePerShare));
    expect(screen.getByTestId("workbook-hero-value")).toHaveClass("font-mono", "tabular-nums");
    expect(screen.getByTestId("workbook-hero-range")).toHaveTextContent(`${writing.aboutShare(range!.low)} – ${writing.aboutShare(range!.high)}`);
    expect(screen.getByTestId("workbook-hero-price")).toHaveTextContent(writing.price.said(ALMARAI_BASELINE_INPUTS.currentStockPrice));

    const expectedGap = (baseline.estimatedValuePerShare - ALMARAI_BASELINE_INPUTS.currentStockPrice) / ALMARAI_BASELINE_INPUTS.currentStockPrice;
    expect(screen.getByTestId("workbook-hero-gap")).toHaveTextContent(`−${share(Math.abs(expectedGap))}`);

    // Summary tiles & value split labels
    expect(within(hero).getByText(SAVED.whole)).toBeInTheDocument();
    expect(within(hero).getByText(SAVED.shareholders)).toBeInTheDocument();
    expect(within(hero).getAllByText(SAVED.tenYears).length).toBeGreaterThanOrEqual(1);
    expect(within(hero).getAllByText(SAVED.later).length).toBeGreaterThanOrEqual(1);

    // Collapsible input groups are Liquid Glass cards
    const groups = [...container.querySelectorAll(".numbers details")];
    expect(groups).toHaveLength(4);
    for (const group of groups) expect(group).toHaveClass("lg-glass-card");
  });

  it("follows a changed guess, keeps it, and can put the starting numbers back", () => {
    renderSignedIn(<WorkbookPage />);
    fireEvent.change(start(), { target: { value: "consumer-staples" } });
    const before = said();
    const heroBefore = screen.getByTestId("workbook-hero-value").textContent;
    expect(before).toContain("Today it sells for $92");
    expect(screen.getByTestId("workbook-hero-price")).toHaveTextContent("$92");
    expect(screen.queryByRole("button", { name: W.putBack })).not.toBeInTheDocument();

    fireEvent.click(line(Q.marginLater.short));
    const box = screen.getByRole("textbox", { name: Q.marginLater.ask });
    fireEvent.change(box, { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: VALUE.done }));
    expect(line(Q.marginLater.short)).toHaveTextContent("30%");
    expect(said()).not.toBe(before);
    expect(screen.getByTestId("workbook-hero-value").textContent).not.toBe(heroBefore);
    expect(saved()).toMatchObject({ presetId: "consumer-staples", inputs: { targetMargin: 0.3 } });

    fireEvent.click(screen.getByRole("button", { name: W.putBack }));
    expect(said()).toBe(before);
    expect(screen.getByTestId("workbook-hero-value").textContent).toBe(heroBefore);
  });

  it("applies industry averages from the future guesses card", () => {
    renderSignedIn(<WorkbookPage />);
    const heroBefore = screen.getByTestId("workbook-hero-value").textContent;
    fireEvent.click(screen.getByRole("button", { name: W.average }));
    expect(screen.getByTestId("workbook-hero-value").textContent).not.toBe(heroBefore);
    expect(screen.getByRole("button", { name: W.putBack })).toBeInTheDocument();
  });

  it("stays free of jargon and forbidden acronyms across every starting company", () => {
    const { container } = renderSignedIn(<WorkbookPage />);
    for (const preset of STARTING_COMPANIES) {
      fireEvent.change(start(), { target: { value: preset.id } });
      expect(within(screen.getByTestId("workbook-hero")).getByRole("heading", { level: 2, name: preset.inputs.companyName })).toBeInTheDocument();
      expect(container.textContent).not.toMatch(/undervalued|overvalued|\b(WACC|EBIT|FCFF|ROIC|NOL|ERP)\b/);
      assertNoJargon(container);
    }
  });

  it("opens the questions that follow from an answer", () => {
    renderSignedIn(<WorkbookPage />);
    expect(screen.queryByRole("button", { name: new RegExp(`^${Q.debtHow.short}`), hidden: true })).not.toBeInTheDocument();
    fireEvent.click(line(Q.how.short));
    fireEvent.change(screen.getByRole("combobox", { name: Q.how.ask, hidden: true }), { target: { value: "guided" } });
    expect(line(Q.debtHow.short)).toHaveTextContent(W.byInterest);

    fireEvent.click(line(Q.staff.short));
    expect(screen.queryByRole("textbox", { hidden: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: W.hasStaff, hidden: true }));
    expect(screen.getAllByRole("textbox", { hidden: true })).toHaveLength(4);
    expect(screen.getByRole("textbox", { name: `${Q.staff.ask} ${W.staffBlanks.strike}`, hidden: true })).toBeInTheDocument();
  });

  it("shows two guesses going wrong at once, with theirs in the middle", () => {
    renderSignedIn(<WorkbookPage />);
    const grid = within(screen.getByRole("region", { name: TWO_AT_ONCE.title }));
    const middle = () => grid.getAllByRole("cell").find((c) => c.dataset.middle === "true");
    expect(middle()).toHaveTextContent("7.2");
    fireEvent.click(grid.getByRole("radio", { name: TWO_AT_ONCE.pairs.growth_margin }));
    expect(middle()).toHaveTextContent("7.2");
    expect(grid.getByRole("columnheader", { name: TWO_AT_ONCE.rows.growth_margin })).toBeInTheDocument();
  });

  it("explains itself when there's no answer, and still lets them fix it", () => {
    renderSignedIn(<WorkbookPage />);
    fireEvent.click(line(Q.growthLast.short));
    fireEvent.click(screen.getByRole("checkbox", { name: W.ownNumber, hidden: true }));
    fireEvent.change(screen.getByRole("textbox", { hidden: true }), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: VALUE.done, hidden: true }));
    expect(screen.getByRole("alert")).toHaveTextContent(W.noAnswer);
    expect(screen.getByTestId("workbook-hero-value")).toHaveTextContent(SAVED.none);
    expect(screen.queryByTestId("workbook-hero-range")).not.toBeInTheDocument();
    expect(line(Q.growthLast.short)).toHaveTextContent("12%");
  });

  it("carries on from what was saved, mending anything that makes no sense", () => {
    const [{ inputs }] = STARTING_COMPANIES;
    window.localStorage.setItem(KEY, JSON.stringify({ presetId: "gone", inputs: { ...inputs, companyName: "Mine", revenues: "lots", waccMode: "magic", overrides: { reinvestmentLag: 9, initialNol: 5 } } }));
    renderSignedIn(<WorkbookPage />);
    expect(line(Q.name.short)).toHaveTextContent("Mine");
    expect(screen.getByRole("button", { name: `${Q.revenue.short} SAR 21,765.4 million`, hidden: true })).toBeInTheDocument();
    expect(line(Q.wait.short)).toHaveTextContent(W.waits[1]);
    expect(line(Q.how.short)).toHaveTextContent("7.06%");
  });
});
