import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { COURSE_TOTALS } from "@/generated/courseOutline";
import { assertNoJargon } from "@/test/assertNoJargon";
import { SampleLesson } from "./SampleLesson";
import { SAMPLE_TAKEAWAY } from "./tvmSampleModel";

const GUEST_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: null,
};

const SIGNED_IN_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: {
    id: "learner-1",
    email: "learner@example.com",
    firstName: "Avery",
    lastName: "Chen",
  },
};

const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderSample(auth: DiversifiedAuthState = GUEST_AUTH) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <SampleLesson />
    </DiversifiedAuthContext.Provider>,
  );
}

function assertCleanChrome(container: HTMLElement) {
  assertNoJargon(container);
  const clone = container.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("[data-course-content]").forEach((node) => node.remove());
  const chromeText = (clone.textContent ?? "").replace(/\s+/g, " ");
  expect(chromeText).not.toMatch(/[$€£¥₹]\s?\d/);
  expect(chromeText).not.toMatch(/\bfree\b/i);
  expect(chromeText).not.toMatch(/\bper\s+(month|year|week)\b|\/\s?(mo|month|yr|year)\b/i);
}

describe("SampleLesson", () => {
  it("renders the real TimeValueLine at 8.5% ($787,362) with zero fetch calls and clean chrome", () => {
    const { container } = renderSample();

    const sample = screen.getByTestId("interactive-sample");
    const widget = sample.querySelector<HTMLElement>('[data-widget="TimeValueLine"]');
    expect(widget).not.toBeNull();
    expect(widget).toHaveTextContent("$787,362");
    expect(widget).toHaveTextContent("$1,200,000");

    expect(screen.getByRole("button", { name: "8.5%" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByTestId("sample-takeaway")).toBeNull();
    const tutorNote = screen.getByTestId("sample-tutor-note");
    expect(tutorNote).toHaveTextContent("$787,362");
    expect(tutorNote).toHaveAttribute("aria-atomic", "true");

    expect(fetchSpy).not.toHaveBeenCalled();
    assertCleanChrome(container);
  });

  it("reveals deterministic feedback & takeaway on prediction and lets the visitor test 15%", () => {
    const { container } = renderSample();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Drops below \$650,000/i,
      }),
    );

    const feedback = screen.getByTestId("prediction-feedback");
    expect(feedback).toHaveTextContent("$787,362");
    expect(feedback).toHaveTextContent("$602,252");
    expect(feedback).toHaveTextContent("-$185,110");
    expect(feedback).toHaveTextContent("$29,662");

    const takeaway = screen.getByTestId("sample-takeaway");
    expect(takeaway).toHaveTextContent(SAMPLE_TAKEAWAY);

    fireEvent.click(screen.getByRole("button", { name: /Test 15% on the chart/i }));

    const widget = container.querySelector<HTMLElement>('[data-widget="TimeValueLine"]');
    expect(widget).toHaveTextContent("$602,252");
    expect(screen.getByRole("button", { name: "15%" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("sample-tutor-note")).toHaveTextContent("$602,252");
    expect(screen.getByText("Showing 15% on the chart")).toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
    assertCleanChrome(container);
  });

  it("restores baseline cash flow and horizon when clicking 'Test 15% on the chart' after editing sliders", () => {
    const { container } = renderSample();
    const widget = container.querySelector<HTMLElement>('[data-widget="TimeValueLine"]')!;

    // Edit cash flow, horizon, and even rate to 15% so chart diverges from the $120k / 10-year example
    fireEvent.change(screen.getByLabelText("Annual Expected Cash Flow"), {
      target: { value: "150000" },
    });
    fireEvent.change(screen.getByLabelText("Time Horizon (Years)"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "15%" }));

    fireEvent.click(screen.getByRole("button", { name: /Drops below \$650,000/i }));

    // Must not falsely claim we are showing the $602,252 example while cash flow/horizon differ
    expect(screen.queryByText("Showing 15% on the chart")).toBeNull();
    const compareBtn = screen.getByRole("button", { name: /Test 15% on the chart/i });
    compareBtn.focus();
    fireEvent.click(compareBtn);

    // Button stays mounted and retains keyboard focus when switching to "Showing 15% on the chart"
    expect(document.activeElement).toBe(compareBtn);
    expect(compareBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Discount Rate (%)")).toHaveValue("15");
    expect(screen.getByLabelText("Time Horizon (Years)")).toHaveValue("10");
    expect(screen.getByLabelText("Annual Expected Cash Flow")).toHaveValue("120000");
    expect(widget).toHaveTextContent("$602,252");
    expect(widget).toHaveTextContent("$1,200,000");
    expect(screen.getByTestId("sample-tutor-note")).toHaveTextContent("$602,252");
    expect(screen.getByText("Showing 15% on the chart")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("handles preset -> slider drag -> same preset re-select -> reset cleanly", () => {
    const { container } = renderSample();
    const widget = container.querySelector<HTMLElement>('[data-widget="TimeValueLine"]')!;
    const preset15 = screen.getByRole("button", { name: "15%" });
    const rateSlider = screen.getByLabelText("Discount Rate (%)");

    // 1. Tap 15% preset -> $602,252 & feedback update
    fireEvent.click(preset15);
    expect(widget).toHaveTextContent("$602,252");
    expect(screen.getByTestId("sample-tutor-note")).toHaveTextContent("$602,252");
    expect(preset15).toHaveAttribute("aria-pressed", "true");
    expect(rateSlider).toHaveValue("15");

    // 2. Drag Discount Rate slider to 10% -> PV ($737,348) & feedback update
    fireEvent.change(rateSlider, { target: { value: "10" } });
    expect(widget).toHaveTextContent("$737,348");
    expect(screen.getByTestId("sample-tutor-note")).toHaveTextContent("$737,348");
    expect(preset15).toHaveAttribute("aria-pressed", "false");

    // 3. Tap 15% preset AGAIN -> reliably snaps back to $602,252 & feedback updates
    fireEvent.click(preset15);
    expect(widget).toHaveTextContent("$602,252");
    expect(screen.getByTestId("sample-tutor-note")).toHaveTextContent("$602,252");
    expect(preset15).toHaveAttribute("aria-pressed", "true");
    expect(rateSlider).toHaveValue("15");

    // 4. Focus & click Reset -> restores $787,362, initial state, and moves focus off disabled Reset
    const resetBtn = screen.getByRole("button", { name: "Reset" });
    resetBtn.focus();
    fireEvent.click(resetBtn);
    expect(widget).toHaveTextContent("$787,362");
    expect(screen.getByTestId("sample-tutor-note")).toHaveTextContent("$787,362");
    expect(screen.getByRole("button", { name: "8.5%" })).toHaveAttribute("aria-pressed", "true");
    expect(preset15).toHaveAttribute("aria-pressed", "false");
    expect(rateSlider).toHaveValue("8.5");
    expect(screen.queryByTestId("sample-takeaway")).toBeNull();
    expect(resetBtn).toBeDisabled();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /Drops below \$650,000/i }),
    );

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("syncs dragging the Discount Rate slider to 0 with $1,200,000 and the 0% preset", () => {
    const { container } = renderSample();
    const widget = container.querySelector<HTMLElement>('[data-widget="TimeValueLine"]')!;
    const rateSlider = screen.getByLabelText("Discount Rate (%)");

    fireEvent.change(rateSlider, { target: { value: "0" } });

    expect(widget).toHaveTextContent("$1,200,000");
    expect(screen.getByRole("button", { name: "0%" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("sample-tutor-note")).toHaveTextContent("$1,200,000");
    expect(screen.getByTestId("sample-takeaway")).toHaveTextContent(SAMPLE_TAKEAWAY);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("toggles 'Put more simply' and restores all controls on Reset", () => {
    const { container } = renderSample();
    const tutorNote = screen.getByTestId("sample-tutor-note");
    const simplerBtn = screen.getByRole("button", { name: "Put more simply" });

    const standardText = tutorNote.textContent;
    expect(simplerBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(simplerBtn);
    expect(simplerBtn).toHaveAttribute("aria-pressed", "true");
    expect(tutorNote.textContent).not.toBe(standardText);
    expect(tutorNote).toHaveTextContent("$787,362");

    // Also answer a prediction and move horizon & cash flow sliders before resetting
    fireEvent.click(screen.getByRole("button", { name: /Rises above \$900,000/i }));
    fireEvent.change(screen.getByLabelText("Time Horizon (Years)"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Annual Expected Cash Flow"), {
      target: { value: "150000" },
    });
    expect(screen.getByLabelText("Time Horizon (Years)")).toHaveValue("12");
    expect(screen.getByLabelText("Annual Expected Cash Flow")).toHaveValue("150000");

    assertCleanChrome(container);

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(simplerBtn).toHaveAttribute("aria-pressed", "false");
    expect(tutorNote.textContent).toBe(standardText);
    expect(screen.queryByTestId("prediction-feedback")).toBeNull();
    expect(screen.getByLabelText("Time Horizon (Years)")).toHaveValue("10");
    expect(screen.getByLabelText("Annual Expected Cash Flow")).toHaveValue("120000");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renders auth-aware CTAs for guest vs signed-in visitors and >=44px controls", () => {
    const guestRender = renderSample(GUEST_AUTH);
    const signInLink = screen.getByRole("link", { name: /Sign in to start Class 1/i });
    expect(signInLink).toHaveAttribute("href", "/login?returnTo=%2Flearn");
    const browseGuest = screen.getByRole("link", {
      name: `Browse all ${COURSE_TOTALS.lessons} lessons`,
    });
    expect(browseGuest).toHaveAttribute("href", "/lessons");

    // Every sample control & CTA outside the embedded TimeValueLine uses >=44px min-height.
    const sampleRoot = screen.getByTestId("interactive-sample");
    const widget = sampleRoot.querySelector('[data-widget="TimeValueLine"]');
    for (const control of within(sampleRoot).getAllByRole("button")) {
      if (widget?.contains(control)) continue;
      expect(control.className).toContain("min-h-[44px]");
    }
    for (const link of within(sampleRoot).getAllByRole("link")) {
      if (widget?.contains(link)) continue;
      expect(link.className).toContain("min-h-[44px]");
    }

    guestRender.unmount();

    renderSample(SIGNED_IN_AUTH);
    const continueLink = screen.getByRole("link", { name: /Continue learning/i });
    expect(continueLink).toHaveAttribute("href", "/learn");
    expect(screen.queryByRole("link", { name: /Sign in to start Class 1/i })).toBeNull();
    expect(
      screen.getByRole("link", { name: `Browse all ${COURSE_TOTALS.lessons} lessons` }),
    ).toHaveAttribute("href", "/lessons");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
