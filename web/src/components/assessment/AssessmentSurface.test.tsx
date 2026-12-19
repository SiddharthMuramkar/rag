import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import { ERRORS } from "@/copy/strings";
import type { AssessmentAttemptView, DraftAnswerView } from "@/generated/api";
import { assertNoJargon } from "@/test/assertNoJargon";
import { AssessmentSurface } from "./AssessmentSurface";
import { FAILED_RESULT, FULL_ATTEMPT, HIDDEN_IDS } from "./testFixtures";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
}));

// The real picture is W1-C's; a stub keeps this test about the test page.
vi.mock("@/components/widgets/WidgetRenderer", () => ({
  WidgetRenderer: (props: {
    mount: { widget: string; props: Record<string, unknown> };
    sessionId?: string;
    beatId?: string;
    onLocalEvent?: (widget: string, event: Record<string, unknown>) => void;
  }) => (
    <button
      type="button"
      data-weight={String(props.mount.props.debt_weight_pct)}
      data-linked={props.sessionId || props.beatId ? "yes" : "no"}
      onClick={() =>
        props.onLocalEvent?.(props.mount.widget, {
          control: "debt_weight_pct",
          old_value: 18,
          new_value: 25,
          output_snapshot: {},
        })
      }
    >
      Move the debt slider
    </button>
  ),
}));

const BASE = "/api/bff/api/assessment/asmt.phase4_01";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function draft(itemId: string, answer: Record<string, unknown>): DraftAnswerView {
  return { item_id: itemId, answer, work_shown: null, answered_at: "2026-12-16T10:01:00Z" };
}

type Route = (url: string, init: RequestInit | undefined) => Response | Promise<Response> | undefined;

function stubFetch(attempt: AssessmentAttemptView, extra: Route = () => undefined) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const handled = extra(url, init);
    if (handled) return handled;
    if (url === BASE) return json(attempt);
    if (url === `${BASE}/save`) {
      const body = JSON.parse(String(init?.body)) as { item_id: string; answer: Record<string, unknown> };
      return json(draft(body.item_id, body.answer));
    }
    return json({ detail: "unexpected" }, 500);
  });
}

function bodyOf(spy: ReturnType<typeof stubFetch>, url: string): unknown[] {
  return spy.mock.calls
    .filter(([input]) => String(input) === url)
    .map(([, init]) => (init?.body ? JSON.parse(String(init.body)) : undefined));
}

function renderSurface() {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <AssessmentSurface assessmentId="asmt.phase4_01" />
    </DiversifiedAuthContext.Provider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  pushMock.mockReset();
});

describe("AssessmentSurface", () => {
  it("shows a calm, plain test page with no clocks, ids or banners", async () => {
    // Testing Library polls with setInterval while waiting; only calls made
    // from the test's own source files count as a clock.
    const realSetInterval = globalThis.setInterval;
    const clockCallers: string[] = [];
    const intervalSpy = vi.spyOn(globalThis, "setInterval").mockImplementation(((...args: Parameters<typeof setInterval>) => {
      const stack = new Error().stack ?? "";
      const ours = stack
        .split("\n")
        .filter((frame) => /src\/(components\/assessment|app\/test)\//.test(frame) && !/\.test\.tsx?/.test(frame));
      clockCallers.push(...ours);
      return realSetInterval(...args);
    }) as typeof setInterval);
    stubFetch(FULL_ATTEMPT);
    const { container } = renderSurface();

    expect(screen.getByRole("status")).toHaveTextContent("Loading your test…");
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Short test · Cost of Equity and WACC");
    expect(screen.getByText("Question 1 of 5")).toBeInTheDocument();
    expect(screen.getByText("Take your time. The tutor steps away during tests.")).toBeInTheDocument();
    expect(screen.getAllByTestId("test-question")).toHaveLength(1);
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();

    const text = container.textContent ?? "";
    for (const hidden of HIDDEN_IDS) expect(text).not.toContain(hidden);
    expect(text).not.toMatch(/isolated|frozen|untimed|no tutor/i);
    expect(text).not.toMatch(/\b\d{1,2}:\d{2}\b|countdown|time left|remaining|seconds|minutes/i);
    expect(clockCallers).toEqual([]);
    intervalSpy.mockRestore();
    assertNoJargon(container);
  });

  it("saves each kind of answer with the same payloads as before", async () => {
    const spy = stubFetch(FULL_ATTEMPT);
    const { container } = renderSurface();
    await screen.findByText("Question 1 of 5");

    fireEvent.click(screen.getByRole("radio", { name: "Current market-value weights" }));
    await waitFor(() => expect(bodyOf(spy, `${BASE}/save`)).toHaveLength(1));
    expect(bodyOf(spy, `${BASE}/save`)[0]).toEqual({
      item_id: "item.mc_1",
      answer: { selected_option_id: "opt_a" },
      work_shown: null,
    });
    expect(await screen.findByRole("button", { name: "Question 1, answered" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Question 2 of 5")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: " 6.9 " } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "%" } });
    fireEvent.change(screen.getByLabelText("Show your working (optional)"), { target: { value: "4.25 + 0.65 × 4.23" } });
    fireEvent.click(screen.getByRole("button", { name: "Save answer" }));
    await waitFor(() =>
      expect(bodyOf(spy, `${BASE}/save`)).toContainEqual({
        item_id: "item.num_2",
        answer: { value: "6.9", unit: "%" },
        work_shown: "4.25 + 0.65 × 4.23",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Question 3,/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Factory fire at one plant" }), {
      target: { value: "Firm-Specific" },
    });
    await waitFor(() =>
      expect(bodyOf(spy, `${BASE}/save`)).toContainEqual({
        item_id: "item.cls_3",
        answer: { mapping: { "Factory fire at one plant": "Firm-Specific" } },
        work_shown: null,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Question 4,/ }));
    expect(screen.getByText("From an earlier lesson")).toBeInTheDocument();
    const explain = screen.getByLabelText("Your answer in your own words");
    fireEvent.change(explain, { target: { value: "Old coupons are sunk." } });
    fireEvent.blur(explain);
    await waitFor(() =>
      expect(bodyOf(spy, `${BASE}/save`)).toContainEqual({
        item_id: "item.int_4",
        answer: { text: "Old coupons are sunk." },
        work_shown: null,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Question 5,/ }));
    const picture = screen.getByRole("button", { name: "Move the debt slider" });
    expect(picture).toHaveAttribute("data-linked", "no");
    fireEvent.click(picture);
    await waitFor(() =>
      expect(bodyOf(spy, `${BASE}/save`)).toContainEqual({
        item_id: "item.mdl_5",
        answer: { inputs: { debt_weight_pct: 25 } },
        work_shown: null,
      }),
    );
    expect(screen.getByRole("button", { name: "Move the debt slider" })).toHaveAttribute("data-weight", "25");
    assertNoJargon(container);
  });

  it("preserves rapid classification choices and drains in-flight saves before submitting", async () => {
    const firstSave = Promise.withResolvers<Response>();
    const secondSave = Promise.withResolvers<Response>();
    let saveCount = 0;
    const spy = stubFetch(FULL_ATTEMPT, (url) => {
      if (url === `${BASE}/save`) return saveCount++ === 0 ? firstSave.promise : secondSave.promise;
      if (url === `${BASE}/submit`) return json(FAILED_RESULT);
      return undefined;
    });
    renderSurface();
    const finish = await screen.findByRole("button", { name: "Finish test" });
    fireEvent.click(screen.getByRole("button", { name: /^Question 3,/ }));
    const factoryFire = screen.getByRole("combobox", { name: "Factory fire at one plant" });
    const recession = screen.getByRole("combobox", { name: "Economy-wide recession" });
    fireEvent.change(factoryFire, { target: { value: "Firm-Specific" } });
    recession.focus();
    fireEvent.change(recession, { target: { value: "Systematic" } });
    expect(recession).toHaveFocus();

    const firstAnswer = { mapping: { "Factory fire at one plant": "Firm-Specific" } };
    const secondAnswer = { mapping: { ...firstAnswer.mapping, "Economy-wide recession": "Systematic" } };
    const itemId = "item.cls_3";
    await waitFor(() => expect(bodyOf(spy, `${BASE}/save`)).toEqual([
      { item_id: itemId, answer: firstAnswer, work_shown: null },
    ]));
    // Clicking Finish while draft saves are still in flight queues submit instead of dropping the click.
    expect(finish).toBeEnabled();
    fireEvent.click(finish);
    expect(finish).toBeDisabled();
    expect(bodyOf(spy, `${BASE}/submit`)).toEqual([]);

    firstSave.resolve(json(draft(itemId, firstAnswer)));
    await waitFor(() => expect(bodyOf(spy, `${BASE}/save`)).toEqual([
      { item_id: itemId, answer: firstAnswer, work_shown: null },
      { item_id: itemId, answer: secondAnswer, work_shown: null },
    ]));
    expect(bodyOf(spy, `${BASE}/submit`)).toEqual([]);

    secondSave.resolve(json(draft(itemId, secondAnswer)));
    await screen.findByRole("heading", { name: "Not yet. Review these, then try again" });
    expect(bodyOf(spy, `${BASE}/submit`)).toEqual([undefined]);
  });

  it("renders markdown tables in prompts and interpretation excerpts", async () => {
    const attemptWithTables: AssessmentAttemptView = {
      ...FULL_ATTEMPT,
      items: [
        {
          ...FULL_ATTEMPT.items[0],
          prompt: "Review R&D spend:\n\n| Year | R&D |\n| --- | --- |\n| Current | $100 |",
          options: [
            { option_id: "opt_a", label: "Treat **$100** as an asset" },
            { option_id: "opt_b", label: "Expense immediately" },
          ],
        },
        {
          ...FULL_ATTEMPT.items[3],
          artifact_excerpt: "| Lease | Payment |\n| --- | --- |\n| Year 1 | $50 |",
        },
      ],
    };
    stubFetch(attemptWithTables);
    renderSurface();
    await screen.findByText("Question 1 of 2");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByText(/\| --- \|/)).toBeNull();
    expect(screen.getByRole("radio", { name: "Treat $100 as an asset" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByText(/\| --- \|/)).toBeNull();
  });

  it("aborts submission cleanly if an in-flight blur save fails", async () => {
    const saveDeferred = Promise.withResolvers<Response>();
    const spy = stubFetch(FULL_ATTEMPT, (url) => {
      if (url === `${BASE}/save`) return saveDeferred.promise;
      if (url === `${BASE}/submit`) return json(FAILED_RESULT);
      return undefined;
    });
    renderSurface();
    await screen.findByText("Question 1 of 5");
    fireEvent.click(screen.getByRole("button", { name: /^Question 4,/ }));
    const explain = screen.getByLabelText("Your answer in your own words");
    fireEvent.change(explain, { target: { value: "Old coupons are sunk." } });
    fireEvent.blur(explain);
    fireEvent.click(screen.getByRole("button", { name: "Finish test" }));

    saveDeferred.resolve(json({ detail: "boom" }, 500));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.generic);
    expect(bodyOf(spy, `${BASE}/submit`)).toEqual([]);
    expect(screen.getByRole("button", { name: "Finish test" })).toBeEnabled();
  });

  it("finishes the test and shows a plain result with review links", async () => {
    const spy = stubFetch(FULL_ATTEMPT, (url) => (url === `${BASE}/submit` ? json(FAILED_RESULT) : undefined));
    const { container } = renderSurface();
    fireEvent.click(await screen.findByRole("button", { name: "Finish test" }));

    expect(
      await screen.findByRole("heading", { name: "Not yet. Review these, then try again" }),
    ).toBeInTheDocument();
    const [, submitInit] = spy.mock.calls.find(([input]) => String(input) === `${BASE}/submit`) ?? [];
    expect(submitInit?.method).toBe("POST");
    expect(submitInit?.body).toBeUndefined();
    expect(screen.getByRole("link", { name: "Review this step" })).toHaveAttribute(
      "href",
      "/learn/session.3_3_wacc?beat=beat.3_3_03_wacc",
    );
    expect(screen.getByRole("button", { name: "Take the test again" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to lessons" })).toHaveAttribute("href", "/learn");
    const text = container.textContent ?? "";
    for (const hidden of HIDDEN_IDS) expect(text).not.toContain(hidden);
    assertNoJargon(container);
  });

  it("starts a fresh test from the result and goes to it", async () => {
    const submitted: AssessmentAttemptView = { ...FULL_ATTEMPT, status: "submitted", submitted_at: FAILED_RESULT.submitted_at };
    const spy = stubFetch(submitted, (url) => {
      if (url === `${BASE}/result`) return json(FAILED_RESULT);
      if (url === "/api/bff/api/assessment/create") return json({ ...FULL_ATTEMPT, assessment_id: "asmt.next" });
      return undefined;
    });
    renderSurface();
    fireEvent.click(await screen.findByRole("button", { name: "Take the test again" }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/test/asmt.next"));
    expect(bodyOf(spy, "/api/bff/api/assessment/create")).toEqual([
      { session_id: "session.3_3_wacc", resume_existing: false },
    ]);
  });

  it("asks before discarding, then says the test won't count", async () => {
    const spy = stubFetch(FULL_ATTEMPT, (url) => (url === `${BASE}/discard` ? new Response(null, { status: 204 }) : undefined));
    const { container } = renderSurface();
    fireEvent.click(await screen.findByRole("button", { name: "Discard this test" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));
    expect(spy.mock.calls.some(([input]) => String(input) === `${BASE}/discard`)).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Discard this test" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, discard it" }));
    expect(await screen.findByRole("heading", { name: "This test was discarded." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start a new test" })).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("shows a plain error with Try again when the test can't load", async () => {
    let calls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      calls += 1;
      return calls === 1 ? json({ detail: "Assessment asmt.phase4_01 not found" }, 404) : json(FULL_ATTEMPT);
    });
    const { container } = renderSurface();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("We couldn't open this test.")).toBeInTheDocument();
    expect(within(alert).getByText(ERRORS.notFound)).toBeInTheDocument();
    expect(container.textContent).not.toContain("asmt.phase4_01");
    assertNoJargon(container);

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Question 1 of 5")).toBeInTheDocument();
  });

  it("shows a plain error when saving fails and keeps the question", async () => {
    stubFetch(FULL_ATTEMPT, (url) => (url === `${BASE}/save` ? json({ detail: "boom" }, 500) : undefined));
    renderSurface();
    fireEvent.click(await screen.findByRole("radio", { name: "Historical book weights" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.generic);
    expect(screen.getAllByTestId("test-question")).toHaveLength(1);
  });

  it("coordinates discard with in-flight/queued saves, suppresses expected 409s, and blocks concurrent submit/discard", async () => {
    const firstSave = Promise.withResolvers<Response>();
    const discardReq = Promise.withResolvers<Response>();
    let saveCalls = 0;
    const spy = stubFetch(FULL_ATTEMPT, (url) => {
      if (url === `${BASE}/save`) {
        saveCalls += 1;
        return firstSave.promise;
      }
      if (url === `${BASE}/discard`) return discardReq.promise;
      if (url === `${BASE}/submit`) return json(FAILED_RESULT);
      return undefined;
    });
    renderSurface();
    await screen.findByText("Question 1 of 5");

    // Go to classification question and queue two rapid saves
    fireEvent.click(screen.getByRole("button", { name: /^Question 3,/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Factory fire at one plant" }), {
      target: { value: "Firm-Specific" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Economy-wide recession" }), {
      target: { value: "Systematic" },
    });
    await waitFor(() => expect(saveCalls).toBe(1));

    // Discard while save #1 is in flight and save #2 is queued
    fireEvent.click(screen.getByRole("button", { name: "Discard this test" }));
    const confirmBtn = screen.getByRole("button", { name: "Yes, discard it" });
    fireEvent.click(confirmBtn);
    expect(confirmBtn).toBeDisabled();
    expect(screen.getByRole("button", { name: "Finish test" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Factory fire at one plant" })).toBeDisabled();

    // Discard succeeds first, then earlier in-flight save returns 409 AttemptImmutableError
    discardReq.resolve(new Response(null, { status: 204 }));
    await screen.findByRole("heading", { name: "This test was discarded." });
    firstSave.resolve(json({ detail: "Attempt is immutable" }, 409));

    // Wait a microtask tick to ensure the 409 and queued save settle cleanly
    await new Promise((resolve) => setTimeout(resolve, 10));

    // Queued second save was never dispatched and no spurious error banner appeared
    expect(saveCalls).toBe(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(bodyOf(spy, `${BASE}/discard`)).toHaveLength(1);
  });

  it("disables answer inputs and Discard while Finish test is submitting", async () => {
    const submitDeferred = Promise.withResolvers<Response>();
    stubFetch(FULL_ATTEMPT, (url) => (url === `${BASE}/submit` ? submitDeferred.promise : undefined));
    renderSurface();
    const finish = await screen.findByRole("button", { name: "Finish test" });

    fireEvent.click(finish);
    expect(finish).toBeDisabled();
    expect(screen.getByRole("button", { name: "Discard this test" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Current market-value weights" })).toBeDisabled();

    // Check numeric inputs + Save answer disabled while submitting
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByLabelText("Your answer")).toBeDisabled();
    expect(screen.getByLabelText("Unit")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save answer" })).toBeDisabled();

    submitDeferred.resolve(json(FAILED_RESULT));
    await screen.findByRole("heading", { name: "Not yet. Review these, then try again" });
  });

  it("shows calm repeat notice and Seen before badge only when repeated, plus earlier-lesson separation", async () => {
    const repeatedAttempt: AssessmentAttemptView = {
      ...FULL_ATTEMPT,
      has_repeated_items: true,
      items: FULL_ATTEMPT.items.map((it, idx) => ({
        ...it,
        is_repeated: idx === 0,
        is_interleaved_review: idx === FULL_ATTEMPT.items.length - 1,
      })),
    };
    stubFetch(repeatedAttempt);
    const { container } = renderSurface();

    expect(await screen.findByTestId("repeat-items-notice")).toHaveTextContent(
      "You've seen both sets of practice questions for this lesson",
    );
    expect(screen.getByText("Seen before")).toBeInTheDocument();
    expect(screen.getByTestId("earlier-lesson-divider")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Question 5,.*from an earlier lesson/ }));
    expect(screen.getByText("From an earlier lesson")).toBeInTheDocument();
    expect(screen.getByText(/Missing it won't hold you back from passing this lesson/)).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("posts review-handoff and navigates to /learn/{target_session_id}?concept=...&rung=... on Review with Tutor", async () => {
    const handoff = {
      item_id: "item.int_4",
      concept_id: "concept.income_statement_basics",
      concept_title: "Income Statement Basics",
      target_session_id: "session.1_02_income_statements",
      target_session_title: "Income Statements",
      target_rung: 2 as const,
      target_beat_id: null,
      is_earlier_lesson: true,
      summary: "Check operating expenses again.",
    };
    const submitted: AssessmentAttemptView = {
      ...FULL_ATTEMPT,
      status: "submitted",
      submitted_at: FAILED_RESULT.submitted_at,
    };
    const spy = stubFetch(submitted, (url) => {
      if (url === `${BASE}/result`) {
        return json({ ...FAILED_RESULT, review_handoffs: [handoff] });
      }
      if (url === `${BASE}/review-handoff`) {
        return json({ handoff, reviewed_count: 1 });
      }
      return undefined;
    });
    renderSurface();

    const buttons = await screen.findAllByRole("button", { name: "Review with Tutor" });
    fireEvent.click(buttons[0]);

    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(
        "/learn/session.1_02_income_statements?concept=concept.income_statement_basics&rung=2",
      ),
    );
    expect(bodyOf(spy, `${BASE}/review-handoff`)).toEqual([
      { concept_id: "concept.income_statement_basics", item_id: "item.int_4" },
    ]);
  });
});
