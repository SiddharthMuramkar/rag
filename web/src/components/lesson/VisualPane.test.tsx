import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildConceptMapProps, buildMastery, concept } from "@/components/progress/progressFixtures";
import { PICTURE } from "@/copy/lesson";
import { assertNoJargon } from "@/test/assertNoJargon";
import { BASE_STATE, START_TURN, WACC_MOUNT, turn, withState } from "./lessonFixtures";
import { VisualPane, pickVisualMounts } from "./VisualPane";

const WACC_TITLE = "Assembling the Weighted Average Cost of Capital";

const ON_STEP_TWO = withState({
  progress: { ...BASE_STATE.progress, current_beat_id: "beat.1_02_02_expenses" },
});

const TURN_WITH_PICTURE = turn({
  turn_id: "turn.3",
  turn_index: 3,
  beat_id: "beat.1_02_01_revenue",
  user_action: "continue",
  tutor_turn: { ...START_TURN.tutor_turn, mount: [WACC_MOUNT] },
});

describe("pickVisualMounts", () => {
  it("prefers the latest tutor reply's pictures on the current step with a stable step key", () => {
    const picked = pickVisualMounts(withState({ turns: [START_TURN, TURN_WITH_PICTURE] }));
    expect(picked.mounts).toEqual([WACC_MOUNT]);
    expect(picked.keyPrefix).toBe("step-beat.1_02_01_revenue");
    expect(picked.beatId).toBe("beat.1_02_01_revenue");
  });

  it("keeps the earlier picture from the same step when a follow-up reply has mount: [] (T6)", () => {
    const followUp = turn({
      turn_id: "turn.4",
      turn_index: 4,
      beat_id: "beat.1_02_01_revenue",
      user_action: "message",
      tutor_turn: { ...START_TURN.tutor_turn, mount: [] },
    });
    const picked = pickVisualMounts(withState({ turns: [START_TURN, TURN_WITH_PICTURE, followUp] }));
    expect(picked.mounts).toEqual([WACC_MOUNT]);
    expect(picked.keyPrefix).toBe("step-beat.1_02_01_revenue");
    expect(picked.beatId).toBe("beat.1_02_01_revenue");
  });

  it("falls back to the current step's own pictures when the latest reply has none", () => {
    const picked = pickVisualMounts({ ...ON_STEP_TWO, turns: [TURN_WITH_PICTURE, START_TURN] });
    expect(picked.mounts).toEqual([WACC_MOUNT]);
    expect(picked.keyPrefix).toBe("step-beat.1_02_02_expenses");
  });

  it("is empty when neither the reply nor the step has a picture", () => {
    expect(pickVisualMounts(BASE_STATE).mounts).toEqual([]);
  });

  it("prefers pre-prose pendingMounts received over SSE before the final turn commits", () => {
    const picked = pickVisualMounts(BASE_STATE, [WACC_MOUNT]);
    expect(picked.mounts).toEqual([WACC_MOUNT]);
    expect(picked.beatId).toBe(BASE_STATE.progress.current_beat_id);
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("VisualPane", () => {
  it("shows the plain empty message when there is no picture", () => {
    const { container } = render(<VisualPane state={BASE_STATE} onEventRecorded={vi.fn()} />);
    expect(screen.getByTestId("visual-pane")).toBeInTheDocument();
    expect(screen.getByText(PICTURE.empty)).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("renders the step's picture restored to its saved position", () => {
    const state = {
      ...ON_STEP_TWO,
      progress: { ...ON_STEP_TWO.progress, widget_states: { WaccAssembler: { debt_weight_pct: 35 } } },
    };
    const { container } = render(<VisualPane state={state} onEventRecorded={vi.fn()} />);
    expect(screen.getByRole("region", { name: WACC_TITLE })).toBeInTheDocument();
    expect(screen.getByLabelText("Debt Weight (%)")).toHaveValue("35");
    expect(screen.queryByText(PICTURE.empty)).not.toBeInTheDocument();
    assertNoJargon(container);
  });

  it("renders Sources and Maximize buttons in the top stage bar without floating over the widget (S9)", () => {
    const onOpenSources = vi.fn();
    const onToggleMaximize = vi.fn();
    render(
      <VisualPane
        state={ON_STEP_TWO}
        onEventRecorded={vi.fn()}
        citedCount={2}
        onOpenSources={onOpenSources}
        onToggleMaximize={onToggleMaximize}
      />,
    );
    const sourcesBtn = screen.getByTestId("sources-trigger");
    const maxBtn = screen.getByTestId("stage-maximize-toggle");
    expect(sourcesBtn).toHaveTextContent("Sources (2)");
    expect(sourcesBtn.closest("div")?.parentElement).toBe(maxBtn.parentElement);
    expect(sourcesBtn.closest("div")?.parentElement?.className).not.toContain("absolute");
  });

  it("shows one plain sentence when a picture cannot be drawn", () => {
    const broken = turn({
      turn_id: "turn.4",
      tutor_turn: {
        ...START_TURN.tutor_turn,
        mount: [{ widget: "RetiredChart", props: {}, anchor: "inline", interactive: true, report_events: false }],
      },
    });
    const { container } = render(<VisualPane state={withState({ turns: [broken] })} onEventRecorded={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent(PICTURE.error);
    assertNoJargon(container);
  });

  it("refreshes ConceptMap mounts in lessons against live /api/mastery instead of stale fixture props", async () => {
    const staleConcept = concept(
      "concept.balance_sheet",
      "The balance sheet",
      1,
      "Accounting",
      "solid",
    );
    const liveConcept = concept(
      "concept.balance_sheet",
      "The balance sheet",
      1,
      "Accounting",
      "unseen",
    );
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/bff/api/mastery?current_concept_id=concept.balance_sheet") {
        return Response.json(buildMastery([liveConcept], []));
      }
      return Response.json({ detail: "unexpected" }, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const mapTurn = turn({
      turn_id: "turn.5",
      tutor_turn: {
        ...START_TURN.tutor_turn,
        mount: [
          {
            widget: "ConceptMap",
            props: buildConceptMapProps([staleConcept]) as unknown as Record<string, unknown>,
            anchor: "inline",
            interactive: true,
            report_events: true,
          },
        ],
      },
    });
    const { container } = render(
      <VisualPane state={withState({ turns: [mapTurn] })} onEventRecorded={vi.fn()} />,
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/bff/api/mastery?current_concept_id=concept.balance_sheet",
        expect.any(Object),
      );
    });
    expect(await screen.findByText("Unseen")).toBeInTheDocument();
    assertNoJargon(container);
  });
});
