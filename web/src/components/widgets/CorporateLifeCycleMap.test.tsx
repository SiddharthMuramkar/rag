import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LIFECYCLE_STAGES, type CorporateLifeCycleMapProps } from "@/lib/a2ui/schemas";
import { CorporateLifeCycleMap, FOCUS_LABEL, STAGE_LABEL } from "./CorporateLifeCycleMap";

const props: CorporateLifeCycleMapProps = {
  title: "Where the firm sits in its life cycle",
  activeStages: ["high_growth", "mature_growth"],
  focusDimension: "financing",
  stageInsights: [
    { stage: "mature_growth", headline: "Dividends start", detail: "Payout ratios rise as reinvestment falls.", keyMetric: "Payout 35%" },
    { stage: "startup", headline: "Equity funded", detail: "Venture capital and retained earnings.", keyMetric: "Debt ratio 0%" },
  ],
  sourceChunkIds: ["chunk-lc-4"],
};

describe("CorporateLifeCycleMap", () => {
  it("renders all six stages in lifecycle order", () => {
    const { container } = render(<CorporateLifeCycleMap {...props} />);
    const items = Array.from(container.querySelectorAll("ol > li"));
    expect(items.map((item) => item.textContent)).toEqual(LIFECYCLE_STAGES.map((stage) => STAGE_LABEL[stage]));
  });

  it("highlights only the active stages", () => {
    const { container } = render(<CorporateLifeCycleMap {...props} />);
    const active = Array.from(container.querySelectorAll('li[data-active="true"]')).map((item) => item.textContent);
    expect(active).toEqual(["High growth", "Mature growth"]);
    expect(container.querySelectorAll('li[aria-current="step"]')).toHaveLength(2);
  });

  it("shows the focus dimension and the insight cards", () => {
    const { container } = render(<CorporateLifeCycleMap {...props} />);
    expect(screen.getByText(`Focus: ${FOCUS_LABEL.financing}`)).toBeInTheDocument();
    const cards = Array.from(container.querySelectorAll("article"));
    // Sorted by lifecycle order: startup first, then mature growth.
    expect(cards.map((card) => card.getAttribute("data-stage"))).toEqual(["startup", "mature_growth"]);
    expect(within(cards[1] as HTMLElement).getByText("Dividends start")).toBeInTheDocument();
    expect(within(cards[1] as HTMLElement).getByText("Payout 35%")).toBeInTheDocument();
  });

  it("renders with no active stages and no insights", () => {
    const { container } = render(
      <CorporateLifeCycleMap {...props} activeStages={[]} stageInsights={[]} sourceChunkIds={[]} />,
    );
    expect(container.querySelectorAll('li[data-active="true"]')).toHaveLength(0);
    expect(container.querySelectorAll("article")).toHaveLength(0);
  });
});
