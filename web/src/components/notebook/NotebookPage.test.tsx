import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as notebookPageModule from "@/app/notebook/page";
import { NOTEBOOK } from "@/copy/notebook";
import type {
  FormulaRecallPrompt,
  FormulaRecallResult,
  FormulaVaultResponse,
  IdeaToRefresh,
  MasteryOverviewResponse,
} from "@/generated/api";
import type { DecisionBrief } from "@/generated/domain";
import type { Scene } from "@/generated/lesson-steps";
import type {
  SavedWidget,
  SavedWidgetListResponse,
  SavedWidgetSummary,
} from "@/generated/saved-widgets";
import { JOURNEY_HREF, NOTEBOOK_HREF, VALUE_HREF } from "@/lib/curriculum/courseCatalog";
import { forgetProgress } from "@/lib/keptProgress";
import { stepHref } from "@/lib/links";
import { assertNoJargon } from "@/test/assertNoJargon";
import { answerFor, firstLessons, lessonAt } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import { NotebookPage } from "./NotebookPage";
import { savedWidgetDraftKey } from "./SavedWidgetDetail";

let mockSearchParams = new URLSearchParams();
const routerReplace = vi.fn((href: string) => {
  const url = new URL(href, "http://localhost");
  mockSearchParams = new URLSearchParams(url.search);
});
const routerRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: routerReplace, refresh: routerRefresh }),
  useSearchParams: () => mockSearchParams,
}));

const SAMPLE_SCENE: Scene = {
  title: "Operating Leverage Check",
  controls: [
    {
      type: "slider",
      id: "rev",
      label: "Revenue",
      min: 100,
      max: 300,
      step: 10,
      start: 200,
      fmt: "$",
      stops: null,
    },
  ],
  values: [
    { id: "cost", formula: "120" },
    { id: "profit", formula: "rev - cost" },
  ],
  view: {
    kind: "receipt",
    heading: "Profit Summary",
    fmt: "$",
    lines: [
      { label: "Revenue", value: "rev", role: "plus", term: null },
      { label: "Fixed costs", value: "cost", role: "minus", term: null },
      { label: "Operating profit", value: "profit", role: "total", term: null },
    ],
  },
  say: [{ when: null, text: "Higher revenue lifts profit dollar for dollar above fixed costs." }],
  task: null,
};

function makeWidget(overrides: Partial<SavedWidget> = {}): SavedWidget {
  return {
    saved_widget_id: "sw.alpha001",
    learner_id: "learner_1",
    source_kind: "lesson_widget",
    lesson_id: lessonAt(1),
    step_index: 2,
    turn_id: null,
    title: "Income Statement Leverage",
    view_kind: "receipt",
    widget_spec: SAMPLE_SCENE,
    control_positions: { rev: 200 },
    computed_outputs: {
      takeaway: "Higher revenue lifts profit dollar for dollar above fixed costs.",
      metrics: [{ label: "Operating profit", formatted: "$80", raw: 80, tone: "green" }],
    },
    note: "Watch how fixed costs create operating leverage.",
    created_at: "2026-03-01T12:00:00Z",
    updated_at: "2026-03-01T12:00:00Z",
    ...overrides,
  };
}

function toSummary(widget: SavedWidget): SavedWidgetSummary {
  return {
    saved_widget_id: widget.saved_widget_id,
    source_kind: widget.source_kind,
    lesson_id: widget.lesson_id,
    step_index: widget.step_index,
    turn_id: widget.turn_id,
    title: widget.title,
    view_kind: widget.view_kind,
    computed_outputs: widget.computed_outputs,
    note: widget.note,
    created_at: widget.created_at,
    updated_at: widget.updated_at,
  };
}

function makeBrief(): DecisionBrief {
  return {
    brief_id: "brief.cost_1_1",
    user_id: "learner_1",
    lab_id: "lab.1_1",
    class_number: 1,
    ticker: "COST",
    peer_ticker: "CMG",
    verdict: {
      primary_call: "Cash-Backed",
      secondary_call: null,
      is_baseline_snapshot: false,
    },
    evidence_pills: [],
    falsifier: "Cash flow falls behind profit.",
    trap_outcomes: [],
    revision_count: 0,
    created_at: "2026-03-01T10:00:00Z",
    updated_at: "2026-03-01T10:00:00Z",
  };
}

interface NotebookBackendOptions {
  widgets?: SavedWidget[];
  nextOffset?: number | null;
  moreWidgets?: SavedWidget[];
  dueIdeas?: IdeaToRefresh[];
  briefs?: DecisionBrief[];
  hasLegacyHistory?: boolean;
  finishedCount?: number;
  begun?: Record<string, 1 | 2 | 3>;
  patchStatus?: number;
  deleteStatus?: number;
  vaultResponse?: FormulaVaultResponse;
  recallPrompt?: FormulaRecallPrompt;
  recallResult?: FormulaRecallResult;
}

function installNotebookBackend(options: NotebookBackendOptions = {}) {
  const widgetMap = new Map<string, SavedWidget>(
    (options.widgets ?? []).map((w) => [w.saved_widget_id, w]),
  );
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  let dueIdeas = options.dueIdeas ?? [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace("/api/bff", "");
      const method = init?.method ?? "GET";
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body: parsedBody });

      if (path === "/api/curriculum") {
        return Response.json(
          answerFor({
            finished: firstLessons(options.finishedCount ?? 2),
            begun: options.begun ?? {},
          }),
        );
      }

      if (path === "/api/mastery") {
        return Response.json({
          evaluated_at: "2026-03-10T12:00:00Z",
          due_for_refresh: dueIdeas,
        } satisfies MasteryOverviewResponse);
      }

      if (path === "/api/labs/briefs") {
        return Response.json({ briefs: options.briefs ?? [] });
      }

      if (path.startsWith("/api/course/history")) {
        return Response.json({
          lessons: [
            {
              lesson_id: "acc-01",
              title: "Balance sheets",
              started: options.hasLegacyHistory ?? false,
              finished: false,
              mastered: false,
              attempts: 0,
              best_score: 0,
              last_score: null,
            },
          ],
          attempts: [],
          next_offset: null,
        });
      }

      if (path.startsWith("/api/saved-widgets?")) {
        const params = new URLSearchParams(path.split("?")[1] ?? "");
        const offset = Number(params.get("offset") ?? "0");
        const sourceKind = params.get("source_kind");
        if (offset > 0 && options.moreWidgets) {
          return Response.json({
            items: options.moreWidgets.map(toSummary),
            total: widgetMap.size + options.moreWidgets.length,
            next_offset: null,
          } satisfies SavedWidgetListResponse);
        }
        const filtered = Array.from(widgetMap.values()).filter((w) =>
          sourceKind ? w.source_kind === sourceKind : true,
        );
        return Response.json({
          items: filtered.map(toSummary),
          total: filtered.length,
          next_offset: options.nextOffset ?? null,
        } satisfies SavedWidgetListResponse);
      }

      const copyMatch = path.match(/^\/api\/saved-widgets\/([^/]+)\/copy$/);
      if (copyMatch && method === "POST") {
        const orig = widgetMap.get(decodeURIComponent(copyMatch[1]!));
        if (!orig) return Response.json({ detail: "not found" }, { status: 404 });
        const copy: SavedWidget = {
          ...orig,
          saved_widget_id: "sw.copy002",
          title: parsedBody?.title ?? `${orig.title} (copy)`,
          note: parsedBody?.note ?? null,
          control_positions: parsedBody?.control_positions ?? orig.control_positions,
        };
        widgetMap.set(copy.saved_widget_id, copy);
        return Response.json({ widget: copy, deduped: false });
      }

      const widgetMatch = path.match(/^\/api\/saved-widgets\/([^/?]+)$/);
      if (widgetMatch) {
        const id = decodeURIComponent(widgetMatch[1]!);
        if (method === "GET") {
          const found = widgetMap.get(id);
          return found
            ? Response.json(found)
            : Response.json({ detail: "not found" }, { status: 404 });
        }
        if (method === "PATCH") {
          if (options.patchStatus && options.patchStatus >= 400) {
            return Response.json({ detail: "error" }, { status: options.patchStatus });
          }
          const existing = widgetMap.get(id);
          if (!existing) return Response.json({ detail: "not found" }, { status: 404 });
          const updated: SavedWidget = {
            ...existing,
            title: parsedBody?.title ?? existing.title,
            note: parsedBody?.clear_note ? null : (parsedBody?.note ?? existing.note),
            control_positions: parsedBody?.control_positions ?? existing.control_positions,
          };
          widgetMap.set(id, updated);
          return Response.json(updated);
        }
        if (method === "DELETE") {
          if (options.deleteStatus === 404) {
            return Response.json({ detail: "not found" }, { status: 404 });
          }
          widgetMap.delete(id);
          return Response.json({ deleted: true, saved_widget_id: id });
        }
      }

      if (path === "/api/vault/formulas") {
        return Response.json(
          options.vaultResponse ?? {
            evaluated_at: "2026-03-10T12:00:00Z",
            due_count: 0,
            unlocked_count: 0,
            items: [],
          },
        );
      }

      if (path.includes("/recall/submit") && method === "POST") {
        dueIdeas = dueIdeas.filter((i) => i.action_kind !== "formula_recall");
        return Response.json(
          options.recallResult ?? {
            passed: true,
            revealed_first: false,
            feedback: "Well remembered.",
            misconception_tag: null,
            resolved_misconception: false,
            next_review_stage: 2,
            next_due_at: "2026-03-12T12:00:00Z",
            recall_cycle: 2,
          },
        );
      }

      if (path.includes("/recall") && method === "GET") {
        return Response.json(
          options.recallPrompt ?? {
            formula_id: "formula.wacc",
            recall_cycle: 1,
            stage: "cloze",
            prompt_id: "p1",
            prompt_text: "Pick the after-tax cost of debt.",
            formula_frame: "WACC = E/(D+E) × Ke + D/(D+E) × [___]",
            choices: [
              { id: "c1", label: "Kd × (1 − t)" },
              { id: "c2", label: "Pre-Tax Kd" },
            ],
            tiles: [],
            slot_count: 0,
            segments: [],
            fix_choices: [],
            transfer_scene: null,
            ticker: "DIS",
            fiscal_period: "Nov 2013",
          },
        );
      }

      if (path.match(/^\/api\/classroom\/.+\/progress$/) && method === "PUT") {
        dueIdeas = dueIdeas.filter((i) => i.action_kind !== "step_check");
        return Response.json({ ok: true });
      }

      return Response.json({});
    }),
  );

  return { calls, setPatchStatus: (status?: number) => (options.patchStatus = status) };
}

beforeEach(() => {
  mockSearchParams = new URLSearchParams();
  routerReplace.mockClear();
  routerRefresh.mockClear();
  window.localStorage.clear();
  window.sessionStorage.clear();
  forgetProgress();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("/notebook page module (Next.js 16 cacheComponents contract)", () => {
  it("exports ONLY default and metadata with zero runtime or dynamic exports", () => {
    expect(Object.keys(notebookPageModule).sort()).toEqual(["default", "metadata"]);
    expect(notebookPageModule.metadata).toMatchObject({
      title: "Notebook · Diversified",
      robots: { index: false, follow: false },
    });
  });
});

describe("NotebookPage shell and WAI-ARIA 3-tab navigation", () => {
  it("renders strictly 3-item LearnerHeader, calm header, WAI-ARIA tabs with keyboard support, and zero KPI cards/progress bars/counters", async () => {
    installNotebookBackend({ widgets: [] });
    const { container, rerender } = renderSignedIn(<NotebookPage />);

    // Strictly 3-item top nav with Notebook active
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      JOURNEY_HREF,
      NOTEBOOK_HREF,
      VALUE_HREF,
    ]);
    expect(within(nav).getByRole("link", { current: "page" })).toHaveTextContent("Notebook");

    // Calm h1 + 1-line subtitle, zero progressbars
    expect(screen.getByRole("heading", { level: 1, name: "Notebook" })).toBeInTheDocument();
    expect(screen.getByText(NOTEBOOK.subtitle)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();

    // WAI-ARIA tablist with canonical aria-labels, compact phone labels, min-h-[44px], and zero numeric badges
    const tablist = screen.getByRole("tablist", { name: NOTEBOOK.tabsLabel });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    expect(tabs.map((t) => t.getAttribute("aria-label"))).toEqual([
      "Saved Widgets",
      "Formula Vault",
      "Worth Another Look",
    ]);
    for (const tab of tabs) {
      expect(tab).toHaveClass("min-h-[44px]");
      expect(tab.textContent).not.toMatch(/\d/);
    }
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).toHaveTextContent("Widgets");
    expect(tabs[1]).toHaveTextContent("Formulas");
    expect(tabs[2]).toHaveTextContent("Review");

    // Keyboard navigation: ArrowRight -> formulas, End -> review, ArrowRight wraps -> widgets, ArrowLeft wraps -> review, Home -> widgets
    fireEvent.keyDown(tabs[0]!, { key: "ArrowRight" });
    expect(routerReplace).toHaveBeenLastCalledWith("/notebook?tab=formulas", { scroll: false });
    rerender(<NotebookPage />);
    expect(screen.getByRole("tab", { name: "Formula Vault" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    fireEvent.keyDown(screen.getByRole("tab", { name: "Formula Vault" }), { key: "End" });
    expect(routerReplace).toHaveBeenLastCalledWith("/notebook?tab=review", { scroll: false });
    rerender(<NotebookPage />);
    expect(screen.getByRole("tab", { name: "Worth Another Look" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    fireEvent.keyDown(screen.getByRole("tab", { name: "Worth Another Look" }), {
      key: "ArrowRight",
    });
    expect(routerReplace).toHaveBeenLastCalledWith("/notebook", { scroll: false });

    fireEvent.keyDown(screen.getByRole("tab", { name: "Saved Widgets" }), { key: "ArrowLeft" });
    expect(routerReplace).toHaveBeenLastCalledWith("/notebook?tab=review", { scroll: false });

    fireEvent.keyDown(screen.getByRole("tab", { name: "Worth Another Look" }), { key: "Home" });
    expect(routerReplace).toHaveBeenLastCalledWith("/notebook", { scroll: false });

    await screen.findByTestId("saved-widgets-empty");
    assertNoJargon(container);
  });
});

describe("Notebook Tab 1 — Saved Widgets list, detail editor, copy, remove, and 401 draft recovery", () => {
  it("hides filters for 1 widget, shows source & course filters + Show more pagination for >= 2 widgets", async () => {
    const firstWidget = makeWidget();
    const secondWidget = makeWidget({
      saved_widget_id: "sw.beta002",
      source_kind: "breakdown_widget",
      title: "Cash Conversion Breakdown",
    });
    const thirdWidget = makeWidget({
      saved_widget_id: "sw.gamma003",
      title: "Margin Sensitivity",
    });

    // 1 widget -> no filter strip
    installNotebookBackend({ widgets: [firstWidget] });
    const single = renderSignedIn(<NotebookPage />);
    await screen.findByTestId("saved-widgets-list");
    expect(screen.queryByTestId("saved-widgets-filters")).toBeNull();
    single.unmount();

    // 2 widgets + nextOffset=50 -> filter strip + Show more
    const backend = installNotebookBackend({
      widgets: [firstWidget, secondWidget],
      nextOffset: 50,
      moreWidgets: [thirdWidget],
    });
    const { container } = renderSignedIn(<NotebookPage />);
    await screen.findByTestId("saved-widgets-filters");
    expect(screen.getAllByTestId("saved-widget-row")).toHaveLength(2);

    // Show more loads page 2
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.showMore }));
    await waitFor(() => expect(screen.getAllByTestId("saved-widget-row")).toHaveLength(3));
    expect(backend.calls.some((c) => c.path.includes("offset=50"))).toBe(true);

    // Filter by Breakdowns + Course select
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.sourceBreakdowns }));
    await waitFor(() =>
      expect(backend.calls.some((c) => c.path.includes("source_kind=breakdown_widget"))).toBe(true),
    );
    fireEvent.change(screen.getByRole("combobox", { name: NOTEBOOK.widgets.courseFilterLabel }), {
      target: { value: "track.1_accounting" },
    });
    await waitFor(() =>
      expect(backend.calls.some((c) => c.path.includes("track_id=track.1_accounting"))).toBe(true),
    );
    assertNoJargon(container);
  });

  it("opens detail mode with ONE bare SceneView, zero redundant metrics strip, saves edits, copies, resets, and deletes (including 404)", async () => {
    const widget = makeWidget();
    const backend = installNotebookBackend({ widgets: [widget] });
    mockSearchParams = new URLSearchParams("open=sw.alpha001");

    const { container } = renderSignedIn(<NotebookPage />);
    const detail = await screen.findByTestId("saved-widget-detail");

    // Strictly ONE live SceneView figure and ZERO redundant metrics strip
    expect(within(detail).getAllByRole("figure")).toHaveLength(1);
    expect(within(detail).getByRole("link", { name: NOTEBOOK.widgets.openInLesson })).toHaveAttribute(
      "href",
      stepHref(widget.lesson_id, widget.step_index),
    );

    const titleInput = screen.getByLabelText(NOTEBOOK.widgets.titleLabel);
    const noteInput = screen.getByLabelText(NOTEBOOK.widgets.noteLabel);
    expect(titleInput).toHaveAttribute("maxLength", "96");
    expect(noteInput).toHaveAttribute("maxLength", "500");
    expect(noteInput).toHaveAttribute("rows", "3");

    // Edit title, note, and slider -> Save changes sends PATCH
    fireEvent.change(titleInput, { target: { value: "Updated Operating Leverage" } });
    fireEvent.change(noteInput, { target: { value: "Fixed costs amplify revenue swings." } });
    fireEvent.change(within(detail).getByRole("slider", { name: /Revenue/ }), {
      target: { value: "250" },
    });
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.saveChanges }));

    await screen.findByText(NOTEBOOK.widgets.savedStatus);
    const patchCall = backend.calls.find((c) => c.method === "PATCH");
    expect(patchCall).toMatchObject({
      path: "/api/saved-widgets/sw.alpha001",
      body: {
        title: "Updated Operating Leverage",
        note: "Fixed costs amplify revenue swings.",
        control_positions: { rev: 250 },
      },
    });

    // Edit locally then Reset restores saved values
    fireEvent.change(titleInput, { target: { value: "Temporary edit" } });
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.reset }));
    expect(titleInput).toHaveValue("Updated Operating Leverage");

    // Save as copy -> POST /copy and navigates to new copy
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.saveAsCopy }));
    await waitFor(() =>
      expect(routerReplace).toHaveBeenCalledWith("/notebook?open=sw.copy002", { scroll: false }),
    );

    // 2-step Remove -> DELETE /api/saved-widgets/sw.alpha001 and returns to list
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.remove }));
    expect(screen.getByText(NOTEBOOK.widgets.removePrompt)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.confirmRemove }));

    await waitFor(() =>
      expect(routerReplace).toHaveBeenLastCalledWith("/notebook", { scroll: false }),
    );
    expect(backend.calls.some((c) => c.method === "DELETE" && c.path === "/api/saved-widgets/sw.alpha001")).toBe(
      true,
    );
    assertNoJargon(container);
  });

  it("treats 404 on DELETE as already removed without trapping the learner", async () => {
    installNotebookBackend({ widgets: [makeWidget()], deleteStatus: 404 });
    mockSearchParams = new URLSearchParams("open=sw.alpha001");

    renderSignedIn(<NotebookPage />);
    await screen.findByTestId("saved-widget-detail");

    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.remove }));
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.confirmRemove }));

    await waitFor(() =>
      expect(routerReplace).toHaveBeenLastCalledWith("/notebook", { scroll: false }),
    );
  });

  it("persists { title, note } to sessionStorage on 401 auth expiry, restores on remount, and clears on save", async () => {
    const widget = makeWidget();
    const backend = installNotebookBackend({ widgets: [widget], patchStatus: 401 });
    mockSearchParams = new URLSearchParams("open=sw.alpha001");

    const first = renderSignedIn(<NotebookPage />);
    await screen.findByTestId("saved-widget-detail");

    fireEvent.change(screen.getByLabelText(NOTEBOOK.widgets.titleLabel), {
      target: { value: "My Unsaved Title" },
    });
    fireEvent.change(screen.getByLabelText(NOTEBOOK.widgets.noteLabel), {
      target: { value: "My unsaved takeaway before sign-out." },
    });
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.saveChanges }));

    expect(await screen.findByText(NOTEBOOK.widgets.signedOutWithDraft)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: NOTEBOOK.widgets.signIn })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Fnotebook%3Fopen%3Dsw.alpha001",
    );
    expect(JSON.parse(window.sessionStorage.getItem(savedWidgetDraftKey("sw.alpha001")) ?? "{}")).toEqual({
      title: "My Unsaved Title",
      note: "My unsaved takeaway before sign-out.",
    });
    first.unmount();

    // After signing back in and remounting, draft is restored and then cleared on successful PATCH
    backend.setPatchStatus(undefined);
    const { container } = renderSignedIn(<NotebookPage />);
    await screen.findByTestId("saved-widget-detail");
    expect(screen.getByText(NOTEBOOK.widgets.draftRestored)).toBeInTheDocument();
    expect(screen.getByLabelText(NOTEBOOK.widgets.titleLabel)).toHaveValue("My Unsaved Title");
    expect(screen.getByLabelText(NOTEBOOK.widgets.noteLabel)).toHaveValue(
      "My unsaved takeaway before sign-out.",
    );

    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.widgets.saveChanges }));
    await screen.findByText(NOTEBOOK.widgets.savedStatus);
    expect(window.sessionStorage.getItem(savedWidgetDraftKey("sw.alpha001"))).toBeNull();
    assertNoJargon(container);
  });
});

describe("Notebook Tab 3 — Worth Another Look inline recalls & disclosures", () => {
  it("expands inline formula recall and answer-stripped step_check (omitting positions), keeps disclosures collapsed while items are due, and hides optional sections when empty", async () => {
    const formulaIdea: IdeaToRefresh = {
      concept_id: "concept.wacc",
      name: "Weighted Average Cost of Capital",
      introduced_in_session_id: "session.4_15_cost_of_capital",
      action_kind: "formula_recall",
      formula_id: "formula.wacc",
      formula_symbol: "WACC",
      due_stage: "cloze",
      step: null,
      step_question: null,
      has_active_misconception: true,
      misconception_summary: "Watch the after-tax cost of debt.",
      last_seen_at: null,
    };
    const stepIdea: IdeaToRefresh = {
      concept_id: "concept.income_statement",
      name: "Accrual Profit vs Cash",
      introduced_in_session_id: lessonAt(1),
      action_kind: "step_check",
      formula_id: null,
      formula_symbol: null,
      due_stage: null,
      step: 2,
      step_question: {
        prompt: "When a store sells on credit, what moves first?",
        choices: [
          { text: "Cash rises immediately", reply: "Cash arrives only when customers pay." },
          { text: "Revenue rises now, cash follows later", reply: "Exactly — accrual profit leads cash." },
        ],
      },
      has_active_misconception: false,
      misconception_summary: null,
      last_seen_at: null,
    };

    const backend = installNotebookBackend({
      dueIdeas: [formulaIdea, stepIdea],
      briefs: [],
      hasLegacyHistory: false,
      finishedCount: 2,
    });
    mockSearchParams = new URLSearchParams("tab=review");

    const { container } = renderSignedIn(<NotebookPage />);
    const reviewTab = await screen.findByTestId("worth-another-look-tab");
    const items = await screen.findAllByTestId("review-item");
    expect(items).toHaveLength(2);

    // Single-column list (zero sm:grid-cols-2)
    expect(within(reviewTab).getByTestId("progress-refresh").innerHTML).not.toContain("sm:grid-cols-2");

    // Disclosures while items are due: What you can do now is collapsed, Your practice calls is hidden (0 briefs), /history link hidden
    expect(screen.getByTestId("disclosure-what-you-can-do")).not.toHaveAttribute("open");
    expect(screen.queryByTestId("disclosure-practice-calls")).toBeNull();
    expect(screen.queryByTestId("notebook-history-link")).toBeNull();

    // 1. Expand inline step_check and submit choice -> PUT /progress with answers only (no `positions`)
    fireEvent.click(within(items[1]!).getByRole("button", { name: NOTEBOOK.review.quickCheck }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Revenue rises now, cash follows later" }),
    );
    await waitFor(() => {
      const putCall = backend.calls.find(
        (c) => c.method === "PUT" && c.path.includes("/api/classroom/"),
      );
      expect(putCall).toBeDefined();
      expect(putCall?.body).toEqual({ answers: { "2": 1 } });
      expect("positions" in ((putCall?.body as Record<string, unknown>) ?? {})).toBe(false);
    });

    // 2. Expand inline formula recall and submit -> POST /api/vault/formulas/formula.wacc/recall/submit
    const remainingFormulaItem = (await screen.findAllByTestId("review-item"))[0]!;
    fireEvent.click(
      within(remainingFormulaItem).getByRole("button", { name: NOTEBOOK.review.practiceFormula }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Kd × (1 − t)" }));
    await waitFor(() => {
      expect(backend.calls.some((c) => c.path.includes("/recall/submit"))).toBe(true);
    });

    assertNoJargon(container);
  });

  it("auto-opens disclosures when 0 items are due or ?section=done is set, shows practice calls & conditional /history link, and preserves newcomer empty state", async () => {
    // Case A: 0 due items + 1 brief + legacy history -> both disclosures auto-open + /history shown
    installNotebookBackend({
      dueIdeas: [],
      briefs: [makeBrief()],
      hasLegacyHistory: true,
      finishedCount: 2,
    });
    mockSearchParams = new URLSearchParams("tab=review");
    const first = renderSignedIn(<NotebookPage />);

    const doneDetails = await screen.findByTestId("disclosure-what-you-can-do");
    await waitFor(() => expect(doneDetails).toHaveAttribute("open"));
    const callsDetails = await screen.findByTestId("disclosure-practice-calls");
    expect(callsDetails).toHaveAttribute("open");
    // No duplicate h2 headings inside <details>
    expect(within(doneDetails).queryByRole("heading", { level: 2 })).toBeNull();
    expect(within(callsDetails).queryByRole("heading", { level: 2 })).toBeNull();

    const historyLink = await screen.findByTestId("notebook-history-link");
    expect(historyLink).toHaveAttribute("href", "/history");
    assertNoJargon(first.container);
    first.unmount();

    // Case B: Newcomer (0 finished, lesson 1 halfway) + ?section=done -> opens What you can do now with FirstLessonEmptyState
    installNotebookBackend({
      dueIdeas: [],
      briefs: [],
      hasLegacyHistory: false,
      finishedCount: 0,
      begun: { [lessonAt(0)]: 2 },
    });
    mockSearchParams = new URLSearchParams("tab=review&section=done");
    const second = renderSignedIn(<NotebookPage />);
    const newcomerDetails = await screen.findByTestId("disclosure-what-you-can-do");
    expect(newcomerDetails).toHaveAttribute("open");
    await screen.findByRole("link", { name: /Carry on/i });
    assertNoJargon(second.container);
  });
});
