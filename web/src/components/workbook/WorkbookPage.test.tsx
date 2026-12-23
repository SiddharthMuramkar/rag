import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VALUE } from "@/copy/value";
import { COMPANY_QUESTIONS as Q, TWO_AT_ONCE, WORKBOOK as W } from "@/copy/workbook";
import { STARTING_COMPANIES } from "@/lib/finance/startingCompanies";
import { assertNoJargon } from "@/test/assertNoJargon";
import { renderSignedIn } from "@/test/signedIn";
import { WorkbookPage } from "./WorkbookPage";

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

  it("follows a changed guess, keeps it, and can put the starting numbers back", () => {
    renderSignedIn(<WorkbookPage />);
    fireEvent.change(start(), { target: { value: "consumer-staples" } });
    const before = said();
    expect(before).toContain("Today it sells for $92");
    expect(screen.queryByRole("button", { name: W.putBack })).not.toBeInTheDocument();

    fireEvent.click(line(Q.marginLater.short));
    const box = screen.getByRole("textbox", { name: Q.marginLater.ask });
    fireEvent.change(box, { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: VALUE.done }));
    expect(line(Q.marginLater.short)).toHaveTextContent("30%");
    expect(said()).not.toBe(before);
    expect(saved()).toMatchObject({ presetId: "consumer-staples", inputs: { targetMargin: 0.3 } });

    fireEvent.click(screen.getByRole("button", { name: W.putBack }));
    expect(said()).toBe(before);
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
