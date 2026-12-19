"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  INITIAL_MACRO_NAMES,
  VisualRenderer,
} from "@/components/visuals";
import type {
  DevVisualMacroPreview,
  DevVisualMacroPreviewRequest,
  DevVisualMacrosResponse,
} from "@/generated/api";
import type {
  ChartMode,
  VisualAction,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { buildMacroPreviewParams, readMacroApiError } from "./macroPreviewParams";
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

type MacroSelection = "all" | string;
type WireRenderMode = "snapshot" | "envelopes";

export interface VisualsShowcaseProps {
  /** Backend macro catalog & preview endpoint prefix (#94). */
  macroEndpointBase?: string;
  /** Debounce delay (ms) for interactive POST /{macro_name}/preview updates. */
  previewDebounceMs?: number;
}

export function VisualsShowcase({
  macroEndpointBase = "/api/bff/api/dev/visuals/macros",
  previewDebounceMs = 150,
}: VisualsShowcaseProps) {
  const [chartMode, setChartMode] = useState<ChartMode>("grouped");
  const [actions, setActions] = useState<VisualAction[]>([]);

  const [catalogMeta, setCatalogMeta] = useState<{
    catalogId: string;
    primitiveCount: number;
    caps: DevVisualMacrosResponse["cognitive_caps"];
  } | null>(null);
  const [macroOrder, setMacroOrder] = useState<string[]>([...INITIAL_MACRO_NAMES]);
  const [macrosByName, setMacrosByName] = useState<Record<string, DevVisualMacroPreview>>({});
  const [selectedMacro, setSelectedMacro] = useState<MacroSelection>(INITIAL_MACRO_NAMES[0]);
  const [renderMode, setRenderMode] = useState<WireRenderMode>("snapshot");
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [previewPendingFor, setPreviewPendingFor] = useState<string | null>(null);
  const [macroError, setMacroError] = useState<string | null>(null);

  const debounceTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const requestSeqRef = useRef<Map<string, number>>(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const timers = debounceTimersRef.current;
    return () => {
      mountedRef.current = false;
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const chartSnapshot = useMemo(
    () => makeChartShowcaseSnapshot(chartMode),
    [chartMode],
  );

  const applyCatalogResponse = useCallback((data: DevVisualMacrosResponse) => {
    const nextByName: Record<string, DevVisualMacroPreview> = {};
    const nextOrder: string[] = [];
    for (const item of data.macros ?? []) {
      nextByName[item.name] = item;
      nextOrder.push(item.name);
    }
    setCatalogMeta({
      catalogId: data.catalog_id,
      primitiveCount: data.primitives?.length ?? 0,
      caps: data.cognitive_caps ?? [],
    });
    setMacrosByName(nextByName);
    if (nextOrder.length > 0) {
      setMacroOrder(nextOrder);
      setSelectedMacro((prev) =>
        prev === "all" || nextByName[prev] ? prev : nextOrder[0],
      );
    }
  }, []);

  const fetchCatalogFromServer = useCallback(async () => {
    try {
      const response = await fetch(macroEndpointBase, { cache: "no-store" });
      if (!response.ok) {
        const message = await readMacroApiError(
          response,
          `GET ${macroEndpointBase}`,
        );
        if (mountedRef.current) setMacroError(message);
        return;
      }
      const data = (await response.json()) as DevVisualMacrosResponse;
      if (!mountedRef.current) return;
      applyCatalogResponse(data);
      setMacroError(null);
    } catch (err) {
      if (mountedRef.current) {
        setMacroError(
          err instanceof Error
            ? err.message
            : `Failed to fetch server macros from ${macroEndpointBase}.`,
        );
      }
    } finally {
      if (mountedRef.current) setCatalogLoading(false);
    }
  }, [applyCatalogResponse, macroEndpointBase]);

  useEffect(() => {
    let active = true;
    async function loadInitialCatalog() {
      try {
        const response = await fetch(macroEndpointBase, { cache: "no-store" });
        if (!active) return;
        if (!response.ok) {
          const message = await readMacroApiError(
            response,
            `GET ${macroEndpointBase}`,
          );
          if (active) setMacroError(message);
          return;
        }
        const data = (await response.json()) as DevVisualMacrosResponse;
        if (!active) return;
        applyCatalogResponse(data);
        setMacroError(null);
      } catch (err) {
        if (active) {
          setMacroError(
            err instanceof Error
              ? err.message
              : `Failed to fetch server macros from ${macroEndpointBase}.`,
          );
        }
      } finally {
        if (active) setCatalogLoading(false);
      }
    }
    void loadInitialCatalog();
    return () => {
      active = false;
    };
  }, [applyCatalogResponse, macroEndpointBase]);

  const handleReloadCatalog = () => {
    setCatalogLoading(true);
    setMacroError(null);
    void fetchCatalogFromServer();
  };

  const fetchMacroPreview = useCallback(
    async (macroName: string, params: Record<string, unknown>) => {
      const nextSeq = (requestSeqRef.current.get(macroName) ?? 0) + 1;
      requestSeqRef.current.set(macroName, nextSeq);
      setPreviewPendingFor(macroName);
      setMacroError(null);

      try {
        const body: DevVisualMacroPreviewRequest = { params };
        const response = await fetch(
          `${macroEndpointBase}/${encodeURIComponent(macroName)}/preview`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
            cache: "no-store",
          },
        );
        if (!response.ok) {
          const message = await readMacroApiError(
            response,
            `Macro "${macroName}" preview`,
          );
          if (mountedRef.current && requestSeqRef.current.get(macroName) === nextSeq) {
            setMacroError(message);
          }
          return;
        }
        const preview = (await response.json()) as DevVisualMacroPreview;
        if (!mountedRef.current || requestSeqRef.current.get(macroName) !== nextSeq) {
          return;
        }
        setMacrosByName((prev) => ({ ...prev, [preview.name]: preview }));
      } catch (err) {
        if (mountedRef.current && requestSeqRef.current.get(macroName) === nextSeq) {
          setMacroError(
            err instanceof Error
              ? err.message
              : `Failed to preview macro "${macroName}".`,
          );
        }
      } finally {
        if (mountedRef.current && requestSeqRef.current.get(macroName) === nextSeq) {
          setPreviewPendingFor((curr) => (curr === macroName ? null : curr));
        }
      }
    },
    [macroEndpointBase],
  );

  const handleSelectMacro = (macroName: MacroSelection) => {
    setSelectedMacro(macroName);
    setMacroError(null);
    if (macroName !== "all" && !macrosByName[macroName]) {
      void fetchMacroPreview(macroName, {});
    }
  };

  const handleLiveMacroInputChange = useCallback(
    (
      preview: DevVisualMacroPreview,
      path: string,
      updatedSnapshot: VisualSurfaceSnapshot | null,
    ) => {
      const nextParams = buildMacroPreviewParams(preview, updatedSnapshot, path);
      const existingTimer = debounceTimersRef.current.get(preview.name);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        debounceTimersRef.current.delete(preview.name);
        void fetchMacroPreview(preview.name, nextParams);
      }, previewDebounceMs);
      debounceTimersRef.current.set(preview.name, timer);
    },
    [fetchMacroPreview, previewDebounceMs],
  );

  const visibleMacros = useMemo<DevVisualMacroPreview[]>(() => {
    if (selectedMacro === "all") {
      return macroOrder
        .map((name) => macrosByName[name])
        .filter((item): item is DevVisualMacroPreview => Boolean(item));
    }
    const single = macrosByName[selectedMacro];
    return single ? [single] : [];
  }, [macroOrder, macrosByName, selectedMacro]);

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
                  className="rounded-full border px-3 py-1 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                  style={{
                    backgroundColor: active ? "var(--btn-primary-solid)" : "var(--pane)",
                    borderColor: active ? "var(--btn-primary-solid)" : "var(--rule)",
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
            <pre className="overflow-x-auto whitespace-pre-wrap break-words">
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

      {/* 6. Live Backend @macro Preview Panel (#94 GET /macros + POST /{name}/preview) */}
      <div className="min-w-0 space-y-4 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h3 className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
              Server @macro Live Preview ({macroOrder.length} Class 1 &amp; Lab Macros)
            </h3>
            <p className="break-words text-[13px] text-[var(--ink-2)]">
              Hydrated from <span className="font-mono">GET {macroEndpointBase}</span>; moving
              controls re-runs server math via{" "}
              <span className="font-mono">POST {macroEndpointBase}/:name/preview</span>.
            </p>
            {catalogMeta ? (
              <p className="font-mono text-[11px] text-[var(--muted)]">
                catalog {catalogMeta.catalogId} · {catalogMeta.primitiveCount} primitives ·{" "}
                {catalogMeta.caps
                  .map(
                    (cap) =>
                      `${cap.mode} ≤${cap.max_stage_blocks}b/${cap.max_controls}c`,
                  )
                  .join(" · ")}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div
              className="inline-flex rounded-full border border-[var(--rule)] bg-[var(--paper)] p-0.5"
              role="group"
              aria-label="Macro wire render mode"
            >
              {(
                [
                  { id: "snapshot", label: "Snapshot" },
                  { id: "envelopes", label: "Wire Envelopes" },
                ] as const
              ).map(({ id, label }) => {
                const active = renderMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRenderMode(id)}
                    className="rounded-full px-2.5 py-0.5 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                    style={{
                      backgroundColor: active ? "var(--btn-primary-solid)" : "transparent",
                      color: active ? "#ffffff" : "var(--ink-2)",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleReloadCatalog}
              className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)] hover:border-[var(--blue)]"
            >
              Reload Catalog
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={selectedMacro === "all"}
            onClick={() => handleSelectMacro("all")}
            className="rounded-full border px-3 py-1 font-mono text-[11.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
            style={{
              backgroundColor: selectedMacro === "all" ? "var(--btn-primary-solid)" : "var(--paper)",
              borderColor: selectedMacro === "all" ? "var(--btn-primary-solid)" : "var(--rule)",
              color: selectedMacro === "all" ? "#ffffff" : "var(--ink-2)",
            }}
          >
            All {macroOrder.length}
          </button>
          {macroOrder.map((macroName) => {
            const active = selectedMacro === macroName;
            return (
              <button
                key={macroName}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectMacro(macroName)}
                className="rounded-full border px-3 py-1 font-mono text-[11.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                style={{
                  backgroundColor: active ? "var(--btn-primary-solid)" : "var(--paper)",
                  borderColor: active ? "var(--btn-primary-solid)" : "var(--rule)",
                  color: active ? "#ffffff" : "var(--ink-2)",
                }}
              >
                {macroName}
              </button>
            );
          })}
        </div>

        {macroError ? (
          <p
            role="status"
            className="rounded-[10px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-3 py-2 font-mono text-[12px] text-[var(--fin-debt-ink)]"
          >
            {macroError}
          </p>
        ) : null}

        {catalogLoading && visibleMacros.length === 0 ? (
          <p className="font-mono text-[12px] text-[var(--muted)]">
            Loading live server @macros...
          </p>
        ) : visibleMacros.length > 0 ? (
          <div className="space-y-6">
            {visibleMacros.map((macro) => (
              <article
                key={macro.name}
                data-server-macro={macro.name}
                className="min-w-0 space-y-2.5 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-mono text-[13px] font-semibold text-[var(--ink)]">
                        {macro.name}
                      </h4>
                      <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--muted)]">
                        {macro.mode} · {macro.envelopes.length} envelopes
                      </span>
                      {previewPendingFor === macro.name ? (
                        <span className="font-mono text-[11px] text-[var(--fin-equity-ink)]">
                          updating…
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[12.5px] text-[var(--ink-2)]">{macro.summary}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void fetchMacroPreview(macro.name, {});
                    }}
                    className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)] hover:border-[var(--blue)]"
                  >
                    Reset defaults
                  </button>
                </div>

                <VisualRenderer
                  snapshot={renderMode === "snapshot" ? macro.snapshot : null}
                  envelopes={renderMode === "envelopes" ? macro.envelopes : undefined}
                  onInputChange={(path, _value, nextSnap) => {
                    handleLiveMacroInputChange(macro, path, nextSnap);
                  }}
                  onAction={(action) =>
                    setActions((prev) => [action, ...prev].slice(0, 5))
                  }
                />
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
