"use client";

import { useMemo, useState } from "react";
import {
  INITIAL_MACRO_NAMES,
  VisualRenderer,
  type InitialMacroName,
} from "@/components/visuals";
import type {
  ChartMode,
  VisualAction,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import {
  CLINIC_INTERACTIVE_SNAPSHOT,
  FILING_AND_FLOW_SNAPSHOT,
  INVALID_VISUAL_SURFACE_DEMO,
  SORTER_AND_DECISION_SNAPSHOT,
  computeClinicDemo,
  makeChartShowcaseSnapshot,
} from "./visualsFixtures";

const CHART_MODES: ReadonlyArray<{ mode: ChartMode; label: string }> = [
  { mode: "grouped", label: "Grouped" },
  { mode: "waterfall", label: "Waterfall" },
  { mode: "diverging", label: "Diverging" },
  { mode: "timeline", label: "Timeline" },
  { mode: "line_curve", label: "Line curve" },
];

export interface VisualsShowcaseProps {
  /** Backend macro preview endpoint prefix (connected when #94 merges). */
  macroEndpointBase?: string;
}

export function VisualsShowcase({
  macroEndpointBase = "/api/bff/api/dev/visuals/macros",
}: VisualsShowcaseProps) {
  const [chartMode, setChartMode] = useState<ChartMode>("grouped");
  const [actions, setActions] = useState<VisualAction[]>([]);

  const [selectedMacro, setSelectedMacro] = useState<InitialMacroName | null>(null);
  const [macroLoading, setMacroLoading] = useState(false);
  const [macroSnapshot, setMacroSnapshot] = useState<VisualSurfaceSnapshot | null>(null);
  const [macroError, setMacroError] = useState<string | null>(null);

  const chartSnapshot = useMemo(
    () => makeChartShowcaseSnapshot(chartMode),
    [chartMode],
  );

  const handleLoadMacro = async (macroName: InitialMacroName) => {
    setSelectedMacro(macroName);
    setMacroLoading(true);
    setMacroError(null);
    setMacroSnapshot(null);

    try {
      const response = await fetch(
        `${macroEndpointBase}/${encodeURIComponent(macroName)}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        setMacroError(
          `Macro "${macroName}" returned HTTP ${response.status}. Connect #94 backend macro endpoint to preview live server output.`,
        );
        return;
      }
      const payload = (await response.json()) as {
        snapshot?: VisualSurfaceSnapshot;
      } & Partial<VisualSurfaceSnapshot>;
      const candidate =
        payload.snapshot ??
        (payload.surface_id ? (payload as VisualSurfaceSnapshot) : null);
      if (!candidate) {
        setMacroError(`Macro "${macroName}" returned an unrecognized response shape.`);
        return;
      }
      setMacroSnapshot(candidate);
    } catch (err) {
      setMacroError(
        err instanceof Error ? err.message : `Failed to fetch macro "${macroName}".`,
      );
    } finally {
      setMacroLoading(false);
    }
  };

  return (
    <section
      id="visual-primitives"
      aria-labelledby="visual-primitives-heading"
      className="scroll-mt-20 space-y-8 border-b border-[var(--rule)] pb-10"
    >
      <div className="space-y-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
          Diversified v2 · Native React 19 A2UI v1.0 Renderer
        </p>
        <h2
          id="visual-primitives-heading"
          className="font-display text-[24px] font-semibold tracking-[-0.025em]"
        >
          10 Visual Primitives &amp; Live Server Macro Preview
        </h2>
        <p className="max-w-[760px] text-[14px] leading-[1.55] text-[var(--ink-2)]">
          Zero third-party chart or state libraries. Every number binds strictly to{" "}
          <span className="font-mono">/computed/*</span>, learner controls write locally to{" "}
          <span className="font-mono">/inputs/*</span> at 60 fps, and finance abbreviations expand
          into plain English automatically.
        </p>
      </div>

      {/* 1. Interactive local-first clinic surface: VisualStage + MetricStrip + EquationBar + ControlGroup + Callout */}
      <div className="space-y-2">
        <h3 className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
          VisualStage · MetricStrip · EquationBar · ControlGroup · Callout (60 fps local math)
        </h3>
        <VisualRenderer
          snapshot={CLINIC_INTERACTIVE_SNAPSHOT}
          localCalculator={computeClinicDemo}
        />
      </div>

      {/* 2. FlowDiagram + ComparisonTable (Filing Table tagging + cross-statement flow_links) */}
      <div className="space-y-2">
        <h3 className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
          FlowDiagram · ComparisonTable (Filing Table mode + cross-statement links)
        </h3>
        <VisualRenderer snapshot={FILING_AND_FLOW_SNAPSHOT} />
      </div>

      {/* 3. ChartSeries: all 5 pure SVG chart modes */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
            ChartSeries (5 Pure SVG Modes)
          </h3>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chart display mode">
            {CHART_MODES.map(({ mode, label }) => {
              const active = chartMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setChartMode(mode)}
                  className="rounded-full border px-3 py-1 text-[12px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? "var(--fin-equity)" : "var(--pane)",
                    borderColor: active ? "var(--fin-equity)" : "var(--rule)",
                    color: active ? "#ffffff" : "var(--ink-2)",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <VisualRenderer snapshot={chartSnapshot} />
      </div>

      {/* 4. ConceptSorter + DecisionPrompt + Emitted Action Log */}
      <div className="space-y-3">
        <h3 className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
          ConceptSorter · DecisionPrompt (A2UI Action Emission)
        </h3>
        <VisualRenderer
          snapshot={SORTER_AND_DECISION_SNAPSHOT}
          onAction={(action) => setActions((prev) => [action, ...prev].slice(0, 5))}
        />
        {actions.length > 0 ? (
          <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-3 font-mono text-[11.5px] text-[var(--ink-2)]">
            <p className="mb-1.5 text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
              Emitted A2UI Actions ({actions.length})
            </p>
            <pre className="overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(actions[0], null, 2)}
            </pre>
          </div>
        ) : null}
      </div>

      {/* 5. Invalid A2UI Surface Safety Check */}
      <div className="space-y-2">
        <h3 className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
          Strict Zod + /computed/* Validation Safety Card
        </h3>
        <VisualRenderer snapshot={INVALID_VISUAL_SURFACE_DEMO} />
      </div>

      {/* 6. Live Backend @macro Preview Panel (ready for #94) */}
      <div className="space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4">
        <div className="space-y-1">
          <h3 className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
            Server @macro Live Preview ({INITIAL_MACRO_NAMES.length} Class 1 &amp; Lab Macros)
          </h3>
          <p className="text-[13px] text-[var(--ink-2)]">
            Click any registered macro name to fetch its live server-generated surface from{" "}
            <span className="font-mono">{macroEndpointBase}/:name</span>.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {INITIAL_MACRO_NAMES.map((macroName) => {
            const active = selectedMacro === macroName;
            return (
              <button
                key={macroName}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  void handleLoadMacro(macroName);
                }}
                className="rounded-full border px-3 py-1 font-mono text-[11.5px] transition-colors"
                style={{
                  backgroundColor: active ? "var(--fin-equity)" : "var(--paper)",
                  borderColor: active ? "var(--fin-equity)" : "var(--rule)",
                  color: active ? "#ffffff" : "var(--ink-2)",
                }}
              >
                {macroName}
              </button>
            );
          })}
        </div>

        {macroLoading ? (
          <p className="font-mono text-[12px] text-[var(--muted)]">
            Loading {selectedMacro}...
          </p>
        ) : macroError ? (
          <p
            role="status"
            className="rounded-[10px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-3 py-2 font-mono text-[12px] text-[var(--fin-debt-ink)]"
          >
            {macroError}
          </p>
        ) : macroSnapshot ? (
          <VisualRenderer snapshot={macroSnapshot} />
        ) : null}
      </div>
    </section>
  );
}
