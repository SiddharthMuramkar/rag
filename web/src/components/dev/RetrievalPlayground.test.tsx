import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import type {
  DevRetrievalLogsResponse,
  DevRetrievalMetaResponse,
  DevRetrievalSearchResponse,
} from "@/generated/api";
import { RetrievalPlayground } from "./RetrievalPlayground";

const MOCK_META: DevRetrievalMetaResponse = {
  indexed_chunks: 7248,
  vector_store: "in-memory",
  embeddings: "local-hash-v1-384",
  sparse_embeddings: "local-sparse-v1",
  hybrid_enabled: true,
  reranker: "lexical-hybrid-v1",
  llm_rewriter: null,
  cascade_widen_floor: 0.35,
  source_kinds: ["slide", "lecture", "sheet", "post", "lab_guide"],
  concepts: [
    {
      concept_id: "concept.risk_free_rate",
      name: "Risk-free rate",
      track_id: "track.3_foundations",
      difficulty: 2,
    },
    {
      concept_id: "concept.default_spread",
      name: "Default spread",
      track_id: "track.3_foundations",
      difficulty: 3,
    },
    {
      concept_id: "concept.three_statement_links",
      name: "How the three statements connect",
      track_id: "track.1_accounting",
      difficulty: 2,
    },
  ],
  sessions: [
    {
      session_id: "session.1_02_income_statements",
      title: "Income Statements",
      track_id: "track.1_accounting",
    },
    {
      session_id: "session.1_04_cashflow_statements",
      title: "Cash Flow Statements",
      track_id: "track.1_accounting",
    },
  ],
  tracks: [
    {
      track_id: "track.1_accounting",
      number: 1,
      title: "Accounting",
      purpose: "Three statements and accrual vs cash.",
      module_ids: [],
    },
    {
      track_id: "track.3_foundations",
      number: 3,
      title: "Foundations of finance",
      purpose: "TVM, bonds, risk-free rates, WACC.",
      module_ids: [],
    },
  ],
};

const MOCK_SEARCH_RESPONSE: DevRetrievalSearchResponse = {
  query: {
    text: "what is a risk-free rate",
    concepts: ["concept.risk_free_rate"],
    session_ids: null,
    tracks: null,
    max_difficulty: 2,
    k: 5,
    source_kinds: null,
    preview_only: false,
  },
  rewritten_query: null,
  rewrite_tier: "none",
  cascade_tier: "direct",
  hybrid_used: true,
  llm_rewrite_used: false,
  llm_rewrite_ms: 0,
  top_recall_score: 0.4821,
  top_rerank_score: 0.6256,
  candidate_count: 20,
  filtered_below_floor: 0,
  relevance_floor: 0.12,
  hits: [
    {
      chunk: {
        chunk_id: "chunk.cf_session5_lecture_seg01",
        source_id: "src.cf_session5_lecture",
        source_kind: "lecture",
        track_id: "track.3_foundations",
        module_id: "mod.foundations_rates",
        session_id: "sess.risk_free_rates",
        session_ids: ["sess.risk_free_rates"],
        concept_ids: ["concept.risk_free_rate"],
        locator: "Corporate Finance Session 5 Lecture · ~00:00-02:30",
        prerequisites: ["concept.bond_mechanics"],
        difficulty: 2,
        pedagogical_rung: "intuition",
        text: "For an investment to be risk-free, the actual return must equal the expected return with zero default risk and zero reinvestment risk.",
        text_for_embedding: "risk free rate actual return equals expected return",
      },
      score: 0.6256,
      stage: "rerank",
    },
  ],
  call_record: {
    call_id: "ret_test_001",
    query_text: "what is a risk-free rate",
    concept_filters: ["concept.risk_free_rate"],
    track_filters: [],
    max_difficulty: 2,
    candidate_count: 20,
    hit_chunk_ids: ["chunk.cf_session5_lecture_seg01"],
    top_score: 0.6256,
    latency_ms: 4,
    session_id: null,
    preview_only: false,
    created_at: "2026-12-16T06:00:00Z",
  },
};

const EMPTY_LOGS: DevRetrievalLogsResponse = { calls: [] };

function renderPlayground() {
  return render(
    <DiversifiedAuthContext.Provider value={{ enabled: false, loading: false, user: null }}>
      <RetrievalPlayground />
    </DiversifiedAuthContext.Provider>,
  );
}

describe("RetrievalPlayground", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads hybrid adapter metadata, runs search, and displays cascade/rewrite/score diagnostics", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/retrieval/meta")) {
        return new Response(JSON.stringify(MOCK_META), { status: 200 });
      }
      if (url.includes("/retrieval/logs")) {
        return new Response(JSON.stringify(EMPTY_LOGS), { status: 200 });
      }
      if (url.includes("/retrieval/search") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            ...MOCK_SEARCH_RESPONSE,
            rewritten_query: "what is a risk-free rate treasury default",
            rewrite_tier: "llm",
            cascade_tier: "class_widen",
            llm_rewrite_used: true,
            llm_rewrite_ms: 142,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPlayground();

    expect(await screen.findByText("7248")).toBeInTheDocument();
    expect(screen.getByText("in-memory")).toBeInTheDocument();
    expect(screen.getByText("local-hash-v1-384")).toBeInTheDocument();
    expect(screen.getByText("local-sparse-v1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "lab_guide" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));

    expect(await screen.findByText(/Returned hits \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/cascade: class_widen/i)).toBeInTheDocument();
    expect(screen.getAllByText(/hybrid dense\+sparse/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/LLM rewrite · 142ms/i)).toBeInTheDocument();
    expect(screen.getByText(/what is a risk-free rate treasury default/i)).toBeInTheDocument();
    expect(screen.getByText(/recall=0\.4821/i)).toBeInTheDocument();
    expect(screen.getByText(/rerank=0\.6256/i)).toBeInTheDocument();
    expect(screen.getByText("intuition")).toBeInTheDocument();
    expect(
      screen.getByText(/Corporate Finance Session 5 Lecture · ~00:00-02:30/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Recent retrieval calls \(1\)/i)).toBeInTheDocument();
  });

  it("blocks unscoped non-preview search and allows preview_only tangent search without concepts", async () => {
    const searchBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/retrieval/meta")) {
          return new Response(JSON.stringify(MOCK_META), { status: 200 });
        }
        if (url.includes("/retrieval/search") && init?.body) {
          searchBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
          return new Response(
            JSON.stringify({ ...MOCK_SEARCH_RESPONSE, cascade_tier: "tangent_preview" }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify(EMPTY_LOGS), { status: 200 });
      }),
    );

    renderPlayground();
    await screen.findByText("7248");

    fireEvent.change(screen.getByLabelText("Track filter"), {
      target: { value: "track.1_accounting" },
    });
    fireEvent.change(screen.getByLabelText("Lesson filter"), {
      target: { value: "session.1_02_income_statements" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Select at least one concept filter/i,
    );
    expect(screen.getByLabelText("Track filter")).toHaveValue("");
    expect(screen.getByLabelText("Lesson filter")).toHaveValue("");

    fireEvent.click(screen.getByLabelText(/Preview-only tangent/i));
    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));

    expect(await screen.findByText(/cascade: tangent_preview/i)).toBeInTheDocument();
    expect(searchBodies[0]).toMatchObject({
      concepts: [],
      preview_only: true,
    });
  });

  it("uses valid v2 DAG concept IDs in presets and supports session cascade preset", async () => {
    const searchBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/retrieval/meta")) {
          return new Response(JSON.stringify(MOCK_META), { status: 200 });
        }
        if (url.includes("/retrieval/logs")) {
          return new Response(JSON.stringify(EMPTY_LOGS), { status: 200 });
        }
        if (url.includes("/retrieval/search") && init?.body) {
          searchBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
          return new Response(JSON.stringify(MOCK_SEARCH_RESPONSE), { status: 200 });
        }
        return new Response(JSON.stringify({ detail: "Unexpected" }), { status: 500 });
      }),
    );

    renderPlayground();
    await screen.findByText("7248");

    fireEvent.click(screen.getByRole("button", { name: "Three-statement links" }));
    expect(await screen.findByText(/Returned hits \(1\)/i)).toBeInTheDocument();
    expect(searchBodies[0]).toMatchObject({
      concepts: ["concept.three_statement_links"],
    });

    fireEvent.click(screen.getByRole("button", { name: "Clean rate (India)" }));
    await screen.findByText(/Returned hits \(1\)/i);
    expect(searchBodies[1]).toMatchObject({
      concepts: ["concept.risk_free_rate", "concept.default_spread"],
    });

    fireEvent.click(screen.getByRole("button", { name: "Lesson cascade (Class 1)" }));
    await screen.findByText(/Returned hits \(1\)/i);
    expect(searchBodies[2]).toMatchObject({
      session_ids: ["session.1_02_income_statements"],
      widen_tracks: ["track.1_accounting"],
      max_difficulty: 1,
    });
  });

  it("renders a visible named error alert on backend failure and explicit empty state on zero hits", async () => {
    let searchCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/retrieval/meta")) {
          return new Response(JSON.stringify(MOCK_META), { status: 200 });
        }
        if (url.includes("/retrieval/logs")) {
          return new Response(JSON.stringify(EMPTY_LOGS), { status: 200 });
        }
        searchCalls += 1;
        if (searchCalls === 1) {
          return new Response(
            JSON.stringify({ message: "The Diversified backend is not reachable." }),
            { status: 502 },
          );
        }
        return new Response(
          JSON.stringify({
            ...MOCK_SEARCH_RESPONSE,
            hits: [],
            filtered_below_floor: 4,
            call_record: {
              ...MOCK_SEARCH_RESPONSE.call_record,
              call_id: "ret_test_002",
              hit_chunk_ids: [],
              top_score: null,
            },
          }),
          { status: 200 },
        );
      }),
    );

    renderPlayground();
    await screen.findByText("7248");

    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Diversified backend is not reachable/i,
    );

    fireEvent.click(screen.getByRole("button", { name: "Clean rate (India)" }));
    expect(await screen.findByText(/No chunks cleared the relevance floor/i)).toBeInTheDocument();
  });

  it("supports toggling lab_guide, session filter, difficulty ceiling, top-k, concept pills, and refreshing logs", async () => {
    const searchBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/retrieval/meta")) {
          return new Response(JSON.stringify(MOCK_META), { status: 200 });
        }
        if (url.includes("/retrieval/logs")) {
          return new Response(
            JSON.stringify({ calls: [MOCK_SEARCH_RESPONSE.call_record] }),
            { status: 200 },
          );
        }
        if (url.includes("/retrieval/search") && init?.body) {
          searchBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
          return new Response(JSON.stringify(MOCK_SEARCH_RESPONSE), { status: 200 });
        }
        return new Response(JSON.stringify({ detail: "Unexpected" }), { status: 500 });
      }),
    );

    renderPlayground();
    await screen.findByText("7248");

    fireEvent.change(screen.getByLabelText("Query text"), {
      target: { value: "sovereign spread" },
    });
    fireEvent.change(screen.getByLabelText("Lesson filter"), {
      target: { value: "session.1_02_income_statements" },
    });
    fireEvent.change(screen.getByLabelText("Max difficulty"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByLabelText("Top k hits"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "lab_guide" }));
    fireEvent.click(screen.getByRole("button", { name: /Default spread/i }));
    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));

    expect(await screen.findByText(/Returned hits \(1\)/i)).toBeInTheDocument();
    expect(searchBodies[0]).toMatchObject({
      text: "sovereign spread",
      concepts: ["concept.risk_free_rate", "concept.default_spread"],
      session_ids: ["session.1_02_income_statements"],
      max_difficulty: 3,
      k: 10,
      source_kinds: ["lab_guide"],
    });

    fireEvent.click(screen.getByRole("button", { name: "Refresh logs" }));
    expect(await screen.findByText(/Recent retrieval calls \(1\)/i)).toBeInTheDocument();
  });
});
