// Test-only builders for chat state. Nothing here is imported by the app.
import { vi } from "vitest";
import type { AnswerEvent, FacetsResponse, SourcesEvent } from "@/lib/a2ui/schemas";
import type { RagProcessor } from "@/lib/a2ui/catalog";
import type { RagChat, Turn } from "@/lib/a2ui/useRagChat";

export const FACETS: FacetsResponse = {
  modules: [
    {
      slug: "accounting",
      label: "Accounting 101",
      slide_chunks: 4,
      transcript_chunks: 2,
      image_chunks: 1,
      total_chunks: 7,
      raw_modules: ["accounting"],
    },
    {
      slug: "valuation-online",
      label: "Valuation (Online)",
      slide_chunks: 10,
      transcript_chunks: 5,
      image_chunks: 0,
      total_chunks: 15,
      raw_modules: ["valuation-online"],
    },
    {
      slug: "investment-philosophies",
      label: "Investment Philosophies",
      slide_chunks: 3,
      transcript_chunks: 0,
      image_chunks: 2,
      total_chunks: 5,
      raw_modules: ["investment-philosophies"],
    },
  ],
  source_kinds: ["slide", "transcript", "image"],
};

export const ANSWER: AnswerEvent = {
  text: "Assets equal liabilities plus equity.",
  refusal: false,
  model: "test-model",
  prompt_version: "v1",
  used_indices: [0],
  usage: {
    input_tokens: 1200,
    cached_input_tokens: 0,
    output_tokens: 180,
    reasoning_tokens: 0,
    cost_usd: 0.0012,
  },
};

export const SOURCES: SourcesEvent = {
  used_indices: [0],
  chunks: [],
  images: [],
};

/** Stands in for the A2UI processor. RagSurface is mocked in the tests that use this. */
export const PROCESSOR_STUB = {} as unknown as RagProcessor;

export function makeTurn(overrides: Partial<Turn> = {}): Turn {
  return {
    id: "turn-1",
    question: "What does the accounting identity say?",
    status: "done",
    phase: "composing_ui",
    answer: ANSWER,
    sources: null,
    error: null,
    processor: PROCESSOR_STUB,
    surfaceIds: [],
    ...overrides,
  };
}

export function makeChat(overrides: Partial<RagChat> = {}): RagChat {
  return {
    turns: [],
    busy: false,
    facets: FACETS,
    facetsError: null,
    filters: { module: null, sourceKind: null },
    setFilters: vi.fn(),
    send: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
    inspect: null,
    ...overrides,
  };
}
