"use client";

import {
  ArrowUpRight,
  BookOpen,
  Calculator,
  FileSearch,
  GitBranch,
  GraduationCap,
  Layers,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/components/workspace/cn";
import { findChunkElement } from "@/components/workspace/chunkLookup";
import { EVIDENCE_DRAWER_ID } from "@/components/workspace/EvidenceDrawer";
import { RagSurface } from "@/lib/a2ui/catalog";
import { SOURCES_SURFACE_ID, WIDGETS_SURFACE_ID, type Phase } from "@/lib/a2ui/schemas";
import type { RagChat, Turn } from "@/lib/a2ui/useRagChat";
import type { CourseModule } from "@/lib/curriculum/curriculum";
import { LessonWidgetProvider, type LessonWidgetContextValue } from "./WidgetInteractionBar";

export type RightPaneTab = "widgets" | "sources";

const PHASE_COPY: Record<Phase, { title: string; detail: string }> = {
  retrieving: {
    title: "Retrieving course passages",
    detail: "Searching indexed slides, lecture transcripts, and visual descriptions…",
  },
  reranking: {
    title: "Reranking grounded evidence",
    detail: "Scoring retrieved chunks with bge-reranker-v2-m3 to keep the highest-signal material…",
  },
  generating: {
    title: "Drafting grounded tutor explanation",
    detail: "Synthesizing a strictly cited response on the left pane…",
  },
  composing_ui: {
    title: "Composing interactive A2UI widgets",
    detail: "Building live calculators, matrices, formulas, slides, or quiz cards for this pane…",
  },
};

const QUICK_WIDGET_TRIGGERS = [
  {
    label: "WACC & DCF Calculator",
    icon: Calculator,
    prompt:
      "How do I compute the cost of capital (WACC) for a firm and then use it to discount free cash flows in a DCF valuation?",
  },
  {
    label: "Corporate Life Cycle Map",
    icon: GitBranch,
    prompt:
      "How do a firm's financing and dividend choices change as it moves through the corporate life cycle?",
  },
  {
    label: "Post-Class Quiz Card",
    icon: GraduationCap,
    prompt:
      "Quiz me on the cost of capital material from the post-class quizzes, one question at a time.",
  },
] as const;

type HeaderProps = {
  activeTab: RightPaneTab;
  onChangeTab: (tab: RightPaneTab) => void;
  widgetTurnCount: number;
  sourceTurnCount: number;
  turns: readonly Turn[];
  selectedTurnId: string | null;
  onSelectTurn: (turnId: string) => void;
};

/** Header bar inside the Right Pane of ResizableSplitPane. */
export function WidgetStageHeader({
  activeTab,
  onChangeTab,
  widgetTurnCount,
  sourceTurnCount,
  turns,
  selectedTurnId,
  onSelectTurn,
}: HeaderProps) {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
      <div className="flex items-center gap-1" role="tablist" aria-label="Stage view">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "widgets"}
          onClick={() => onChangeTab("widgets")}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors duration-[140ms]",
            activeTab === "widgets"
              ? "bg-[var(--fill)] text-[var(--on-fill)]"
              : "text-[var(--muted)] hover:bg-[var(--wash)] hover:text-[var(--ink)]",
          )}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Widgets</span>
          {widgetTurnCount > 0 ? (
            <span className="font-mono text-[11px] tabular-nums opacity-75">
              {widgetTurnCount}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-label="Evidence drawer"
          aria-selected={activeTab === "sources"}
          aria-expanded={activeTab === "sources"}
          aria-controls={EVIDENCE_DRAWER_ID}
          onClick={() => onChangeTab(activeTab === "sources" ? "widgets" : "sources")}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors duration-[140ms]",
            activeTab === "sources"
              ? "bg-[var(--fill)] text-[var(--on-fill)]"
              : "text-[var(--muted)] hover:bg-[var(--wash)] hover:text-[var(--ink)]",
          )}
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sources</span>
          {sourceTurnCount > 0 ? (
            <span className="font-mono text-[11px] tabular-nums opacity-75">
              {sourceTurnCount}
            </span>
          ) : null}
        </button>
      </div>

      {/* Turn Selector Pills when multi-turn */}
      {turns.length > 1 ? (
        <div
          role="group"
          aria-label="Select turn for widget stage"
          className="no-scrollbar flex max-w-[200px] items-center gap-1 overflow-x-auto"
        >
          {turns.map((turn, index) => {
            const active = turn.id === selectedTurnId;
            return (
              <button
                key={turn.id}
                type="button"
                aria-pressed={active}
                title={turn.question}
                onClick={() => onSelectTurn(turn.id)}
                className={cn(
                  "h-6 shrink-0 rounded-[5px] border px-1.5 font-mono text-[11px] tabular-nums transition-colors",
                  active
                    ? "border-[var(--ink)] bg-[var(--chosen)] font-semibold text-[var(--ink)]"
                    : "border-[var(--rule)] bg-[var(--paper)] text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]",
                )}
              >
                T{index + 1}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

type BodyProps = {
  activeTab: RightPaneTab;
  onChangeTab: (tab: RightPaneTab) => void;
  selectedTurn: Turn | null;
  sourceTurns: readonly Turn[];
  inspect: RagChat["inspect"];
  activeCourse: CourseModule | null;
  onTriggerPrompt: (prompt: string) => void;
  /** Inside a lesson: the lesson and step the widgets report to (enables "Share with Tutor"). */
  lessonContext?: LessonWidgetContextValue | null;
  /** Shown above the widgets, e.g. the "Try this experiment" banner or the mastery result. */
  stageTop?: ReactNode;
  /**
   * Shown with the selected turn's widgets, directly over them, and only while they are what the stage shows:
   * the "Adapted Visual Breakdown" pill of a widget the tutor swapped in for a confused learner.
   */
  widgetNote?: ReactNode;
  /** Shown instead of the selected turn's widgets, e.g. the mastery test. */
  stageOverride?: ReactNode;
  /** Shown instead of the default empty stage when there is no turn yet. */
  emptyState?: ReactNode;
};

/**
 * Right Pane Stage body hosting:
 * 1. Live A2UI widgets (`widgets-surface`) for the selected turn, with crisp empty/streaming states.
 * 2. Grounded Evidence (`sources-surface`, `id="evidence-drawer"`) with chunk scroll & flash highlight.
 */
export function WidgetStageBody({
  activeTab,
  onChangeTab,
  selectedTurn,
  sourceTurns,
  inspect,
  activeCourse,
  onTriggerPrompt,
  lessonContext = null,
  stageTop,
  widgetNote,
  stageOverride,
  emptyState,
}: BodyProps) {
  const sourcesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!inspect) return;
    const root = sourcesRef.current;
    if (!root) return;
    const target = findChunkElement(root, inspect.chunkId);
    if (!target) return;
    target.scrollIntoView?.({ block: "center", behavior: "smooth" });
    const card = target.closest<HTMLElement>("[data-widget]") ?? target;
    card.classList.remove("animate-chunk-flash");
    void card.offsetWidth;
    card.classList.add("animate-chunk-flash");
  }, [inspect]);

  const hasWidgets = Boolean(selectedTurn?.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const newestSources = [...sourceTurns].reverse();

  return (
    <div className="studio-scroll relative min-h-0 flex-1 overflow-y-auto p-4 @md:p-5">
      {/* ── WIDGETS TAB ─────────────────────────────────────────────── */}
      <div
        role="tabpanel"
        aria-label="Interactive widgets"
        hidden={activeTab !== "widgets"}
        className="flex min-w-0 flex-col gap-4"
      >
        {stageTop}
        {stageOverride ? (
          stageOverride
        ) : !selectedTurn && emptyState ? (
          emptyState
        ) : !selectedTurn ? (
          <div className="flex flex-col gap-6 py-4">
            <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--wash)] p-5">
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--blue)]">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>A2UI v1.0 Live Stage</span>
              </div>
              <h2 className="mt-2 font-display text-[24px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
                {activeCourse
                  ? `${activeCourse.title} widgets appear here.`
                  : "Interactive finance models appear here."}
              </h2>
              <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-[var(--muted)]">
                Ask any question on the left or launch a syllabus unit. Diversified composes live
                valuation calculators, sensitivity heatmaps, formula ledgers, quizzes, and cited
                slides directly into this resizable pane.
              </p>

              {activeCourse ? (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {activeCourse.defaultWidgets.map((widgetName) => (
                    <span
                      key={widgetName}
                      className="rounded-[6px] border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)]"
                    >
                      {widgetName}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            <div>
              <p className="mb-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
                Try generating a widget now
              </p>
              <div className="grid grid-cols-1 gap-2.5 @lg:grid-cols-3">
                {QUICK_WIDGET_TRIGGERS.map(({ label, icon: Icon, prompt }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onTriggerPrompt(prompt)}
                    className="group flex flex-col items-start justify-between gap-3 rounded-[8px] border border-[var(--line)] bg-[var(--paper)] p-3.5 text-left transition-colors duration-[140ms] hover:border-[var(--ink)] hover:bg-[var(--wash)]"
                  >
                    <div className="flex w-full items-center justify-between">
                      <Icon
                        className="h-4 w-4 text-[var(--ink-2)] transition-colors group-hover:text-[var(--blue)]"
                        aria-hidden="true"
                      />
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-[var(--faint)] transition-colors group-hover:text-[var(--ink)]"
                        aria-hidden="true"
                      />
                    </div>
                    <span className="font-display text-[15px] font-semibold leading-snug text-[var(--ink)]">
                      {label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : hasWidgets ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-2">
              <p className="min-w-0 truncate text-[12.5px] text-[var(--muted)]">
                <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink)]">
                  Active turn:
                </span>{" "}
                {selectedTurn.question}
              </p>
              {selectedTurn.sources ? (
                <button
                  type="button"
                  onClick={() => onChangeTab("sources")}
                  className="shrink-0 font-mono text-[11px] font-medium text-[var(--blue)] hover:underline"
                >
                  Inspect {selectedTurn.sources.chunks.length} sources →
                </button>
              ) : null}
            </div>

            {/*
              Keyed by the turn, so a turn's widgets (a simpler one swapped in for a confused learner, the next
              concept's) enter with a short fade instead of popping in. The fade is the element's own first frame
              (@starting-style), so nothing moves; under prefers-reduced-motion there is no transition at all.
            */}
            <div
              key={selectedTurn.id}
              className="flex min-w-0 flex-col gap-4 transition-opacity duration-300 ease-out motion-reduce:transition-none starting:opacity-0"
            >
              {widgetNote}
              <section aria-label="Rendered A2UI widgets" className="flex min-w-0 flex-col gap-4">
                {lessonContext ? (
                  <LessonWidgetProvider value={lessonContext}>
                    <RagSurface processor={selectedTurn.processor} surfaceId={WIDGETS_SURFACE_ID} />
                  </LessonWidgetProvider>
                ) : (
                  <RagSurface processor={selectedTurn.processor} surfaceId={WIDGETS_SURFACE_ID} />
                )}
              </section>
            </div>
          </>
        ) : selectedTurn.status === "streaming" ? (
          <div className="flex flex-col gap-4 rounded-[10px] border border-[var(--line)] bg-[var(--wash)] p-5">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--blue)]">
              <span className="h-2 w-2 rounded-full bg-[var(--blue)] motion-safe:animate-pulse" />
              <span>Pipeline Running</span>
            </div>
            <div>
              <h3 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                {PHASE_COPY[selectedTurn.phase ?? "retrieving"].title}
              </h3>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--muted)]">
                {PHASE_COPY[selectedTurn.phase ?? "retrieving"].detail}
              </p>
            </div>
            <div className="grid gap-3 pt-2 @md:grid-cols-2" aria-hidden="true">
              <div className="h-28 rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] motion-safe:animate-pulse" />
              <div className="h-28 rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] motion-safe:animate-pulse" />
            </div>
          </div>
        ) : selectedTurn.answer?.refusal ? (
          <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--wash)] p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
              Off-corpus refusal
            </p>
            <h3 className="mt-1.5 font-display text-[19px] font-semibold text-[var(--ink)]">
              No widgets composed for this turn
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--muted)]">
              The indexed course corpus does not cover this question. Try switching courses or
              removing a source filter to broaden retrieval.
            </p>
          </div>
        ) : (
          <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--wash)] p-5">
            <div className="flex items-center gap-2 text-[var(--muted)]">
              <FileSearch className="h-4 w-4" aria-hidden="true" />
              <span className="font-mono text-[11px] uppercase tracking-[0.08em]">
                Text-only explanation
              </span>
            </div>
            <h3 className="mt-2 font-display text-[19px] font-semibold text-[var(--ink)]">
              No interactive widget attached to this turn
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--muted)]">
              Ask for a calculator, sensitivity matrix, formula breakdown, comparison table, or quiz
              to render an interactive widget here.
            </p>
            {selectedTurn.sources ? (
              <button
                type="button"
                onClick={() => onChangeTab("sources")}
                className="mt-4 inline-flex h-8 items-center rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-3 text-[13px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
              >
                View grounded sources ({selectedTurn.sources.chunks.length}) →
              </button>
            ) : null}
          </div>
        )}
      </div>

      {/* ── SOURCES TAB (id="evidence-drawer") ──────────────────────── */}
      <aside
        id={EVIDENCE_DRAWER_ID}
        ref={sourcesRef}
        hidden={activeTab !== "sources"}
        aria-label="Grounded evidence"
        className="flex min-w-0 flex-col gap-5"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] pb-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
              Grounded Evidence
            </p>
            <h2 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
              Cited course slides, lectures &amp; excerpts
            </h2>
          </div>
          <button
            type="button"
            aria-label="Back to widgets"
            onClick={() => onChangeTab("widgets")}
            className="inline-flex h-7 shrink-0 items-center rounded-[6px] border border-[var(--line)] bg-[var(--paper)] px-2.5 text-[12px] font-medium text-[var(--ink-2)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
          >
            Widgets
          </button>
        </div>

        {newestSources.length === 0 ? (
          <p className="text-[14px] leading-relaxed text-[var(--muted)]">
            No sources yet. Ask a question in the RAG Tutor pane and the exact course slides,
            transcripts, and visual chunks backing the answer will appear here.
          </p>
        ) : (
          newestSources.map((turn) => (
            <section
              key={turn.id}
              aria-label={`Sources for ${turn.question}`}
              className="flex min-w-0 flex-col gap-3 border-t border-[var(--rule)] pt-4 first:border-t-0 first:pt-0"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="line-clamp-2 break-words font-display text-[16px] font-semibold text-[var(--ink)]">
                  {turn.question}
                </h3>
                {turn.sources ? (
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                    {turn.sources.used_indices.length}/{turn.sources.chunks.length} used
                  </span>
                ) : null}
              </div>
              <RagSurface processor={turn.processor} surfaceId={SOURCES_SURFACE_ID} />
            </section>
          ))
        )}
      </aside>
    </div>
  );
}
