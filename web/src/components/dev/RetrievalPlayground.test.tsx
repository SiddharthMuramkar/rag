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
  indexed_chunks: 845,
  vector_store: "in_memory_cosine",
  embeddings: "local-hash-384",
  reranker: "lexical-hybrid-v1",
  source_kinds: ["slide", "lecture", "sheet", "post"],
  concepts: [
    {
      concept_id: "concept.risk_free_rate",
      name: "Risk-free rate",
      track_id: "track.3_foundations",
      difficulty: 2,
    },
    {
      concept_id: "concept.clean_risk_free_rate",
      name: "Clean risk-free rate",
      track_id: "track.3_foundations",
      difficulty: 3,
    },
    {
      concept_id: "concept.statement_linkages",
      name: "How the three statements connect",
      track_id: "track.1_accounting",
      difficulty: 2,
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

  it("loads adapter metadata, runs concept-filtered search, and displays grounded hits and call logs", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/retrieval/meta")) {
        return new Response(JSON.stringify(MOCK_META), { status: 200 });
      }
      if (url.includes("/retrieval/logs")) {
        return new Response(JSON.stringify(EMPTY_LOGS), { status: 200 });
      }
      if (url.includes("/retrieval/search") && init?.method === "POST") {
        return new Response(JSON.stringify(MOCK_SEARCH_RESPONSE), { status: 200 });
      }
      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPlayground();

    expect(await screen.findByText("845")).toBeInTheDocument();
    expect(screen.getByText("in_memory_cosine")).toBeInTheDocument();
    expect(screen.getByText("local-hash-384")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));

    expect(await screen.findByText(/Returned hits \(1\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Corporate Finance Session 5 Lecture · ~00:00-02:30/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/zero default risk and zero reinvestment risk/i)).toBeInTheDocument();
    expect(screen.getByText(/Recent retrieval calls \(1\)/i)).toBeInTheDocument();
  });

  it("blocks unfiltered search when no concept is selected and toggles filters cleanly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/retrieval/meta")) {
          return new Response(JSON.stringify(MOCK_META), { status: 200 });
        }
        return new Response(JSON.stringify(EMPTY_LOGS), { status: 200 });
      }),
    );

    renderPlayground();
    await screen.findByText("845");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Select at least one concept filter/i,
    );

    fireEvent.change(screen.getByLabelText("Track filter"), {
      target: { value: "track.1_accounting" },
    });
    expect(screen.getByRole("button", { name: /How the three statements connect/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Risk-free rate\s*D2/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter concepts"), {
      target: { value: "nonexistent" },
    });
    expect(screen.getByText(/No DAG concepts match this filter/i)).toBeInTheDocument();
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
    await screen.findByText("845");

    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Diversified backend is not reachable/i,
    );

    fireEvent.click(screen.getByRole("button", { name: "Clean rate (India)" }));
    expect(await screen.findByText(/No chunks cleared the relevance floor/i)).toBeInTheDocument();
  });

  it("supports toggling source kinds, difficulty ceiling, top-k, concept pills, and refreshing logs", async () => {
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
    await screen.findByText("845");

    fireEvent.change(screen.getByLabelText("Query text"), {
      target: { value: "sovereign spread" },
    });
    fireEvent.change(screen.getByLabelText("Max difficulty"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByLabelText("Top k hits"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "slide" }));
    fireEvent.click(screen.getByRole("button", { name: /Clean risk-free rate/i }));
    fireEvent.click(screen.getByRole("button", { name: "Run retrieval" }));

    expect(await screen.findByText(/Returned hits \(1\)/i)).toBeInTheDocument();
    expect(searchBodies[0]).toMatchObject({
      text: "sovereign spread",
      concepts: ["concept.risk_free_rate", "concept.clean_risk_free_rate"],
      max_difficulty: 3,
      k: 10,
      source_kinds: ["slide"],
    });

    fireEvent.click(screen.getByRole("button", { name: "Refresh logs" }));
    expect(await screen.findByText(/Recent retrieval calls \(1\)/i)).toBeInTheDocument();
  });
});
