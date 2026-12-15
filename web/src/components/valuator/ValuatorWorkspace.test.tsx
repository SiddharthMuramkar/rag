import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { fmtCompact } from "./formatters";
import { ValuatorWorkspace } from "./ValuatorWorkspace";

function renderWithAuth(auth: DiversifiedAuthState) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <ValuatorWorkspace />
    </DiversifiedAuthContext.Provider>,
  );
}

const SIGNED_IN_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: {
    id: "user_beta_1",
    email: "alex@example.com",
    firstName: "Alex",
    lastName: "Learner",
  },
  signOutAction: vi.fn(),
};

function renderFullWorkbook() {
  const view = renderWithAuth(SIGNED_IN_AUTH);
  fireEvent.click(screen.getByRole("button", { name: "Full workbook model" }));
  return view;
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ValuatorWorkspace", () => {
  it("renders a calm loading state while auth resolves", () => {
    renderWithAuth({ enabled: true, loading: true, user: null });
    expect(screen.getByRole("status")).toHaveTextContent(/Loading Valuation Studio/i);
    expect(screen.queryByTestId("valuator-intrinsic-value")).toBeNull();
  });

  it("blocks signed-out users with a sign-in gate and leaks zero valuator data", () => {
    renderWithAuth({ enabled: true, loading: false, user: null });
    expect(screen.getByRole("heading", { name: /Sign in to open Valuation Studio/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn%2Fbeta",
    );
    expect(screen.queryByTestId("valuator-intrinsic-value")).toBeNull();
    expect(screen.queryByText(/Almarai/i)).toBeNull();
  });

  it("walks through clinic profit, cash, risk and value, then updates after inputs change", () => {
    renderWithAuth(SIGNED_IN_AUTH);
    expect(screen.getByRole("heading", { level: 1, name: "Value a business" })).toBeInTheDocument();
    expect(screen.getByText(/forecast operating profit starts/i)).toHaveTextContent("160");
    fireEvent.click(screen.getByLabelText("Carry this expense into Year 1"));
    expect(screen.getByText(/forecast operating profit starts/i)).toHaveTextContent("145");
    fireEvent.click(screen.getByLabelText("Carry this expense into Year 1"));

    fireEvent.click(screen.getByRole("button", { name: "Continue to forecast the cash" }));
    const forecast = screen.getByRole("row", { name: /cash available to lenders and owners/i });
    expect(within(forecast).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["90", "96", "102"]);
    fireEvent.click(screen.getByRole("button", { name: "Continue to decide how risky it is" }));
    expect(screen.getByText(/combined discount rate/i)).toHaveTextContent("9%");
    fireEvent.click(screen.getByRole("button", { name: "Continue to estimate a value" }));
    expect(screen.getByRole("row", { name: /Base.*9%.*1,594.23.*1,454.23/i })).toBeVisible();
    expect(screen.getByRole("link", { name: "Open the original workbook", hidden: true })).toHaveAttribute(
      "href", expect.stringContaining("fcffsimpleginzu.xlsx"),
    );
    fireEvent.change(screen.getByLabelText("Annual growth after Year 3"), { target: { value: "9" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/greater than the lasting growth rate/i);
    expect(screen.getByRole("row", { name: /Base.*9%/i })).not.toHaveTextContent("1,594.23");
  });

  it("keeps own-business drafts account-scoped and sends just the figures selected for help", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).endsWith("/chat/stream")) {
        return new Response('event: done\ndata: {}\n\n', { status: 200 });
      }
      return new Response(null, { status: 503 });
    });
    const view = renderWithAuth(SIGNED_IN_AUTH);
    fireEvent.click(screen.getByRole("button", { name: "My business" }));
    fireEvent.change(screen.getByLabelText("Annual revenue"), { target: { value: "1777" } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("diversified:guided-valuation:v1:user_beta_1")).toContain('"revenue":1777');
    view.unmount();

    renderWithAuth(SIGNED_IN_AUTH);
    fireEvent.click(screen.getByRole("button", { name: "My business" }));
    expect(screen.getByLabelText("Annual revenue")).toHaveValue("1777");
    fireEvent.click(screen.getByRole("button", { name: "Estimate a value" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask the tutor" }));
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/chat/stream"))).toBe(false);

    fireEvent.click(screen.getByLabelText("Discount rate assumptions"));
    fireEvent.click(screen.getByRole("button", { name: "Send to tutor" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/chat/stream"))).toBe(true));
    const body = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/chat/stream"))?.[1]?.body;
    expect(body).toEqual(expect.stringContaining("WACC 9%"));
    expect(body).not.toEqual(expect.stringContaining("1777"));
    expect(body).not.toEqual(expect.stringContaining("Years 1–3 cash"));
  });

  it("renders Almarai baseline parity (7.19) when signed in and persists preset/driver edits per user", () => {
    renderFullWorkbook();

    expect(screen.getByRole("heading", { level: 1, name: /FCFF Intrinsic Valuator/i })).toBeInTheDocument();
    expect(screen.getByTestId("valuator-intrinsic-value")).toHaveTextContent("SAR 7.19");
    expect(screen.getByTestId("valuator-operating-assets")).toHaveTextContent("SAR 37,518");
    expect(screen.getByTestId("valuator-common-equity")).toHaveTextContent("SAR 31,016");
    expect(screen.getByTestId("valuator-verdict-pill")).toHaveTextContent(/Overvalued/i);

    // Switch to Cloud Software preset (Guided WACC + Options enabled)
    fireEvent.click(screen.getByRole("button", { name: /Cloud Software/i }));
    expect(screen.getByTestId("valuator-guided-wacc")).toBeInTheDocument();
    expect(window.localStorage.getItem("diversified:fcff-valuator:v1:user_beta_1")).toContain(
      "Northstar Cloud",
    );

    // Change Target Operating Margin slider and verify live recalculation
    const beforeVal = screen.getByTestId("valuator-intrinsic-value").textContent;
    fireEvent.change(screen.getByLabelText("Target Operating Margin"), { target: { value: "0.38" } });
    expect(screen.getByTestId("valuator-intrinsic-value").textContent).not.toBe(beforeVal);

    // Exercise Guided WACC sub-modes: Bond Rating, Direct Rate, Custom Beta
    const debtMode = screen.getByLabelText("Cost of Debt Source");
    fireEvent.change(debtMode, { target: { value: "rating" } });
    fireEvent.change(screen.getByLabelText("Credit Rating"), { target: { value: "Baa2/BBB" } });
    fireEvent.change(debtMode, { target: { value: "direct" } });
    fireEvent.change(screen.getByLabelText("Pre-Tax Cost of Debt"), { target: { value: "6.5" } });
    fireEvent.click(screen.getByLabelText("Custom Beta"));
    fireEvent.change(screen.getByLabelText("Custom Unlevered Beta"), { target: { value: "1.1" } });

    // Switch back to Direct WACC and apply industry avg
    fireEvent.click(screen.getByRole("button", { name: "Direct" }));
    fireEvent.click(screen.getByRole("button", { name: /Fill Industry Avg/i }));

    // Open Advanced Overrides and exercise controls
    fireEvent.click(screen.getByRole("button", { name: /3\. Advanced Overrides/i }));
    fireEvent.click(screen.getByLabelText(/Override Stable Cost of Capital/i));
    fireEvent.change(screen.getByLabelText("Stable Cost of Capital"), { target: { value: "9.2" } });
    fireEvent.click(screen.getByLabelText(/Override Terminal ROIC/i));
    fireEvent.change(screen.getByLabelText("Stable-Period ROIC"), { target: { value: "12" } });
    fireEvent.click(screen.getByLabelText(/Override Terminal Growth Rate/i));
    fireEvent.change(screen.getByLabelText("Perpetual Growth Rate"), { target: { value: "3.5" } });
    fireEvent.click(screen.getByLabelText(/Keep effective tax rate in perpetuity/i));
    fireEvent.change(screen.getByLabelText("Reinvestment Lag"), { target: { value: "2" } });
    fireEvent.click(screen.getByLabelText(/Starting NOL/i));
    fireEvent.change(screen.getByLabelText(/Starting Tax Loss Carryforward/i), { target: { value: "200" } });
    fireEvent.change(screen.getByLabelText("Probability of Failure"), { target: { value: "0.1" } });
    fireEvent.change(screen.getByLabelText("Proceeds Tied To"), { target: { value: "fair" } });
    fireEvent.change(screen.getByLabelText("Recovery %"), { target: { value: "45" } });
    // Employee options already checked in Cloud Software preset
    fireEvent.change(screen.getByLabelText("Avg Strike Price"), { target: { value: "60" } });

    // Toggle ProjectionChart mode & SensitivityHeatmap mode + cell click
    fireEvent.click(screen.getByRole("button", { name: "Returns" }));
    expect(screen.getByRole("img", { name: /Projected operating margin/i })).toBeInTheDocument();

    const heatSection = screen.getByLabelText("Valuation sensitivity matrix");
    fireEvent.click(within(heatSection).getByRole("button", { name: "Growth × Margin" }));
    const gridButtons = within(heatSection).getAllByRole("button").filter((b) => b.closest("td"));
    expect(gridButtons).toHaveLength(25);
    fireEvent.click(gridButtons[0]);

    // Expand full 10-year schedule and verify Export CSV triggers download cleanly
    fireEvent.click(screen.getByRole("button", { name: /Full 10-Year \+ Terminal Schedule/i }));
    expect(screen.getByText("Terminal")).toBeInTheDocument();

    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fcff-test");
    const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrl).toHaveBeenCalledWith("blob:fcff-test");

    // Reset restores preset defaults cleanly
    fireEvent.click(screen.getByRole("button", { name: "Reset preset defaults" }));
    expect(screen.getByLabelText("Company Name")).toHaveValue("Northstar Cloud");
  });

  it("recovers safely from corrupted or partially null localStorage drafts", () => {
    window.localStorage.setItem("diversified:fcff-valuator:v1:user_beta_1", "{not valid json");
    const first = renderFullWorkbook();
    expect(screen.getByTestId("valuator-intrinsic-value")).toHaveTextContent("SAR 7.19");
    first.unmount();

    // Null / wrong-typed fields fall back cleanly while preserving valid partial fields
    window.localStorage.setItem(
      "diversified:fcff-valuator:v1:user_beta_1",
      JSON.stringify({
        presetId: "almarai",
        inputs: {
          companyName: "Partial Draft Co",
          country: null,
          industry: 42,
          revenues: "bad",
          currentStockPrice: 0,
        },
      }),
    );
    renderFullWorkbook();
    expect(screen.getByLabelText("Company Name")).toHaveValue("Partial Draft Co");
    expect(screen.getByTestId("valuator-verdict-pill")).toHaveTextContent("No Market Price");
  });

  it("allows typing negative numbers without committing zero mid-entry and supports chart keyboard inspection", () => {
    renderFullWorkbook();
    const ebitInput = screen.getByLabelText("Operating Income (EBIT)");
    fireEvent.focus(ebitInput);
    fireEvent.change(ebitInput, { target: { value: "-" } });
    expect(ebitInput).toHaveValue("-");
    // Mid-entry minus sign does not alter valuation to 0 EBIT
    expect(screen.getByTestId("valuator-intrinsic-value")).toHaveTextContent("SAR 7.19");
    fireEvent.change(ebitInput, { target: { value: "-500" } });
    fireEvent.blur(ebitInput);
    expect(ebitInput).toHaveValue("-500");

    // Keyboard year inspection on ProjectionChart
    const y5Button = screen.getByRole("button", { name: "Inspect Year 5 cash flows" });
    fireEvent.keyDown(y5Button, { key: "Enter" });
    expect(y5Button).toHaveAttribute("aria-pressed", "true");
  });

  it("formats compact chart values with consistent K/M/B/T suffixes", () => {
    expect(fmtCompact(850, "$")).toBe("$850");
    expect(fmtCompact(12_400, "$")).toBe("$12.4K");
    expect(fmtCompact(1_000_000, "$")).toBe("$1.00M");
    expect(fmtCompact(2_500_000_000, "$")).toBe("$2.50B");
    expect(fmtCompact(-3_250_000_000_000, "$")).toBe("-$3.25T");
    expect(fmtCompact(Number.NaN, "$")).toBe("—");
  });

  it("shows Year 1 profit-to-cash bridge, visible sensitivity insight, and valuation tutor visual + fallback", async () => {
    const sseWithTable = [
      `event: answer\ndata: ${JSON.stringify({
        text: "A higher discount rate lowers today's value.",
        refusal: false,
        model: "ragbot-offline-tutor",
        prompt_version: "v2",
        used_indices: [],
        usage: { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_tokens: 0, cost_usd: null },
      })}\n\n`,
      `event: a2ui\ndata: ${JSON.stringify({
        surfaceId: "widgets-surface",
        messages: [
          {
            version: "1.0",
            createSurface: {
              surfaceId: "widgets-surface",
              catalogId: "https://ragbot.local/a2ui/v1_0/damodaran_catalog.json",
            },
          },
          {
            version: "1.0",
            updateComponents: {
              surfaceId: "widgets-surface",
              components: [
                {
                  id: "root",
                  component: "FinancialComparisonTable",
                  title: "Same $100 Future Cash Payment at Two Discount Rates",
                  subtitle: "A higher required return shrinks today's value.",
                  columns: [
                    { key: "timing", label: "When $100 arrives", align: "left", unit: "" },
                    { key: "rate9", label: "At 9% WACC", align: "right", unit: "$" },
                    { key: "rate11", label: "At 11% WACC", align: "right", unit: "$" },
                  ],
                  rows: [{ timing: "Year 1 ($100)", rate9: 91.74, rate11: 90.09 }],
                  highlightColumn: "rate11",
                  footnote: "Illustrative math.",
                  sourceChunkIds: [],
                },
              ],
            },
          },
        ],
      })}\n\n`,
      `event: done\ndata: {}\n\n`,
    ].join("");

    let streamCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).endsWith("/chat/stream")) {
        streamCalls += 1;
        if (streamCalls === 1) {
          return new Response(sseWithTable, { status: 200, headers: { "content-type": "text/event-stream" } });
        }
        return new Response(JSON.stringify({ message: "offline" }), { status: 503 });
      }
      return new Response(null, { status: 503 });
    });

    renderWithAuth(SIGNED_IN_AUTH);

    // Step 0 shows Year 1 profit-to-cash bridge (160 -> 90)
    const bridge = screen.getByTestId("guided-profit-to-cash-bridge");
    expect(bridge).toHaveTextContent(/160.*40.*12.*32.*10.*90/);

    // Jump to Step 3: sensitivity insight is visible without expanding <details>
    fireEvent.click(screen.getByRole("button", { name: "Estimate a value" }));
    const insight = screen.getByTestId("guided-sensitivity-insight");
    expect(insight).toBeVisible();
    expect(insight).toHaveTextContent(/Predict what happens if investors demand a higher return/i);
    expect(insight).toHaveTextContent(/fictional clinic baseline figures/i);

    // Open tutor help: inline two-rate comparison + A2UI widget surface + fallback on error + close button
    fireEvent.click(screen.getByRole("button", { name: "Ask the tutor" }));
    expect(screen.getByTestId("valuation-two-rate-comparison")).toHaveTextContent(/\$91\.74/);
    expect(screen.getByTestId("valuation-two-rate-comparison")).toHaveTextContent(/\$90\.09/);

    fireEvent.click(screen.getByRole("button", { name: "Send to tutor" }));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Same $100 Future Cash Payment at Two Discount Rates" }),
      ).toBeVisible(),
    );

    // Second request fails -> preserves alert message AND shows reviewed fallback guide
    fireEvent.click(screen.getByRole("button", { name: "Send to tutor" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The tutor could not answer. Your calculation is still available.",
      ),
    );
    expect(screen.getByTestId("valuation-tutor-fallback")).toHaveTextContent(/Reviewed guide/i);

    // Return to clinic valuation closes tutor panel
    fireEvent.click(screen.getByRole("button", { name: "Return to clinic valuation" }));
    expect(screen.queryByTestId("valuation-two-rate-comparison")).toBeNull();
  });
});
