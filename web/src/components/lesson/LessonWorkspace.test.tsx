import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type { ConceptCardResponse, LessonState } from "@/generated/api";
import { LessonWorkspace } from "./LessonWorkspace";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

const BASE_STATE: LessonState = {
  session: {
    session_id: "session.1_1_three_statements",
    module_id: "mod.1_1_three_statements",
    track_id: "track.1_accounting",
    title: "Reading the Three Statements",
    summary: "Trace one company across income, balance sheet, and cash flows.",
    order: 1,
    objective_ids: ["obj.1_1_three_statements"],
    callbacks: [],
    lesson_id: "lesson.1_1_three_statements",
    is_capstone: false,
    has_test: true,
  },
  lesson: {
    lesson_id: "lesson.1_1_three_statements",
    session_id: "session.1_1_three_statements",
    beats: [
      {
        beat_id: "beat.1_1_01_income_statement",
        session_id: "session.1_1_three_statements",
        title: "What the Income Statement Answers",
        order: 1,
        concept_id: "concept.income_statement",
        paragraphs: [
          {
            text: "Shows revenues earned and costs incurred over a period.",
            terms: ["concept.income_statement"],
            source_refs: [],
          },
        ],
        widgets: [],
        check: {
          prompt: "What time frame does an income statement measure?",
          concept_id: "concept.income_statement",
          expected_idea: "It measures revenues and expenses over a period of time.",
          choices: [
            "Revenues and expenses over a period of time.",
            "Cash sitting in the bank on one exact afternoon.",
          ],
        },
      },
      {
        beat_id: "beat.1_1_02_balance_sheet",
        session_id: "session.1_1_three_statements",
        title: "What the Balance Sheet Snapshots",
        order: 2,
        concept_id: "concept.balance_sheet",
        paragraphs: [
          {
            text: "A point-in-time snapshot of assets, liabilities, and equity.",
            terms: ["concept.balance_sheet"],
            source_refs: [],
          },
        ],
        widgets: [],
        check: null,
      },
    ],
  },
  progress: {
    user_id: "offline-learner",
    session_id: "session.1_1_three_statements",
    current_beat_id: "beat.1_1_01_income_statement",
    completed_beat_ids: [],
    widget_states: {},
    updated_at: "2026-12-16T08:00:00Z",
  },
  turns: [
    {
      turn_id: "turn.1",
      session_id: "session.1_1_three_statements",
      beat_id: "beat.1_1_01_income_statement",
      turn_index: 1,
      user_action: "start",
      user_message: "",
      tutor_turn: {
        say: [
          {
            text: "An income statement shows what the business earned and spent over a full year.",
            terms: ["concept.income_statement"],
            source_refs: [],
          },
        ],
        mount: [],
        check: {
          prompt: "What time frame does an income statement measure?",
          concept_id: "concept.income_statement",
          expected_idea: "It measures revenues and expenses over a period of time.",
          choices: [
            "Revenues and expenses over a period of time.",
            "Cash sitting in the bank on one exact afternoon.",
          ],
        },
        advance: false,
        cited: [
          {
            chunk_id: "chunk.t1_inc",
            source_id: "src.accounting_101",
            source_kind: "slide",
            locator: "Accounting 101 · Slide 6",
            title: "Slide · Accounting 101 · Slide 6",
          },
        ],
      },
      remediation_path_id: null,
      model_call_id: "mcall.1",
      created_at: "2026-12-16T08:00:00Z",
    },
  ],
  active_remediation: null,
  remediation_history: [],
  mastery: {},
  callbacks: [],
  resurfaced_callbacks: [],
  has_test: true,
  session_completed: false,
  next_session_id: "session.1_2_next",
  next_session_title: "Next Accounting Session",
  ready_for_assessment: false,
  readiness_message: "2 beats remaining in this session (re-enter any beat anytime).",
};

const CONFUSED_STATE: LessonState = {
  ...BASE_STATE,
  active_remediation: {
    path_id: "rem.abc123",
    user_id: "offline-learner",
    session_id: "session.1_1_three_statements",
    target_concept_id: "concept.income_statement",
    frontier_concept_id: "concept.income_statement",
    steps: [
      {
        concept_id: "concept.income_statement",
        beat_id: "beat.1_1_01_income_statement",
        widget_used: "StatementExplorer",
        demonstrated: false,
      },
    ],
    reassembled: false,
    created_at: "2026-12-16T08:01:00Z",
  },
  readiness_message: "Working through a prerequisite detour first — finish reassembly before heading to the test.",
  turns: [
    ...BASE_STATE.turns,
    {
      ...BASE_STATE.turns[0],
      turn_id: "turn.2",
      turn_index: 2,
      user_action: "confused",
      user_message: "I don't get this — walk me back.",
      tutor_turn: {
        ...BASE_STATE.turns[0].tutor_turn,
        say: [
          {
            text: "Let's step back and isolate one single idea before putting it back together.",
            terms: ["concept.income_statement"],
            source_refs: [],
          },
        ],
      },
    },
  ],
};

const CONCEPT_CARD: ConceptCardResponse = {
  concept: {
    concept_id: "concept.income_statement",
    name: "Income Statement",
    plain_definition: "Scorecard of revenues earned and expenses incurred over a time period.",
    track_id: "track.1_accounting",
    difficulty: 1,
    abbreviations: ["P&L"],
    introduced_in_session_id: "session.1_1_three_statements",
  },
  mastery: {
    user_id: "offline-learner",
    concept_id: "concept.income_statement",
    level: "introduced",
    confidence: 0.3,
    evidence_count: 1,
    last_seen: "2026-12-16T08:00:00Z",
    decay_due_at: null,
  },
  prerequisites: [],
  dependents: [],
  introduced_in_session_title: "Reading the Three Statements",
};

function renderWorkspace(
  sessionId = "session.1_1_three_statements",
  initialBeatId: string | null = null,
) {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <LessonWorkspace sessionId={sessionId} initialBeatId={initialBeatId} />
    </DiversifiedAuthContext.Provider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  pushMock.mockReset();
});

describe("LessonWorkspace (/learn/:sessionId)", () => {
  it("starts a session, opens the Concept Drawer, and activates prerequisite detour on confusion", async () => {
    const turnBodies: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/start")) {
        return new Response(JSON.stringify(BASE_STATE), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/turn")) {
        if (typeof init?.body === "string") {
          turnBodies.push(JSON.parse(init.body));
        }
        return new Response(JSON.stringify(CONFUSED_STATE), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/api/curriculum/concepts/")) {
        return new Response(JSON.stringify(CONCEPT_CARD), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    renderWorkspace();

    expect(await screen.findByText("Reading the Three Statements")).toBeInTheDocument();
    expect(screen.getByText("What the Income Statement Answers")).toBeInTheDocument();
    expect(screen.getByText(/Accounting 101 · Slide 6/)).toBeInTheDocument();

    // Open Concept Drawer via clickable concept pill
    fireEvent.click(screen.getByRole("button", { name: "income statement" }));
    expect(
      await screen.findByText(/Scorecard of revenues earned and expenses incurred/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // Trigger adaptive decomposition via "I don't get this"
    fireEvent.click(screen.getAllByRole("button", { name: /^I don't get this$/i })[0]);
    await waitFor(() => {
      expect(screen.getByText("Prerequisite detour")).toBeInTheDocument();
    });
    expect(screen.getByText(/isolate one single idea/i)).toBeInTheDocument();

    // Submit a check choice, a free-form message, and a beat-rail jump
    fireEvent.click(
      screen.getByRole("button", { name: /Revenues and expenses over a period of time/i }),
    );
    await waitFor(() => {
      expect(turnBodies.length).toBeGreaterThanOrEqual(2);
    });

    const input = screen.getByLabelText("Ask a question or answer the check");
    fireEvent.change(input, { target: { value: "Why does depreciation stay non-cash?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => {
      expect(turnBodies.length).toBeGreaterThanOrEqual(3);
    });

    fireEvent.click(screen.getByRole("button", { name: /What the Balance Sheet Snapshots/i }));
    await waitFor(() => {
      expect(turnBodies).toContainEqual({
        action: "jump_beat",
        beat_id: "beat.1_1_02_balance_sheet",
      });
    });
  });

  it("renders a clear locked notice when a locked session returns HTTP 403", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          detail: {
            error: "session_locked",
            session_id: "session.3_3_wacc",
            locked_reason: "Complete 'Previous Session' to unlock.",
            missing_prerequisites: ["concept.cost_of_equity"],
          },
        }),
        { status: 403, headers: { "content-type": "application/json" } },
      ),
    );

    renderWorkspace("session.3_3_wacc");

    expect(await screen.findByRole("alert")).toHaveTextContent(/Session locked/i);
    expect(screen.getByText(/Complete 'Previous Session' to unlock\./i)).toBeInTheDocument();
  });

  it("renders complete-lesson CTA instead of test button on exercise-only sessions (has_test=false)", async () => {
    const nonTestState: LessonState = {
      ...BASE_STATE,
      session: { ...BASE_STATE.session, has_test: false },
      has_test: false,
      session_completed: false,
      next_session_id: "session.1_01_overview",
      next_session_title: "1. Financial Statements: An Overview",
      readiness_message: "Complete the in-lesson exercises when ready to unlock the next class.",
    };
    const completedState: LessonState = {
      ...nonTestState,
      session_completed: true,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/start")) {
        return new Response(JSON.stringify(nonTestState), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/complete")) {
        return new Response(JSON.stringify(completedState), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    renderWorkspace();

    expect(await screen.findByText(/Exercise-only session/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Take session assessment|Try assessment now/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Complete lesson & unlock next/i }));
    expect(await screen.findByText("Lesson completed")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Next lesson: 1\. Financial Statements: An Overview/i }),
    ).toHaveAttribute("href", "/learn/session.1_01_overview");
  });

  it("jumps directly to initialBeatId from remediation links and launches frozen assessment on click", async () => {
    const turnBodies: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/start")) {
        return new Response(
          JSON.stringify({ ...BASE_STATE, ready_for_assessment: true }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.endsWith("/turn")) {
        if (typeof init?.body === "string") turnBodies.push(JSON.parse(init.body));
        return new Response(
          JSON.stringify({
            ...BASE_STATE,
            ready_for_assessment: true,
            progress: { ...BASE_STATE.progress, current_beat_id: "beat.1_1_02_balance_sheet" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.endsWith("/api/assessment/create")) {
        return new Response(
          JSON.stringify({ assessment_id: "asmt.test123" }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("Not found", { status: 404 });
    });

    renderWorkspace("session.1_1_three_statements", "beat.1_1_02_balance_sheet");

    await waitFor(() => {
      expect(turnBodies).toContainEqual({
        action: "jump_beat",
        beat_id: "beat.1_1_02_balance_sheet",
      });
    });

    fireEvent.click(await screen.findByRole("button", { name: /Take session assessment/i }));
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/test/asmt.test123");
    });
  });

  it("renders resurfaced decayed callback pills and opens the Concept Drawer on click", async () => {
    const resurfacedState: LessonState = {
      ...BASE_STATE,
      resurfaced_callbacks: [
        {
          concept_id: "concept.balance_sheet",
          name: "Balance Sheet",
          plain_definition: "Point-in-time snapshot of assets, liabilities, and equity.",
          track_id: "track.1_accounting",
          difficulty: 1,
          abbreviations: [],
          introduced_in_session_id: "session.1_1_three_statements",
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/start")) {
        return new Response(JSON.stringify(resurfacedState), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/api/curriculum/concepts/concept.balance_sheet")) {
        return new Response(JSON.stringify(CONCEPT_CARD), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    renderWorkspace();
    expect(await screen.findByText(/Refresh from earlier:/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Balance Sheet" }));
    expect(
      await screen.findByText(/Scorecard of revenues earned and expenses incurred/i),
    ).toBeInTheDocument();
  });
});
