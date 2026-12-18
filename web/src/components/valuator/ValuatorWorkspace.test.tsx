import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ValuatorWorkspace } from "./ValuatorWorkspace";

const SIGNED_IN_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: {
    id: "user_val_1",
    email: "learner@example.com",
    firstName: "Asha",
    lastName: "Patel",
  },
  signOutAction: async () => undefined,
};

const SIGNED_OUT_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: null,
};

const LOADING_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: true,
  user: null,
};

function renderWorkspace(auth: DiversifiedAuthState = SIGNED_IN_AUTH) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <ValuatorWorkspace />
    </DiversifiedAuthContext.Provider>,
  );
}

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.localStorage.clear();
  fetchSpy = vi.fn(() => Promise.reject(new Error("Unexpected network call in ValuatorWorkspace")));
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ValuatorWorkspace (/learn/beta)", () => {
  it("renders calm loading and sign-in gates without jargon or Studio copy", () => {
    const { container, rerender } = renderWorkspace(LOADING_AUTH);
    expect(screen.getByRole("status")).toHaveTextContent("Loading Valuation Workbench…");
    expect(container.textContent).not.toMatch(/\bstudio\b/i);
    assertNoJargon(container);

    rerender(
      <DiversifiedAuthContext.Provider value={SIGNED_OUT_AUTH}>
        <ValuatorWorkspace />
      </DiversifiedAuthContext.Provider>,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Sign in to open Valuation Workbench" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn%2Fbeta",
    );
    expect(container.textContent).not.toMatch(/\bstudio\b/i);
    assertNoJargon(container);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("opens directly in standard offline mode when auth is disabled (B6)", () => {
    const { container } = renderWorkspace(DISABLED_AUTH_STATE);
    expect(screen.getByRole("heading", { level: 1, name: "Value a business" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sign in to open Valuation Workbench" })).toBeNull();
    assertNoJargon(container);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("toggles between Guided walkthrough and Full workbook model and switches presets with zero network calls", () => {
    const { container } = renderWorkspace();

    // Header links + default guided walkthrough
    const backLink = screen.getByRole("link", { name: "Back to Lessons" });
    expect(backLink).toHaveAttribute("href", "/learn");
    expect(screen.getByText("Valuation Workbench")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Value a business" })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bstudio\b/i);
    assertNoJargon(container);

    // Switch to Full workbook model
    fireEvent.click(screen.getByRole("button", { name: "Full workbook model" }));

    expect(
      screen.getByRole("heading", { level: 1, name: "FCFF Intrinsic Valuator" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guided walkthrough" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset preset defaults" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download valuation CSV" })).toBeInTheDocument();

    // Preset switching updates aria-pressed and intrinsic value
    const presetGroup = screen.getByRole("group", { name: "Valuation starter presets" });
    const almaraiBtn = within(presetGroup).getByRole("button", { name: /Almarai/i });
    const cloudBtn = within(presetGroup).getByRole("button", { name: /Cloud Software/i });
    const matureBtn = within(presetGroup).getByRole("button", { name: /Mature Consumer/i });
    const blankBtn = within(presetGroup).getByRole("button", { name: /Blank Template/i });

    expect(almaraiBtn).toHaveAttribute("aria-pressed", "true");
    const almaraiValue = screen.getByTestId("valuator-intrinsic-value").textContent;
    expect(almaraiValue).toContain("7.19");

    fireEvent.click(cloudBtn);
    expect(cloudBtn).toHaveAttribute("aria-pressed", "true");
    expect(almaraiBtn).toHaveAttribute("aria-pressed", "false");
    const cloudValue = screen.getByTestId("valuator-intrinsic-value").textContent;
    expect(cloudValue).not.toBe(almaraiValue);

    fireEvent.click(matureBtn);
    expect(matureBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(blankBtn);
    expect(blankBtn).toHaveAttribute("aria-pressed", "true");

    expect(container.textContent).not.toMatch(/\bstudio\b/i);
    assertNoJargon(container);

    // Switch back to Guided walkthrough
    fireEvent.click(screen.getByRole("button", { name: "Guided walkthrough" }));
    expect(screen.getByRole("heading", { level: 1, name: "Value a business" })).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("opens ValuationTutorHelp slide-over with local PV-of-$100 table, Valuation link, zero network calls, and zero jargon", () => {
    const { container } = renderWorkspace();

    // Navigate to Step 4 ("Estimate a value") in GuidedValuator
    const stepNav = screen.getByRole("list", { name: "Valuation steps" });
    fireEvent.click(within(stepNav).getByRole("button", { name: "Estimate a value" }));
    expect(screen.getByRole("heading", { level: 2, name: "Estimate a value" })).toBeInTheDocument();

    // Open Valuation guide slide-over
    const guideButton = screen.getByRole("button", { name: "Valuation guide" });
    expect(guideButton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(guideButton);
    expect(guideButton).toHaveAttribute("aria-expanded", "true");

    const dialog = screen.getByRole("dialog", { name: "Valuation guide" });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    // Local PV-of-$100 two-rate comparison table
    const comparison = within(dialog).getByTestId("valuation-two-rate-comparison");
    expect(comparison).toHaveTextContent(
      "Quick two-rate comparison: today's value of $100 arriving later",
    );
    expect(within(comparison).getByRole("columnheader", { name: "At 9%" })).toBeInTheDocument();
    expect(within(comparison).getByRole("columnheader", { name: "At 11%" })).toBeInTheDocument();
    expect(within(comparison).getByRole("rowheader", { name: "Year 1" })).toBeInTheDocument();
    expect(within(comparison).getByRole("rowheader", { name: "Year 3" })).toBeInTheDocument();
    expect(within(comparison).getByRole("rowheader", { name: "Year 5" })).toBeInTheDocument();

    // Changing rate bump updates comparison column and PV figures locally
    const bumpThree = within(comparison).getByRole("button", { name: "+3 pts" });
    fireEvent.click(bumpThree);
    expect(bumpThree).toHaveAttribute("aria-pressed", "true");
    expect(within(comparison).getByRole("columnheader", { name: "At 12%" })).toBeInTheDocument();
    // 100 / 1.12^5 = 56.74
    expect(comparison).toHaveTextContent("$56.74");

    // Interactive topic buttons update local explanation panel
    const growthTopicBtn = within(dialog).getByRole("button", {
      name: "Why WACC must exceed growth",
    });
    fireEvent.click(growthTopicBtn);
    expect(growthTopicBtn).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByTestId("valuation-tutor-fallback")).toHaveTextContent(
      /WACC − lasting growth/i,
    );

    // Course 5 Valuation lessons + WACC lesson links
    expect(
      within(dialog).getByRole("link", { name: /Course 5 Valuation lessons/i }),
    ).toHaveAttribute("href", "/learn?course=valuation");
    expect(within(dialog).getByRole("link", { name: /WACC lesson/i })).toHaveAttribute(
      "href",
      "/learn/session.4_13_hurdle_rates_weights_and_wacc",
    );

    // Zero Studio copy, zero jargon, zero network calls
    expect(container.textContent).not.toMatch(/\bstudio\b/i);
    assertNoJargon(container);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Escape closes the slide-over
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Valuation guide" })).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("labels sensitivity cases accurately, fixes NYU links, and preserves Years 6-10 Sales-to-Capital (S14)", () => {
    renderWorkspace();
    expect(screen.getByText(/Accounting Lesson 1/i)).toBeInTheDocument();
    expect(screen.queryByText(/a few years after the accounting exercise/i)).toBeNull();

    const notesLink = screen.getByRole("link", { name: "read the valuation notes" });
    expect(notesLink).toHaveAttribute(
      "href",
      "https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/dcfval.pdf",
    );
    expect(notesLink).toHaveAttribute("target", "_blank");
    expect(notesLink).toHaveAttribute("rel", "noopener noreferrer");

    const stepNav = screen.getByRole("list", { name: "Valuation steps" });
    fireEvent.click(within(stepNav).getByRole("button", { name: "Estimate a value" }));
    expect(screen.getByRole("rowheader", { name: "Higher discount rate" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Lower discount rate" })).toBeInTheDocument();

    // Full workbook model: changing Years 1–5 Sales-to-Capital does not overwrite Years 6–10
    fireEvent.click(screen.getByRole("button", { name: "Full workbook model" }));
    const s2c1 = screen.getByLabelText("Sales-to-Capital (Years 1–5)") as HTMLInputElement;
    const s2c6 = screen.getByLabelText("Sales-to-Capital (Years 6–10)") as HTMLInputElement;
    fireEvent.change(s2c6, { target: { value: "2.5" } });
    expect(s2c6.value).toBe("2.5");
    fireEvent.change(s2c1, { target: { value: "1.2" } });
    expect(s2c1.value).toBe("1.2");
    expect(s2c6.value).toBe("2.5");
  });
});
