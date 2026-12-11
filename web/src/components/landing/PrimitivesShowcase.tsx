"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  HelpCircle,
  Layers,
  Search,
  ShieldCheck,
  ShieldX,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";

type PrimitiveId = "hybrid" | "rerank" | "grounding" | "widgets" | "chain";
type DetailPrimitiveId = Exclude<PrimitiveId, "chain">;
type StageView = "detail" | "chain";
type HybridQueryId = "wacc" | "country" | "fcff";
type GroundingMode = "on-syllabus" | "confusion-breaker" | "off-syllabus";
type WidgetPresetId = "base" | "high-leverage" | "low-tax";
type ChainNodeId = "query" | "dense" | "bm25" | "rerank" | "tutor" | "a2ui";

type PrimitiveSpec = {
  id: PrimitiveId;
  index: string;
  title: string;
  chip: string;
  accent: string;
  chipBg: string;
  chipBorder: string;
  description: string;
  telemetry: string;
  linkedNode: ChainNodeId;
};

const PRIMITIVES: readonly PrimitiveSpec[] = [
  {
    id: "hybrid",
    index: "01",
    title: "Hybrid retrieval",
    chip: "7 courses · RRF",
    accent: "#8ab0ff",
    chipBg: "rgba(138, 176, 255, 0.11)",
    chipBorder: "rgba(138, 176, 255, 0.30)",
    description:
      "Searches all 7 unified Damodaran courses — 10,503 chunks, 2,772 manifest slide PNGs, and 559 real Damodaran exams — fusing 1024-dim llama-text-embed-v2 dense vectors with Pinecone sparse (pinecone-sparse-english-v0) or offline Okapi BM25 (candidates: 50) via reciprocal rank fusion before cross-encoder reranking.",
    telemetry: "10,503 chunks · 2,772 slide PNGs · 559 exams",
    linkedNode: "dense",
  },
  {
    id: "rerank",
    index: "02",
    title: "Neural reranking",
    chip: "cross-encoder",
    accent: "#b080f6",
    chipBg: "rgba(176, 128, 246, 0.11)",
    chipBorder: "rgba(176, 128, 246, 0.30)",
    description:
      "Scores each query and slide excerpt jointly with a cross-encoder, promoting the sharpest top-N lecture passages while filtering weak near-misses.",
    telemetry: "Top-N selection · illustrative τ ≥ 0.80 · 64ms",
    linkedNode: "rerank",
  },
  {
    id: "grounding",
    index: "03",
    title: "Strict grounding & Pydantic AI 2.80 Capabilities",
    chip: "3 capabilities",
    accent: "#3dd68c",
    chipBg: "rgba(61, 214, 140, 0.11)",
    chipBorder: "rgba(61, 214, 140, 0.30)",
    description:
      "Runs GroundingGuardrailCapability (stripping inline bracket clutter while pinning verified slides to sources-surface), PedagogyHooksCapability (injecting action-tailored beginner pedagogy hooks and safe Logfire pedagogy.* span telemetry), and AdaptiveConfusionCapability (swapping dense math for visual breakdowns on demand) — while honestly refusing off-syllabus stock tips.",
    telemetry: "Clean prose · adaptive swap · off-syllabus refusal",
    linkedNode: "tutor",
  },
  {
    id: "widgets",
    index: "04",
    title: "A2UI widget composer",
    chip: `${WIDGET_NAMES.length} widgets`,
    accent: "#ff8b5d",
    chipBg: "rgba(255, 139, 93, 0.11)",
    chipBorder: "rgba(255, 139, 93, 0.30)",
    description:
      "Validates structured payloads against Zod contracts and streams live deterministic calculators, sensitivity matrices, quizzes, and slide decks into the right-hand studio stage.",
    telemetry: `${WIDGET_NAMES.length} typed Zod schemas · live SSE`,
    linkedNode: "a2ui",
  },
  {
    id: "chain",
    index: "05",
    title: "End-to-end chain",
    chip: "4 stages · 6 nodes",
    accent: "#e070b4",
    chipBg: "rgba(224, 112, 180, 0.11)",
    chipBorder: "rgba(224, 112, 180, 0.30)",
    description:
      "Inspect all 4 pipeline stages across the 6-node execution graph — from student prompt through dual semantic + BM25 retrieval, cross-encoder reranking, Pydantic AI 2.80 capabilities, and A2UI widget composition.",
    telemetry: "4 pipeline stages · 6 nodes · ~1.4s p50",
    linkedNode: "query",
  },
];

type HybridChunk = {
  id: string;
  rank: number;
  courseCode: string;
  slideLabel: string;
  denseScore: string;
  bm25Score: string;
  excerpt: string;
};

type HybridQueryPreset = {
  id: HybridQueryId;
  label: string;
  query: string;
  latency: string;
  chunks: readonly HybridChunk[];
};

const HYBRID_QUERIES: readonly HybridQueryPreset[] = [
  {
    id: "wacc",
    label: "WACC weights",
    query: "Should I use book value or market value weights when computing WACC?",
    latency: "38ms",
    chunks: [
      {
        id: "val301-s04-p18",
        rank: 1,
        courseCode: "VAL-301",
        slideLabel: "Session 04 · Slide 18",
        denseScore: "0.94",
        bm25Score: "14.8",
        excerpt:
          "Cost of capital weights must always use market values of equity and debt — book values capture accounting history, not current capital claims.",
      },
      {
        id: "cf201-s06-p11",
        rank: 2,
        courseCode: "CF-201",
        slideLabel: "Session 06 · Slide 11",
        denseScore: "0.91",
        bm25Score: "13.2",
        excerpt:
          "Convert operating lease commitments into debt equivalents at the pre-tax cost of debt before computing D/(D+E) weights.",
      },
      {
        id: "cf201-s05-p22",
        rank: 3,
        courseCode: "CF-201",
        slideLabel: "Session 05 · Slide 22",
        denseScore: "0.87",
        bm25Score: "11.6",
        excerpt:
          "Estimate market value of untraded bank debt by treating total debt as a coupon bond discounted at the synthetic-rating pre-tax cost of debt.",
      },
    ],
  },
  {
    id: "country",
    label: "Country risk",
    query: "How do I estimate a country risk premium and lambda exposure for emerging markets?",
    latency: "41ms",
    chunks: [
      {
        id: "val301-s03-p14",
        rank: 1,
        courseCode: "VAL-301",
        slideLabel: "Session 03 · Slide 14",
        denseScore: "0.95",
        bm25Score: "15.4",
        excerpt:
          "Country Risk Premium = Sovereign Default Spread × (σ_equity / σ_country_bond), scaling sovereign bond risk up to equity market volatility.",
      },
      {
        id: "cf201-s04-p27",
        rank: 2,
        courseCode: "CF-201",
        slideLabel: "Session 04 · Slide 27",
        denseScore: "0.90",
        bm25Score: "12.9",
        excerpt:
          "A company's exposure (λ) to country risk depends on where it generates revenues and operates — not merely where its headquarters is incorporated.",
      },
      {
        id: "val301-s03-p09",
        rank: 3,
        courseCode: "VAL-301",
        slideLabel: "Session 03 · Slide 09",
        denseScore: "0.86",
        bm25Score: "10.7",
        excerpt:
          "When USD-denominated sovereign bonds trade thinly, substitute local-currency CDS spreads or Moody's sovereign ratings spreads.",
      },
    ],
  },
  {
    id: "fcff",
    label: "FCFF vs FCFE",
    query: "When should I discount FCFF at WACC instead of discounting FCFE at cost of equity?",
    latency: "35ms",
    chunks: [
      {
        id: "val301-s07-p06",
        rank: 1,
        courseCode: "VAL-301",
        slideLabel: "Session 07 · Slide 06",
        denseScore: "0.96",
        bm25Score: "16.1",
        excerpt:
          "FCFF = EBIT(1−t) − (CapEx − Depr) − ΔNon-cash WC; discount pre-debt operating cash flows at WACC to value the entire operating business.",
      },
      {
        id: "val301-s07-p12",
        rank: 2,
        courseCode: "VAL-301",
        slideLabel: "Session 07 · Slide 12",
        denseScore: "0.92",
        bm25Score: "14.0",
        excerpt:
          "Prefer FCFF when leverage ratios are shifting over the forecast horizon; FCFE requires explicitly modeling net debt issuances and repayments.",
      },
      {
        id: "acc101-d03-p19",
        rank: 3,
        courseCode: "ACC-101",
        slideLabel: "Deck 03 · Slide 19",
        denseScore: "0.85",
        bm25Score: "11.3",
        excerpt:
          "Bridge accrual net income to equity cash flow by adding back depreciation, subtracting reinvestment needs, and adding net new borrowing.",
      },
    ],
  },
];

type RerankCandidate = {
  id: string;
  courseCode: string;
  slideLabel: string;
  title: string;
  beforeRank: number;
  afterRank: number;
  score: number;
  kept: boolean;
  reason: string;
};

const RERANK_CANDIDATES: readonly RerankCandidate[] = [
  {
    id: "rr-1",
    courseCode: "VAL-301",
    slideLabel: "Session 04 · Slide 18",
    title: "Market-value vs. book-value WACC weights",
    beforeRank: 3,
    afterRank: 1,
    score: 0.98,
    kept: true,
    reason: "Promoted +2 · exact definition + weighting rule",
  },
  {
    id: "rr-2",
    courseCode: "CF-201",
    slideLabel: "Session 05 · Slide 24",
    title: "Estimating market value of bank debt & leases",
    beforeRank: 1,
    afterRank: 2,
    score: 0.95,
    kept: true,
    reason: "Kept · synthetic bond conversion procedure",
  },
  {
    id: "rr-3",
    courseCode: "VAL-301",
    slideLabel: "Session 04 · Slide 12",
    title: "Why current market claims beat historical book ratios",
    beforeRank: 6,
    afterRank: 3,
    score: 0.91,
    kept: true,
    reason: "Promoted +3 · cross-encoder semantic match",
  },
  {
    id: "rr-4",
    courseCode: "ACC-101",
    slideLabel: "Deck 01 · Slide 07",
    title: "Historical cost basis on accounting balance sheets",
    beforeRank: 2,
    afterRank: 4,
    score: 0.62,
    kept: false,
    reason: "Below illustrative τ = 0.80 demo cutoff · outside top-N",
  },
];

type GroundingSource = {
  id: "s1" | "s2";
  sourceTag: string;
  courseName: string;
  courseCode: string;
  slideLabel: string;
  heading: string;
  excerpt: string;
  telemetry: string;
};

const GROUNDING_SOURCES: readonly GroundingSource[] = [
  {
    id: "s1",
    sourceTag: "Slide Deck",
    courseName: "Valuation",
    courseCode: "VAL-301",
    slideLabel: "Valuation · Session 04 · Slide 18",
    heading: "Weights in Cost of Capital",
    excerpt:
      "Market value weights reflect what it costs to acquire the firm's capital claims today; book equity reflects historical retained earnings and buybacks.",
    telemetry: "Dense 0.94 · Rerank 0.98",
  },
  {
    id: "s2",
    sourceTag: "Slide Deck",
    courseName: "Corporate Finance",
    courseCode: "CF-201",
    slideLabel: "Corporate Finance · Session 05 · Slide 24",
    heading: "Converting Book Debt & Operating Leases",
    excerpt:
      "Treat untraded book debt as a single coupon bond using average maturity and interest expense, discounted at the synthetic-rating pre-tax cost of debt.",
    telemetry: "Dense 0.91 · Rerank 0.95",
  },
];

const CONFUSION_BREAKDOWN_NODES = [
  {
    role: "INPUT",
    title: "Today's Market Price",
    summary: "What investors would actually pay for equity and debt right now.",
    accent: "#8ab0ff",
  },
  {
    role: "DRIVER",
    title: "Blended Financing Rate",
    summary: "Think of WACC like the average interest rate on a coffee shop's equity + bank loan.",
    accent: "#3dd68c",
  },
  {
    role: "PITFALL",
    title: "Accounting Book Equity",
    summary: "Backward-looking ledger history — never use it to weight today's cost of capital.",
    accent: "#ff8b5d",
  },
] as const;

type WidgetPreset = {
  id: WidgetPresetId;
  label: string;
  debtWeight: number;
  costOfEquity: number;
  costOfDebt: number;
  taxRate: number;
  fcff: number;
  terminalGrowth: number;
  syntheticRating: string;
  note: string;
};

const WIDGET_PRESETS: readonly WidgetPreset[] = [
  {
    id: "base",
    label: "Base Case",
    debtWeight: 0.25,
    costOfEquity: 9.8,
    costOfDebt: 5.4,
    taxRate: 0.25,
    fcff: 120,
    terminalGrowth: 3.0,
    syntheticRating: "A+",
    note: "Balanced capital structure at 25% market debt weight",
  },
  {
    id: "high-leverage",
    label: "High Leverage",
    debtWeight: 0.45,
    costOfEquity: 10.9,
    costOfDebt: 6.0,
    taxRate: 0.25,
    fcff: 120,
    terminalGrowth: 3.0,
    syntheticRating: "BBB",
    note: "Tax shield lowers WACC before distress spreads dominate",
  },
  {
    id: "low-tax",
    label: "Low Tax",
    debtWeight: 0.25,
    costOfEquity: 9.8,
    costOfDebt: 5.4,
    taxRate: 0.12,
    fcff: 120,
    terminalGrowth: 3.0,
    syntheticRating: "A+",
    note: "12% marginal tax rate trims the interest tax shield",
  },
];

function computeValuation(preset: WidgetPreset) {
  const equityWeight = 1 - preset.debtWeight;
  const equityContribution = equityWeight * preset.costOfEquity;
  const afterTaxCostOfDebt = preset.costOfDebt * (1 - preset.taxRate);
  const debtContribution = preset.debtWeight * afterTaxCostOfDebt;
  const wacc = equityContribution + debtContribution;
  const impliedEvMillions = preset.fcff / ((wacc - preset.terminalGrowth) / 100);
  return {
    equityWeight,
    equityContribution,
    afterTaxCostOfDebt,
    debtContribution,
    wacc,
    impliedEvMillions,
  };
}

const BASE_VALUATION = computeValuation(WIDGET_PRESETS[0]);

type ChainNodeSpec = {
  id: ChainNodeId;
  label: string;
  shortMeta: string;
  x: number;
  y: number;
  w: number;
  h: number;
  accent: string;
  stageTag: string;
  latency: string;
  role: string;
  inputContract: string;
  outputContract: string;
  samplePayload: string;
};

const CHAIN_NODES: readonly ChainNodeSpec[] = [
  {
    id: "query",
    label: "Student Query",
    shortMeta: "embed · 18ms",
    x: 8,
    y: 96,
    w: 124,
    h: 52,
    accent: "#e070b4",
    stageTag: "01 · Ingress",
    latency: "~18ms p50",
    role: "Normalizes the student prompt, applies optional course/media filters, and dispatches parallel dense semantic and sparse/BM25 lexical searches.",
    inputContract: "question: string, moduleScope?: slug",
    outputContract: "llama-text-embed-v2[1024] + sparse / Okapi BM25 terms",
    samplePayload:
      '{ "query": "WACC market vs book weights", "course": "valuation", "candidates": 50 }',
  },
  {
    id: "dense",
    label: "Dense Vector",
    shortMeta: "1024d · 22ms",
    x: 164,
    y: 28,
    w: 132,
    h: 52,
    accent: "#8ab0ff",
    stageTag: "02a · Semantic",
    latency: "~22ms p50",
    role: "Retrieves top conceptual matches across indexed Damodaran slide decks, lecture transcripts, and chart descriptions via 1024-dim llama-text-embed-v2 vectors.",
    inputContract: "queryEmbedding: float32[1024] (llama-text-embed-v2)",
    outputContract: "ScoredChunk[50] (candidates: 50 · cosine)",
    samplePayload:
      '{ "model": "llama-text-embed-v2", "dims": 1024, "topHit": "val301-s04-p18", "cosine": 0.94, "candidates": 50 }',
  },
  {
    id: "bm25",
    label: "BM25 Lexical",
    shortMeta: "sparse · 16ms",
    x: 164,
    y: 164,
    w: 132,
    h: 52,
    accent: "#8ab0ff",
    stageTag: "02b · Lexical",
    latency: "~16ms p50",
    role: "Captures exact finance acronyms, equations, and slide numbers (WACC, FCFF, Hamada, λ) using Pinecone sparse (pinecone-sparse-english-v0) live or pure-Python Okapi BM25 offline.",
    inputContract: "pinecone-sparse-english-v0 | Okapi BM25 terms",
    outputContract: "ScoredChunk[50] (candidates: 50 + RRF k=60)",
    samplePayload:
      '{ "sparseModel": "pinecone-sparse-english-v0", "offline": "okapi-bm25", "topHit": "val301-s04-p18", "candidates": 50, "fusion": "rrf-k60" }',
  },
  {
    id: "rerank",
    label: "Neural Rerank",
    shortMeta: "top-N · 64ms",
    x: 328,
    y: 96,
    w: 132,
    h: 52,
    accent: "#b080f6",
    stageTag: "03 · Precision Gate",
    latency: "~64ms p50",
    role: "Runs a cross-encoder over the merged RRF pool (candidates: 50) to select the top reranked lecture excerpts (shown with an illustrative τ = 0.80 demo cutoff).",
    inputContract: "mergedCandidates: ScoredChunk[50]",
    outputContract: "topRerankedExcerpts: Chunk[≤4] (top-N)",
    samplePayload:
      '{ "candidates": 50, "kept": ["val301-s04-p18 (0.98)", "cf201-s05-p24 (0.95)"], "topReranked": 4, "demoCutoff": 0.80 }',
  },
  {
    id: "tutor",
    label: "Grounded Tutor",
    shortMeta: "cited · 720ms",
    x: 492,
    y: 28,
    w: 140,
    h: 52,
    accent: "#3dd68c",
    stageTag: "04a · Synthesis",
    latency: "~720ms p50",
    role: "Streams clean prose governed by Pydantic AI 2.80 capabilities (GroundingGuardrailCapability, PedagogyHooksCapability, AdaptiveConfusionCapability) — attaching verified slides to sources-surface or returning an honest refusal when out of syllabus.",
    inputContract: "verifiedContext + GroundingGuardrailCapability",
    outputContract: "cleanMarkdown + sources-surface + AdaptiveWidgetDirective?",
    samplePayload:
      '{ "surfaceId": "sources-surface", "sources": ["Valuation · Session 04 · Slide 18", "Corporate Finance · Session 05 · Slide 24"], "guardrail": "GroundingGuardrailCapability", "refused": false }',
  },
  {
    id: "a2ui",
    label: "A2UI Widgets",
    shortMeta: "Zod · 110ms",
    x: 492,
    y: 164,
    w: 140,
    h: 52,
    accent: "#ff8b5d",
    stageTag: "04b · Studio UI",
    latency: "~110ms p50",
    role: "Emits Zod-validated A2UI v1.0 JSON payloads over SSE to mount interactive calculators, matrices, quizzes, and slide decks.",
    inputContract: "tutorAnswer + trace.used_indices + damodaran_catalog",
    outputContract: "A2UISurfaceUpdate (widgets-surface)",
    samplePayload:
      '{ "surfaceId": "widgets-surface", "type": "ValuationCalculator", "preset": "wacc", "debtWeight": 0.25 }',
  },
];

type ChainEdgeSpec = {
  id: string;
  from: ChainNodeId;
  to: ChainNodeId;
  d: string;
  color: string;
};

const CHAIN_EDGES: readonly ChainEdgeSpec[] = [
  {
    id: "query-dense",
    from: "query",
    to: "dense",
    d: "M 132 122 C 150 122, 146 54, 164 54",
    color: "#8ab0ff",
  },
  {
    id: "query-bm25",
    from: "query",
    to: "bm25",
    d: "M 132 122 C 150 122, 146 190, 164 190",
    color: "#8ab0ff",
  },
  {
    id: "dense-rerank",
    from: "dense",
    to: "rerank",
    d: "M 296 54 C 314 54, 310 122, 328 122",
    color: "#b080f6",
  },
  {
    id: "bm25-rerank",
    from: "bm25",
    to: "rerank",
    d: "M 296 190 C 314 190, 310 122, 328 122",
    color: "#b080f6",
  },
  {
    id: "rerank-tutor",
    from: "rerank",
    to: "tutor",
    d: "M 460 122 C 478 122, 474 54, 492 54",
    color: "#3dd68c",
  },
  {
    id: "tutor-a2ui",
    from: "tutor",
    to: "a2ui",
    d: "M 562 80 C 562 114, 562 130, 562 164",
    color: "#ff8b5d",
  },
];

export function PrimitivesShowcase({
  sectionId = "how-it-works",
}: {
  sectionId?: string;
} = {}) {
  const baseId = useId();
  const [activeId, setActiveId] = useState<PrimitiveId>("hybrid");
  const [lastDetailId, setLastDetailId] = useState<DetailPrimitiveId>("hybrid");
  const [stageView, setStageView] = useState<StageView>("detail");

  // Stage-specific interactive state
  const [hybridQueryId, setHybridQueryId] = useState<HybridQueryId>("wacc");
  const [showDropped, setShowDropped] = useState<boolean>(true);
  const [groundingMode, setGroundingMode] = useState<GroundingMode>("on-syllabus");
  const [activeSourceId, setActiveSourceId] = useState<"s1" | "s2">("s1");
  const [widgetPresetId, setWidgetPresetId] = useState<WidgetPresetId>("base");
  const [selectedNodeId, setSelectedNodeId] = useState<ChainNodeId>("rerank");

  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activePrimitive =
    PRIMITIVES.find((item) => item.id === activeId) ?? PRIMITIVES[0];
  const effectiveView: StageView = activeId === "chain" ? "chain" : stageView;

  const activeHybridQuery =
    HYBRID_QUERIES.find((q) => q.id === hybridQueryId) ?? HYBRID_QUERIES[0];
  const activeWidgetPreset =
    WIDGET_PRESETS.find((p) => p.id === widgetPresetId) ?? WIDGET_PRESETS[0];
  const activeValuation = computeValuation(activeWidgetPreset);
  const selectedChainNode =
    CHAIN_NODES.find((node) => node.id === selectedNodeId) ?? CHAIN_NODES[0];

  function handleSelectPrimitive(id: PrimitiveId) {
    const matched = PRIMITIVES.find((item) => item.id === id);
    setActiveId(id);
    if (matched) {
      setSelectedNodeId(matched.linkedNode);
    }
    if (id === "chain") {
      setStageView("chain");
    } else {
      setLastDetailId(id);
      setStageView("detail");
    }
  }

  function handleStageViewToggle(nextView: StageView) {
    if (nextView === "detail" && activeId === "chain") {
      setActiveId(lastDetailId);
    }
    setStageView(nextView);
  }

  function handleAccordionKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const total = PRIMITIVES.length;
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown") {
      nextIndex = (index + 1) % total;
    } else if (event.key === "ArrowUp") {
      nextIndex = (index - 1 + total) % total;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = total - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      triggerRefs.current[nextIndex]?.focus();
    }
  }

  const keptCandidates = RERANK_CANDIDATES.filter((c) => c.kept);
  const droppedCandidates = RERANK_CANDIDATES.filter((c) => !c.kept);

  const waccDeltaBps = Math.round((activeValuation.wacc - BASE_VALUATION.wacc) * 100);
  const evDeltaMillions = Math.round(
    activeValuation.impliedEvMillions - BASE_VALUATION.impliedEvMillions,
  );
  const equitySharePct =
    (activeValuation.equityContribution / activeValuation.wacc) * 100;
  const debtSharePct = 100 - equitySharePct;

  return (
    <section
      id={sectionId}
      aria-label="How Diversified's grounded RAG pipeline works"
      className="rex-pane scoped-dark scroll-mt-[72px] px-[var(--pane-inset)] py-[clamp(3rem,6vw,5.25rem)]"
    >
      <div className="mx-auto w-full max-w-[1240px]">
        {/* Top Editorial Header */}
        <div className="max-w-[46rem]">
          <div className="flex flex-wrap items-center gap-3">
            <VisionPill>Grounded Finance Pipeline</VisionPill>
            <span className="font-mono text-[12px] tracking-[0.01em] text-[#a4adb8]">
              4 pipeline stages · 6-node DAG · illustrative trace
            </span>
          </div>

          <div className="rex-lead-in mt-5 font-display text-[clamp(1.45rem,2.35vw,2.05rem)] font-normal leading-[1.24] tracking-[-0.025em]">
            <h2 className="rex-lead-head">
              See how tutor answers trace back to Damodaran lectures.
            </h2>
            <p>
              Watch each question flow through 7-course hybrid retrieval, neural
              reranking, Pydantic AI 2.80 capabilities, and deterministic A2UI
              widget composition.
            </p>
          </div>
        </div>

        {/* Main 2-Column Primitives Grid */}
        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(280px,350px)_minmax(0,1fr)] lg:items-start lg:gap-10 xl:grid-cols-[minmax(320px,410px)_minmax(0,1fr)]">
          {/* LEFT COLUMN — 5-Row Single-Open Spring Accordion */}
          <div className="flex flex-col" role="presentation">
            {PRIMITIVES.map((item, idx) => {
              const isOpen = activeId === item.id;
              const triggerId = `${baseId}-primitive-trigger-${item.id}`;
              const panelId = `${baseId}-primitive-panel-${item.id}`;
              return (
                <div
                  key={item.id}
                  className={cn(
                    "border-b border-white/[0.10]",
                    idx === 0 && "border-t border-white/[0.10]",
                  )}
                >
                  <h3 className="m-0">
                    <button
                      ref={(el) => {
                        triggerRefs.current[idx] = el;
                      }}
                      type="button"
                      id={triggerId}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => handleSelectPrimitive(item.id)}
                      onKeyDown={(e) => handleAccordionKeyDown(e, idx)}
                      className="group flex w-full cursor-pointer items-center justify-between gap-3 py-4 text-left transition-colors duration-[180ms]"
                    >
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
                        <span
                          className={cn(
                            "font-mono text-[12px] tabular-nums transition-colors duration-[180ms]",
                            isOpen
                              ? "text-[#e6edf3]"
                              : "text-[#8f968b] group-hover:text-[#c6cac3]",
                          )}
                        >
                          {item.index}
                        </span>
                        <span
                          className={cn(
                            "font-display text-[17px] font-medium tracking-[-0.015em] transition-colors duration-[180ms]",
                            isOpen
                              ? "text-[#ececea]"
                              : "text-[#c6cac3] group-hover:text-[#ececea]",
                          )}
                        >
                          {item.title}
                        </span>
                        <span
                          className="inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] leading-[1.2] tracking-[0.01em]"
                          style={{
                            color: item.accent,
                            backgroundColor: item.chipBg,
                            borderColor: item.chipBorder,
                          }}
                        >
                          {item.chip}
                        </span>
                      </span>

                      <ChevronDown
                        aria-hidden="true"
                        data-open={isOpen ? "true" : "false"}
                        className={cn(
                          "rex-accordion-chevron h-4 w-4 shrink-0",
                          isOpen
                            ? "text-[#ececea]"
                            : "text-[#8f968b] group-hover:text-[#c6cac3]",
                        )}
                        strokeWidth={1.8}
                      />
                    </button>
                  </h3>

                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    aria-hidden={!isOpen}
                    data-open={isOpen ? "true" : "false"}
                    className="rex-accordion-panel"
                  >
                    <div>
                      <div className="pb-4 pl-[26px] pr-2 pt-0.5">
                        <p className="text-[14px] leading-[1.58] text-[#b4bbb0]">
                          {item.description}
                        </p>
                        <div className="mt-3 flex items-center gap-2 font-mono text-[11.5px] text-[#a4adb8]">
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.accent }}
                          />
                          <span>{item.telemetry}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* RIGHT COLUMN — Faded Dot-Grid Interactive Stage */}
          <div className="@container rex-dot-grid flex min-h-[430px] min-w-0 flex-col justify-between overflow-hidden rounded-[14px] border border-white/[0.10] bg-[#0a0d12] p-5 sm:p-6">
            {/* Stage Top Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.10] bg-[#13161b] px-3 py-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-[#3dd68c]"
                />
                <span className="font-mono text-[11.5px] text-[#a4adb8]">
                  {activePrimitive.index}
                </span>
                <span className="text-[12.5px] font-medium text-[#e6edf3]">
                  {activePrimitive.title}
                </span>
                <span
                  className="hidden font-mono text-[11px] sm:inline"
                  style={{ color: activePrimitive.accent }}
                >
                  · {activePrimitive.chip}
                </span>
              </div>

              <div
                role="group"
                aria-label="Pipeline visualization view"
                className="inline-flex items-center rounded-full border border-white/[0.10] bg-[#13161b] p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={effectiveView === "detail"}
                  onClick={() => handleStageViewToggle("detail")}
                  className={cn(
                    "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors duration-[160ms] sm:min-h-0 sm:py-1",
                    effectiveView === "detail"
                      ? "bg-[#ececea] text-[#0a0d12]"
                      : "text-[#a4adb8] hover:text-[#e6edf3]",
                  )}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stage detail</span>
                </button>
                <button
                  type="button"
                  aria-pressed={effectiveView === "chain"}
                  onClick={() => handleStageViewToggle("chain")}
                  className={cn(
                    "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors duration-[160ms] sm:min-h-0 sm:py-1",
                    effectiveView === "chain"
                      ? "bg-[#ececea] text-[#0a0d12]"
                      : "text-[#a4adb8] hover:text-[#e6edf3]",
                  )}
                >
                  <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Workflow chain</span>
                </button>
              </div>
            </div>

            {/* Stage Body */}
            <div className="mt-5 flex flex-1 flex-col justify-between gap-4">
              {effectiveView === "chain" ? (
                /* ── WORKFLOW CHAIN VIEW (Interactive Animated SVG DAG) ── */
                <div className="flex flex-1 flex-col justify-between gap-4">
                  <div className="overflow-x-auto rounded-[12px] border border-white/[0.08] bg-[#0d1117]/90 px-2 py-3 sm:px-3">
                    <svg
                      viewBox="0 0 640 245"
                      role="img"
                      aria-label="Finance RAG workflow chain diagram"
                      className="h-auto w-full min-w-[540px] select-none sm:min-w-0"
                    >
                      <title>Finance RAG workflow chain diagram</title>
                      {/* Subtle stage column labels */}
                      <text
                        x="70"
                        y="14"
                        textAnchor="middle"
                        fill="#a4adb8"
                        fontSize="8.8"
                        letterSpacing="0.08em"
                        fontFamily="var(--font-data), ui-monospace, monospace"
                      >
                        01 INPUT
                      </text>
                      <text
                        x="230"
                        y="14"
                        textAnchor="middle"
                        fill="#a4adb8"
                        fontSize="8.8"
                        letterSpacing="0.08em"
                        fontFamily="var(--font-data), ui-monospace, monospace"
                      >
                        02 HYBRID FUSION
                      </text>
                      <text
                        x="394"
                        y="14"
                        textAnchor="middle"
                        fill="#a4adb8"
                        fontSize="8.8"
                        letterSpacing="0.08em"
                        fontFamily="var(--font-data), ui-monospace, monospace"
                      >
                        03 RERANK GATE
                      </text>
                      <text
                        x="562"
                        y="14"
                        textAnchor="middle"
                        fill="#a4adb8"
                        fontSize="8.8"
                        letterSpacing="0.08em"
                        fontFamily="var(--font-data), ui-monospace, monospace"
                      >
                        04 OUTPUT SURFACES
                      </text>

                      {/* Animated Connecting Paths */}
                      {CHAIN_EDGES.map((edge) => {
                        const isConnected =
                          edge.from === selectedNodeId ||
                          edge.to === selectedNodeId;
                        return (
                          <g key={edge.id}>
                            <path
                              d={edge.d}
                              fill="none"
                              stroke="rgba(255,255,255,0.12)"
                              strokeWidth="1.5"
                            />
                            <path
                              d={edge.d}
                              fill="none"
                              stroke={edge.color}
                              strokeWidth={isConnected ? 2.1 : 1.5}
                              strokeOpacity={isConnected ? 1 : 0.65}
                              strokeLinecap="round"
                              className="rex-chain-edge-flow"
                            />
                          </g>
                        );
                      })}

                      {/* Six Interactive Pipeline Nodes */}
                      {CHAIN_NODES.map((node) => {
                        const isSelected = selectedNodeId === node.id;
                        return (
                          <g
                            key={node.id}
                            onClick={() => setSelectedNodeId(node.id)}
                            className="cursor-pointer"
                          >
                            {isSelected ? (
                              <rect
                                x={node.x - 2.5}
                                y={node.y - 2.5}
                                width={node.w + 5}
                                height={node.h + 5}
                                rx="12"
                                fill="none"
                                stroke={node.accent}
                                strokeOpacity="0.32"
                                strokeWidth="3"
                              />
                            ) : null}

                            <rect
                              x={node.x}
                              y={node.y}
                              width={node.w}
                              height={node.h}
                              rx="10"
                              fill="#1c1e1b"
                              stroke={
                                isSelected
                                  ? node.accent
                                  : "rgba(255,255,255,0.14)"
                              }
                              strokeWidth={isSelected ? 1.5 : 1}
                            />

                            {/* Subtle vertical accent marker */}
                            <rect
                              x={node.x + 1.5}
                              y={node.y + 10}
                              width="3"
                              height={node.h - 20}
                              rx="1.5"
                              fill={node.accent}
                              fillOpacity={isSelected ? 1 : 0.72}
                            />

                            {/* Green completion dot */}
                            <circle
                              cx={node.x + node.w - 11}
                              cy={node.y + 14}
                              r="3.2"
                              fill="#3dd68c"
                            />

                            {/* Node title */}
                            <text
                              x={node.x + 12}
                              y={node.y + 23}
                              fill="#e6edf3"
                              fontSize="11.4"
                              fontWeight="500"
                              fontFamily="var(--font-display), var(--font-ui), sans-serif"
                            >
                              {node.label}
                            </text>

                            {/* Node latency/meta sub-label */}
                            <text
                              x={node.x + 12}
                              y={node.y + 39}
                              fill="#a4adb8"
                              fontSize="9.6"
                              fontFamily="var(--font-data), ui-monospace, monospace"
                            >
                              {node.shortMeta}
                            </text>
                          </g>
                        );
                      })}

                      {/* Bottom micro caption */}
                      <text
                        x="320"
                        y="237"
                        textAnchor="middle"
                        fill="#a4adb8"
                        fontSize="9.2"
                        fontFamily="var(--font-data), ui-monospace, monospace"
                      >
                        RRF k=60 · Cross-Encoder Top-N (demo τ = 0.80) · A2UI v1.0 · Click any node to inspect telemetry
                      </text>
                    </svg>
                  </div>

                  {/* Accessible Node Selector Button Row */}
                  <div
                    role="group"
                    aria-label="Inspect pipeline nodes"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {CHAIN_NODES.map((node) => {
                      const isSelected = selectedNodeId === node.id;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedNodeId(node.id)}
                          className={cn(
                            "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-[150ms] sm:min-h-0 sm:py-1",
                            isSelected
                              ? "border-white/30 bg-[#1e2228] text-[#e6edf3]"
                              : "border-white/[0.09] bg-[#13161b] text-[#a4adb8] hover:border-white/20 hover:text-[#e6edf3]",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: node.accent }}
                          />
                          <span>{node.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Node Telemetry Inspector Card */}
                  <div
                    aria-live="polite"
                    className="rounded-[10px] border border-white/[0.10] bg-[#13161b] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="font-mono text-[11px]"
                          style={{ color: selectedChainNode.accent }}
                        >
                          {selectedChainNode.stageTag}
                        </span>
                        <span className="font-display text-[15px] font-medium text-[#e6edf3]">
                          {selectedChainNode.label}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3dd68c]/30 bg-[#3dd68c]/10 px-2.5 py-0.5 font-mono text-[11px] text-[#3dd68c]">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        {selectedChainNode.latency}
                      </span>
                    </div>

                    <p className="mt-2 text-[13px] leading-[1.55] text-[#c8d1dc]">
                      {selectedChainNode.role}
                    </p>

                    <div className="mt-3 grid grid-cols-1 gap-2 text-[11.5px] @[420px]:grid-cols-2">
                      <div className="min-w-0 break-words rounded-[8px] border border-white/[0.07] bg-[#0a0d12] px-3 py-2">
                        <span className="block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#a4adb8]">
                          Input contract
                        </span>
                        <span className="mt-0.5 block font-mono text-[#e6edf3]">
                          {selectedChainNode.inputContract}
                        </span>
                      </div>
                      <div className="min-w-0 break-words rounded-[8px] border border-white/[0.07] bg-[#0a0d12] px-3 py-2">
                        <span className="block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#a4adb8]">
                          Output contract
                        </span>
                        <span className="mt-0.5 block font-mono text-[#e6edf3]">
                          {selectedChainNode.outputContract}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2.5 rounded-[8px] border border-white/[0.07] bg-[#0a0d12] px-3 py-2.5">
                      <span className="block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#a4adb8]">
                        Sample payload
                      </span>
                      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11.5px] leading-[1.5] text-[#e6edf3]">
                        {selectedChainNode.samplePayload}
                      </pre>
                    </div>
                  </div>
                </div>
              ) : activeId === "hybrid" ? (
                /* ── STAGE 01: HYBRID RETRIEVAL DETAIL ── */
                <div className="flex flex-1 flex-col gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="group"
                      aria-label="Sample finance retrieval queries"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      {HYBRID_QUERIES.map((preset) => {
                        const isSelected = preset.id === hybridQueryId;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setHybridQueryId(preset.id)}
                            className={cn(
                              "min-h-[36px] cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors duration-[150ms] sm:min-h-0 sm:py-1",
                              isSelected
                                ? "border-[#8ab0ff]/55 bg-[#8ab0ff]/16 text-[#e6edf3]"
                                : "border-white/[0.10] bg-[#13161b] text-[#a4adb8] hover:border-white/25 hover:text-[#e6edf3]",
                            )}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <span className="font-mono text-[11.5px] text-[#a4adb8]">
                      Illustrative samples · RRF k=60 · {activeHybridQuery.latency}
                    </span>
                  </div>

                  {/* Unified 7-Course Corpus Summary Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#8ab0ff]/25 bg-[#0f1624] px-3.5 py-2.5 font-mono text-[11px] tabular-nums">
                    <span className="font-medium text-[#8ab0ff]">
                      7 unified Damodaran courses · hybrid semantic + lexical + RRF + cross-encoder
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-[#c8d1dc]">
                      <span>10,503 chunks</span>
                      <span aria-hidden="true" className="text-white/30">
                        ·
                      </span>
                      <span>2,772 manifest slide PNGs</span>
                      <span aria-hidden="true" className="text-white/30">
                        ·
                      </span>
                      <span>559 real Damodaran exams</span>
                    </div>
                  </div>

                  {/* Active Student Query Bar */}
                  <div className="flex items-start gap-2.5 rounded-[10px] border border-white/[0.09] bg-[#13161b] px-3.5 py-2.5">
                    <Search
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8ab0ff]"
                      aria-hidden="true"
                    />
                    <p className="text-[13px] leading-[1.45] text-[#e6edf3]">
                      {activeHybridQuery.query}
                    </p>
                  </div>

                  {/* 3 Retrieved Chunk Cards */}
                  <div className="flex flex-col gap-2.5">
                    {activeHybridQuery.chunks.map((chunk) => (
                      <article
                        key={chunk.id}
                        className="rounded-[10px] border border-white/[0.09] bg-[#13161b] p-3.5 transition-colors duration-[160ms] hover:border-white/[0.18]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-white/[0.08] px-1.5 font-mono text-[11px] font-medium text-[#e6edf3]">
                              #{chunk.rank}
                            </span>
                            <span className="rounded-[5px] border border-[#8ab0ff]/30 bg-[#8ab0ff]/12 px-2 py-0.5 font-mono text-[11px] font-medium text-[#8ab0ff]">
                              {chunk.courseCode}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-[#a4adb8]">
                              <FileText
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              {chunk.slideLabel}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                            <span className="rounded-full bg-[#0a0d12] px-2 py-0.5 text-[#8ab0ff]">
                              Dense {chunk.denseScore}
                            </span>
                            <span className="rounded-full bg-[#0a0d12] px-2 py-0.5 text-[#b080f6]">
                              BM25 {chunk.bm25Score}
                            </span>
                          </div>
                        </div>

                        <p className="mt-2 text-[13px] leading-[1.52] text-[#c8d1dc]">
                          “{chunk.excerpt}”
                        </p>
                      </article>
                    ))}
                  </div>
                </div>
              ) : activeId === "rerank" ? (
                /* ── STAGE 02: NEURAL RERANKING DETAIL ── */
                <div className="flex flex-1 flex-col gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-[11.5px] text-[#a4adb8]">
                      <SlidersHorizontal
                        className="h-3.5 w-3.5 text-[#b080f6]"
                        aria-hidden="true"
                      />
                      <span>Cross-encoder top-N pass · illustrative cutoff τ = 0.80</span>
                    </div>

                    <button
                      type="button"
                      aria-pressed={showDropped}
                      aria-controls={`${baseId}-rerank-dropped-panel`}
                      onClick={() => setShowDropped((prev) => !prev)}
                      className={cn(
                        "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors duration-[150ms] sm:min-h-0 sm:py-1",
                        showDropped
                          ? "border-[#b080f6]/50 bg-[#b080f6]/15 text-[#e6edf3]"
                          : "border-white/[0.12] bg-[#13161b] text-[#a4adb8] hover:border-white/25 hover:text-[#e6edf3]",
                      )}
                    >
                      {showDropped ? (
                        <Eye className="h-3.5 w-3.5 text-[#b080f6]" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Show dropped candidates</span>
                    </button>
                  </div>

                  {/* Before / After Promoted Candidates */}
                  <div className="flex flex-col gap-2.5">
                    {keptCandidates.map((item) => {
                      const delta = item.beforeRank - item.afterRank;
                      return (
                        <div
                          key={item.id}
                          className="rounded-[10px] border border-white/[0.09] bg-[#13161b] p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={cn(
                                  "rounded-[5px] px-2 py-0.5 font-mono text-[11px] tabular-nums",
                                  delta > 0
                                    ? "bg-[#3dd68c]/14 text-[#3dd68c]"
                                    : "bg-white/[0.07] text-[#a4adb8]",
                                )}
                              >
                                RRF #{item.beforeRank} → #{item.afterRank}
                              </span>
                              <span className="font-mono text-[11px] text-[#b080f6]">
                                {item.courseCode}
                              </span>
                              <span className="font-mono text-[11px] text-[#a4adb8]">
                                {item.slideLabel}
                              </span>
                            </div>
                            <span className="font-mono text-[12.5px] font-medium tabular-nums text-[#e6edf3]">
                              {item.score.toFixed(2)}
                            </span>
                          </div>

                          <p className="mt-1.5 text-[13px] font-medium text-[#e6edf3]">
                            {item.title}
                          </p>

                          {/* Horizontal #b080f6 relevance bar with illustrative 0.80 demo cutoff tick */}
                          <div className="relative mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                            <div
                              className="h-full rounded-full bg-[#b080f6] transition-[width] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                              style={{ width: `${Math.round(item.score * 100)}%` }}
                            />
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-0 left-[80%] w-px bg-white/40"
                            />
                          </div>

                          <p className="mt-1.5 font-mono text-[11px] text-[#a4adb8]">
                            {item.reason}
                          </p>
                        </div>
                      );
                    })}

                    {/* Smoothly collapsible dropped candidates */}
                    <div
                      id={`${baseId}-rerank-dropped-panel`}
                      aria-hidden={!showDropped}
                      data-open={showDropped ? "true" : "false"}
                      className="rex-accordion-panel"
                    >
                      <div>
                        <div className="flex flex-col gap-2.5 pt-0.5">
                          {droppedCandidates.map((item) => (
                            <div
                              key={item.id}
                              className="rounded-[10px] border border-dashed border-[#ff6369]/40 bg-[#171215] p-3.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-[5px] bg-[#ff6369]/15 px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#ff6369]">
                                    RRF #{item.beforeRank} → dropped
                                  </span>
                                  <span className="font-mono text-[11px] text-[#a4adb8]">
                                    {item.courseCode} · {item.slideLabel}
                                  </span>
                                </div>
                                <span className="font-mono text-[12px] font-medium tabular-nums text-[#ff6369]">
                                  {item.score.toFixed(2)} filtered
                                </span>
                              </div>

                              <p className="mt-1.5 text-[13px] font-medium text-[#c8d1dc]">
                                {item.title}
                              </p>

                              <div className="relative mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                                <div
                                  className="h-full rounded-full bg-[#b080f6]/45"
                                  style={{
                                    width: `${Math.round(item.score * 100)}%`,
                                  }}
                                />
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-y-0 left-[80%] w-px bg-[#ff6369]/70"
                                />
                              </div>

                              <p className="mt-1.5 font-mono text-[11px] text-[#a4adb8]">
                                {item.reason}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : activeId === "grounding" ? (
                /* ── STAGE 03: STRICT GROUNDING & PYDANTIC AI 2.80 CAPABILITIES DETAIL ── */
                <div className="flex flex-1 flex-col gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="group"
                      aria-label="Grounding mode comparison"
                      className="inline-flex flex-wrap items-center gap-0.5 rounded-2xl border border-white/[0.10] bg-[#13161b] p-0.5 sm:rounded-full"
                    >
                      <button
                        type="button"
                        aria-pressed={groundingMode === "on-syllabus"}
                        onClick={() => setGroundingMode("on-syllabus")}
                        className={cn(
                          "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-[150ms] sm:min-h-0 sm:px-3 sm:py-1",
                          groundingMode === "on-syllabus"
                            ? "border-[#3dd68c]/55 bg-[#3dd68c]/16 text-[#e6edf3]"
                            : "border-transparent text-[#a4adb8] hover:text-[#e6edf3]",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[#3dd68c]"
                        />
                        <span>On-Syllabus Teaching</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={groundingMode === "confusion-breaker"}
                        onClick={() => setGroundingMode("confusion-breaker")}
                        className={cn(
                          "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-[150ms] sm:min-h-0 sm:px-3 sm:py-1",
                          groundingMode === "confusion-breaker"
                            ? "border-[#b080f6]/60 bg-[#b080f6]/18 text-[#e6edf3]"
                            : "border-transparent text-[#a4adb8] hover:text-[#e6edf3]",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[#b080f6]"
                        />
                        <span>Confusion-Breaker Swap</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={groundingMode === "off-syllabus"}
                        onClick={() => setGroundingMode("off-syllabus")}
                        className={cn(
                          "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-[150ms] sm:min-h-0 sm:px-3 sm:py-1",
                          groundingMode === "off-syllabus"
                            ? "border-[#ff6369]/60 bg-[#ff6369]/18 text-[#e6edf3]"
                            : "border-transparent text-[#a4adb8] hover:text-[#e6edf3]",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[#ff6369]"
                        />
                        <span>Off-Syllabus Honest Refusal</span>
                        <span className="sr-only"> (Off-syllabus query)</span>
                      </button>
                    </div>

                    <span className="font-mono text-[11.5px] text-[#a4adb8]">
                      {groundingMode === "on-syllabus"
                        ? "GroundingGuardrailCapability · clean prose"
                        : groundingMode === "confusion-breaker"
                          ? "AdaptiveConfusionCapability · widget swap"
                          : "Evidence gate active"}
                    </span>
                  </div>

                  {groundingMode === "on-syllabus" ? (
                    <div className="flex flex-1 flex-col gap-3">
                      <div className="rounded-[10px] border border-white/[0.09] bg-[#13161b] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#a4adb8]">
                            Grounded Tutor Response
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#3dd68c]/35 bg-[#3dd68c]/12 px-2.5 py-0.5 font-mono text-[11px] text-[#3dd68c]">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            GroundingGuardrailCapability · Pass
                          </span>
                        </div>

                        <p className="mt-3 text-[13.5px] leading-[1.62] text-[#e6edf3]">
                          Cost of capital measures the opportunity cost of
                          raising capital today, so equity and debt must be
                          weighted by current market values rather than
                          accounting book values. For untraded bank loans or
                          operating leases, Damodaran converts book commitments
                          into market-value debt by discounting scheduled
                          payments at the synthetic-rating pre-tax cost of debt.
                        </p>

                        <p className="mt-2.5 font-mono text-[11px] text-[#a4adb8]">
                          Inline citation brackets stripped for natural reading · verified citations pinned below in{" "}
                          <span className="text-[#3dd68c]">sources-surface</span>
                        </p>
                      </div>

                      {/* Dedicated sources-surface Verified Slide Cards */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#a4adb8]">
                          <span>sources-surface · Verified Damodaran Corpus</span>
                          <span>2 primary slide cards attached</span>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 @[440px]:grid-cols-2">
                          {GROUNDING_SOURCES.map((source) => {
                            const isActive = activeSourceId === source.id;
                            return (
                              <button
                                key={source.id}
                                type="button"
                                aria-pressed={isActive}
                                onClick={() => setActiveSourceId(source.id)}
                                className={cn(
                                  "min-w-0 cursor-pointer rounded-[10px] border p-3.5 text-left transition-colors duration-[160ms]",
                                  isActive
                                    ? "border-[#3dd68c]/70 bg-[#101c17]"
                                    : "border-white/[0.09] bg-[#13161b] hover:border-white/25",
                                )}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                                    <span
                                      className={cn(
                                        "rounded-[4px] px-1.5 py-0.5 font-semibold",
                                        isActive
                                          ? "bg-[#3dd68c]/20 text-[#3dd68c]"
                                          : "bg-white/[0.08] text-[#e6edf3]",
                                      )}
                                    >
                                      {source.courseCode}
                                    </span>
                                    <span className="text-[#a4adb8]">
                                      {source.sourceTag}
                                    </span>
                                  </span>
                                  <span className="font-mono text-[10.5px] text-[#c8d1dc]">
                                    {source.slideLabel}
                                  </span>
                                </div>
                                <p className="mt-2 text-[12.5px] font-medium text-[#e6edf3]">
                                  {source.heading}
                                </p>
                                <p className="mt-1 text-[12px] leading-[1.5] text-[#c8d1dc]">
                                  “{source.excerpt}”
                                </p>
                                <p className="mt-2 font-mono text-[10.5px] text-[#a4adb8]">
                                  {source.telemetry}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : groundingMode === "confusion-breaker" ? (
                    /* Confusion-Breaker Swap: AdaptiveConfusionCapability -> ConceptBreakdownMap */
                    <div className="flex flex-1 flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#b080f6]/40 bg-[#171222] px-3.5 py-2.5">
                        <div className="inline-flex items-center gap-2 text-[12.5px] text-[#e6edf3]">
                          <HelpCircle
                            className="h-4 w-4 shrink-0 text-[#b080f6]"
                            aria-hidden="true"
                          />
                          <span>
                            Learner clicked:{" "}
                            <strong className="font-medium text-[#ececea]">
                              &ldquo;I don&apos;t understand&rdquo;
                            </strong>
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#b080f6]/45 bg-[#b080f6]/15 px-2.5 py-0.5 font-mono text-[11px] text-[#d4b6ff]">
                          AdaptiveConfusionCapability · Fired
                        </span>
                      </div>

                      {/* Emitted Directive Banner */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-white/[0.10] bg-[#13161b] px-3.5 py-2.5 font-mono text-[11.5px]">
                        <span className="text-[#c8d1dc]">
                          <span className="text-[#b080f6]">
                            AdaptiveWidgetDirective(widget=&quot;ConceptBreakdownMap&quot;)
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[#a4adb8]">
                          <span>ValuationCalculator</span>
                          <ArrowRight className="h-3 w-3 text-[#3dd68c]" aria-hidden="true" />
                          <span className="text-[#3dd68c]">ConceptBreakdownMap</span>
                        </span>
                      </div>

                      {/* Plain-English Tutor Reassurance */}
                      <div className="rounded-[10px] border border-white/[0.09] bg-[#13161b] p-3.5">
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#a4adb8]">
                          Simplified Analogy Response · simplification_angle: analogy_map
                        </span>
                        <p className="mt-2 text-[13px] leading-[1.58] text-[#e6edf3]">
                          Let&apos;s pause the formula and picture a neighborhood
                          coffee shop funded with $75k from owners and a $25k
                          bank loan. WACC is simply the blended annual return
                          both funding groups expect based on what their stakes
                          are worth today, not what an old receipt says.
                        </p>
                      </div>

                      {/* Visual ConceptBreakdownMap Preview */}
                      <div className="grid grid-cols-1 gap-2.5 @[440px]:grid-cols-3">
                        {CONFUSION_BREAKDOWN_NODES.map((node) => (
                          <div
                            key={node.title}
                            className="rounded-[10px] border border-white/[0.09] bg-[#13161b] p-3"
                          >
                            <span
                              className="inline-block font-mono text-[10px] font-semibold tracking-[0.06em]"
                              style={{ color: node.accent }}
                            >
                              {node.role}
                            </span>
                            <p className="mt-1 text-[12.5px] font-medium text-[#e6edf3]">
                              {node.title}
                            </p>
                            <p className="mt-1 text-[11.5px] leading-[1.45] text-[#c8d1dc]">
                              {node.summary}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    /* Off-syllabus Honest Refusal Card */
                    <div className="flex flex-1 flex-col justify-center gap-3">
                      <div className="flex items-center gap-2.5 rounded-[10px] border border-white/[0.09] bg-[#13161b] px-3.5 py-2.5">
                        <Search
                          className="h-3.5 w-3.5 shrink-0 text-[#a4adb8]"
                          aria-hidden="true"
                        />
                        <p className="text-[13px] text-[#e6edf3]">
                          What will AAPL stock close at tomorrow — should I buy call options?
                        </p>
                      </div>

                      <div className="rounded-[12px] border border-[#ff6369]/70 bg-[#1a1114] p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-2">
                            <ShieldX
                              className="h-4 w-4 text-[#ff7b82]"
                              aria-hidden="true"
                            />
                            <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.05em] text-[#ff7b82]">
                              Honest Refusal · Out of Corpus
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#3dd68c]/35 bg-[#0f1f19] px-2.5 py-0.5 font-mono text-[11px] text-[#3dd68c]">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            Refused · no ungrounded guess
                          </span>
                        </div>

                        <p className="mt-3 font-display text-[16px] font-medium leading-[1.35] text-[#e6edf3]">
                          No indexed course material covers live stock price
                          predictions.
                        </p>

                        <p className="mt-2 text-[13px] leading-[1.55] text-[#c8d1dc]">
                          The top candidate scored 0.14 on cross-encoder
                          grounding — well below the illustrative 0.80 demo
                          cutoff — so GroundingGuardrailCapability verified an
                          honest refusal and kept your study thread anchored to
                          intrinsic valuation principles instead of stock picks.
                        </p>

                        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/[0.08] pt-3 font-mono text-[11px] text-[#a4adb8]">
                          <span>Peak score: 0.14</span>
                          <span>Demo cutoff: τ ≥ 0.80</span>
                          <span>Chunks cited: 0</span>
                          <span>is_refusal: true</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* ── STAGE 04: A2UI WIDGET COMPOSER DETAIL ── */
                <div className="flex flex-1 flex-col gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="group"
                      aria-label="Valuation scenario presets"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      {WIDGET_PRESETS.map((preset) => {
                        const isSelected = preset.id === widgetPresetId;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setWidgetPresetId(preset.id)}
                            className={cn(
                              "min-h-[36px] cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors duration-[150ms] sm:min-h-0 sm:py-1",
                              isSelected
                                ? "border-[#ff8b5d]/60 bg-[#ff8b5d]/16 text-[#e6edf3]"
                                : "border-white/[0.10] bg-[#13161b] text-[#a4adb8] hover:border-white/25 hover:text-[#e6edf3]",
                            )}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-[#ff8b5d]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Illustrative inputs
                    </span>
                  </div>

                  {/* Split Mini-View: Illustrative JSON Sample Left + Live Calculator Right */}
                  <div className="grid flex-1 grid-cols-1 gap-3.5 @[520px]:grid-cols-2">
                    {/* Left: Illustrative JSON Payload */}
                    <div className="flex min-w-0 flex-col justify-between rounded-[10px] border border-white/[0.10] bg-[#13161b] p-3.5">
                      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                        <span className="font-mono text-[11px] text-[#a4adb8]">
                          a2ui/v1.0 · widgets-surface
                        </span>
                        <span className="rounded-[4px] bg-[#3dd68c]/14 px-1.5 py-0.5 font-mono text-[10.5px] text-[#3dd68c]">
                          JSON sample
                        </span>
                      </div>

                      <pre className="mt-2.5 overflow-x-auto font-mono text-[12px] leading-[1.65] text-[#e6edf3]">
                        <code>
                          {"{\n"}
                          {"  "}
                          <span className="text-[#8ab0ff]">&quot;type&quot;</span>
                          {": "}
                          <span className="text-[#c989fe]">
                            &quot;ValuationCalculator&quot;
                          </span>
                          {",\n"}
                          {"  "}
                          <span className="text-[#8ab0ff]">&quot;preset&quot;</span>
                          {": "}
                          <span className="text-[#c989fe]">&quot;wacc&quot;</span>
                          {",\n"}
                          {"  "}
                          <span className="text-[#8ab0ff]">&quot;debtWeight&quot;</span>
                          {": "}
                          <span className="text-[#ff8b5d]">
                            {activeWidgetPreset.debtWeight.toFixed(2)}
                          </span>
                          {",\n"}
                          {"  "}
                          <span className="text-[#8ab0ff]">&quot;costOfEquity&quot;</span>
                          {": "}
                          <span className="text-[#ff8b5d]">
                            {activeWidgetPreset.costOfEquity.toFixed(1)}
                          </span>
                          {",\n"}
                          {"  "}
                          <span className="text-[#8ab0ff]">&quot;costOfDebt&quot;</span>
                          {": "}
                          <span className="text-[#ff8b5d]">
                            {activeWidgetPreset.costOfDebt.toFixed(1)}
                          </span>
                          {",\n"}
                          {"  "}
                          <span className="text-[#8ab0ff]">&quot;taxRate&quot;</span>
                          {": "}
                          <span className="text-[#ff8b5d]">
                            {activeWidgetPreset.taxRate.toFixed(2)}
                          </span>
                          {",\n"}
                          {"  "}
                          <span className="text-[#8ab0ff]">&quot;fcff&quot;</span>
                          {": "}
                          <span className="text-[#ff8b5d]">
                            {activeWidgetPreset.fcff}
                          </span>
                          {"\n}"}
                        </code>
                      </pre>

                      <p className="mt-3 border-t border-white/[0.08] pt-2 font-mono text-[11px] text-[#a4adb8]">
                        {activeWidgetPreset.note}
                      </p>
                    </div>

                    {/* Right: Live WACC & Implied EV Readout */}
                    <div className="@container flex min-w-0 flex-col justify-between rounded-[10px] border border-white/[0.10] bg-[#13161b] p-4">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#a4adb8]">
                            Live Widget Output
                          </span>
                          <span className="rounded-full border border-white/[0.12] bg-[#0a0d12] px-2 py-0.5 font-mono text-[10.5px] text-[#e6edf3]">
                            Rating {activeWidgetPreset.syntheticRating}
                          </span>
                        </div>

                        <div className="mt-3.5 grid grid-cols-1 gap-2.5 @[230px]:grid-cols-2">
                          <div className="min-w-0 rounded-[8px] border border-white/[0.08] bg-[#0a0d12] p-3">
                            <span className="block font-mono text-[10.5px] uppercase tracking-[0.05em] text-[#a4adb8]">
                              WACC
                            </span>
                            <span className="mt-1 block font-mono text-[19px] font-semibold tabular-nums leading-none text-[#e6edf3] @[280px]:text-[22px]">
                              {activeValuation.wacc.toFixed(2)}%
                            </span>
                            <span
                              className={cn(
                                "mt-1.5 block font-mono text-[11px] tabular-nums",
                                waccDeltaBps === 0
                                  ? "text-[#a4adb8]"
                                  : waccDeltaBps < 0
                                    ? "text-[#3dd68c]"
                                    : "text-[#ff8b5d]",
                              )}
                            >
                              {waccDeltaBps === 0
                                ? "Baseline"
                                : `${waccDeltaBps > 0 ? "+" : ""}${waccDeltaBps} bps`}
                            </span>
                          </div>

                          <div className="min-w-0 rounded-[8px] border border-white/[0.08] bg-[#0a0d12] p-3">
                            <span className="block font-mono text-[10.5px] uppercase tracking-[0.05em] text-[#a4adb8]">
                              Implied EV
                            </span>
                            <span className="mt-1 block font-mono text-[19px] font-semibold tabular-nums leading-none text-[#e6edf3] @[280px]:text-[22px]">
                              ${(activeValuation.impliedEvMillions / 1000).toFixed(2)}B
                            </span>
                            <span
                              className={cn(
                                "mt-1.5 block font-mono text-[11px] tabular-nums",
                                evDeltaMillions === 0
                                  ? "text-[#a4adb8]"
                                  : evDeltaMillions > 0
                                    ? "text-[#3dd68c]"
                                    : "text-[#ff8b5d]",
                              )}
                            >
                              {evDeltaMillions === 0
                                ? "Baseline"
                                : `${evDeltaMillions > 0 ? "+$" : "-$"}${Math.abs(evDeltaMillions)}M`}
                            </span>
                          </div>
                        </div>

                        {/* Capital Cost Mix Bar */}
                        <div className="mt-4">
                          <div className="flex items-center justify-between font-mono text-[11px] text-[#a4adb8]">
                            <span>Capital cost contribution</span>
                            <span className="tabular-nums text-[#e6edf3]">
                              D/V {Math.round(activeWidgetPreset.debtWeight * 100)}%
                            </span>
                          </div>
                          <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                            <div
                              className="h-full bg-[#8ab0ff] transition-[width] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                              style={{ width: `${equitySharePct.toFixed(1)}%` }}
                            />
                            <div
                              className="h-full bg-[#ff8b5d] transition-[width] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                              style={{ width: `${debtSharePct.toFixed(1)}%` }}
                            />
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                            <span className="inline-flex items-center gap-1.5 text-[#8ab0ff]">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 rounded-full bg-[#8ab0ff]"
                              />
                              Equity {activeValuation.equityContribution.toFixed(2)}%
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[#ff8b5d]">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 rounded-full bg-[#ff8b5d]"
                              />
                              Debt(1−t) {activeValuation.debtContribution.toFixed(2)}%
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5 font-mono text-[11px] tabular-nums text-[#a4adb8]">
                        <span>FCFF₁ ${activeWidgetPreset.fcff}M · g 3.0%</span>
                        <span>
                          Kd(1−t) {activeValuation.afterTaxCostOfDebt.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
