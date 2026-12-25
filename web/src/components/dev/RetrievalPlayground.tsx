"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type {
  DevRetrievalLogsResponse,
  DevRetrievalMetaResponse,
  DevRetrievalSearchRequest,
  DevRetrievalSearchResponse,
} from "@/generated/api";
import type { RetrievalCallRecord, SourceKind } from "@/generated/domain";

const SOURCE_KINDS: readonly SourceKind[] = [
  "slide",
  "lecture",
  "sheet",
  "post",
  "lab_guide",
];

interface RetrievalPreset {
  label: string;
  text: string;
  concepts: string[];
  sessionIds?: string[];
  widenTracks?: string[];
  previewOnly?: boolean;
  maxDifficulty: number | null;
}

const PRESETS: readonly RetrievalPreset[] = [
  {
    label: "Risk-free rate",
    text: "what is a risk-free rate",
    concepts: ["concept.risk_free_rate"],
    maxDifficulty: 2,
  },
  {
    label: "Three-statement links",
    text: "how do the income statement balance sheet and cash flow statement connect",
    concepts: ["concept.three_statement_links"],
    maxDifficulty: 2,
  },
  {
    label: "Clean rate (India)",
    text: "how do you estimate a clean risk-free rate by subtracting sovereign default spread",
    concepts: ["concept.risk_free_rate", "concept.default_spread"],
    maxDifficulty: 3,
  },
  {
    label: "Accrual vs cash",
    text: "what is the difference between accrual accounting and cash accounting",
    concepts: ["concept.accrual_vs_cash"],
    maxDifficulty: 2,
  },
  {
    label: "Lesson cascade (Class 1)",
    text: "why did my bank balance go down even though I made a profit?",
    concepts: [],
    sessionIds: ["session.1_02_income_statements"],
    widenTracks: ["track.1_accounting"],
    maxDifficulty: 1,
  },
];

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { detail?: unknown; message?: unknown };
    if (typeof payload.message === "string" && payload.message.trim()) {
      return payload.message;
    }
    if (typeof payload.detail === "string" && payload.detail.trim()) {
      return payload.detail;
    }
    if (Array.isArray(payload.detail) && payload.detail.length > 0) {
      return JSON.stringify(payload.detail[0]);
    }
  } catch {
    // Fall back to HTTP status text below when body is not JSON.
  }
  return `Request failed with HTTP ${response.status}`;
}

export function RetrievalPlayground() {
  const [meta, setMeta] = useState<DevRetrievalMetaResponse | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);

  const [queryText, setQueryText] = useState("what is a risk-free rate");
  const [selectedConcepts, setSelectedConcepts] = useState<string[]>([
    "concept.risk_free_rate",
  ]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [conceptFilterText, setConceptFilterText] = useState("");
  const [selectedTrack, setSelectedTrack] = useState<string>("");
  const [previewOnly, setPreviewOnly] = useState<boolean>(false);
  const [maxDifficulty, setMaxDifficulty] = useState<number | null>(2);
  const [selectedKinds, setSelectedKinds] = useState<SourceKind[]>([]);
  const [k, setK] = useState<number>(5);

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [result, setResult] = useState<DevRetrievalSearchResponse | null>(null);

  const [logs, setLogs] = useState<RetrievalCallRecord[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    try {
      const response = await fetch("/api/bff/api/dev/retrieval/logs?limit=15", {
        cache: "no-store",
      });
      if (!response.ok) {
        setLogsError(await readErrorMessage(response));
        return;
      }
      const data = (await response.json()) as DevRetrievalLogsResponse;
      setLogs(data.calls);
      setLogsError(null);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : "Failed to load retrieval logs.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      const [metaOutcome, logsOutcome] = await Promise.allSettled([
        fetch("/api/bff/api/dev/retrieval/meta", { cache: "no-store" }),
        fetch("/api/bff/api/dev/retrieval/logs?limit=15", { cache: "no-store" }),
      ]);
      if (!active) return;

      if (metaOutcome.status === "fulfilled") {
        if (metaOutcome.value.ok) {
          const data = (await metaOutcome.value.json()) as DevRetrievalMetaResponse;
          if (active) {
            setMeta(data);
            setMetaError(null);
          }
        } else {
          const message = await readErrorMessage(metaOutcome.value);
          if (active) setMetaError(message);
        }
      } else {
        setMetaError(
          metaOutcome.reason instanceof Error
            ? metaOutcome.reason.message
            : "Failed to load retrieval metadata.",
        );
      }

      if (logsOutcome.status === "fulfilled") {
        if (logsOutcome.value.ok) {
          const data = (await logsOutcome.value.json()) as DevRetrievalLogsResponse;
          if (active) {
            setLogs(data.calls);
            setLogsError(null);
          }
        } else {
          const message = await readErrorMessage(logsOutcome.value);
          if (active) setLogsError(message);
        }
      } else {
        setLogsError(
          logsOutcome.reason instanceof Error
            ? logsOutcome.reason.message
            : "Failed to load retrieval logs.",
        );
      }

      if (active) setMetaLoading(false);
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const filteredConcepts = useMemo(() => {
    const concepts = meta?.concepts ?? [];
    const needle = conceptFilterText.trim().toLowerCase();
    return concepts.filter((concept) => {
      if (selectedTrack && concept.track_id !== selectedTrack) {
        return false;
      }
      if (!needle) return true;
      return (
        concept.name.toLowerCase().includes(needle) ||
        concept.concept_id.toLowerCase().includes(needle)
      );
    });
  }, [meta, conceptFilterText, selectedTrack]);

  const filteredSessions = useMemo(() => {
    const sessions = meta?.sessions ?? [];
    if (!selectedTrack) return sessions;
    return sessions.filter((s) => s.track_id === selectedTrack);
  }, [meta, selectedTrack]);

  const toggleConcept = (conceptId: string) => {
    setSelectedConcepts((prev) =>
      prev.includes(conceptId)
        ? prev.filter((item) => item !== conceptId)
        : [...prev, conceptId],
    );
  };

  const toggleSourceKind = (kind: SourceKind) => {
    setSelectedKinds((prev) =>
      prev.includes(kind) ? prev.filter((item) => item !== kind) : [...prev, kind],
    );
  };

  const runSearch = useCallback(async (payload: DevRetrievalSearchRequest) => {
    setSearching(true);
    setSearchError(null);
    try {
      const response = await fetch("/api/bff/api/dev/retrieval/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setSearchError(await readErrorMessage(response));
        setResult(null);
        return;
      }
      const data = (await response.json()) as DevRetrievalSearchResponse;
      setResult(data);
      setLogs((prev) =>
        [
          data.call_record,
          ...prev.filter((item) => item.call_id !== data.call_record.call_id),
        ].slice(0, 15),
      );
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Retrieval search failed.");
      setResult(null);
    } finally {
      setSearching(false);
    }
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = queryText.trim();
    if (!trimmed) {
      setSearchError("Enter a query before running retrieval.");
      return;
    }
    const hasScope =
      selectedConcepts.length > 0 || Boolean(selectedSessionId) || Boolean(selectedTrack);
    if (!previewOnly && !hasScope) {
      setSearchError(
        "Select at least one concept filter (or a lesson/track filter, or preview-only tangent mode).",
      );
      return;
    }
    const activeSession = meta?.sessions.find((s) => s.session_id === selectedSessionId);
    const widenTracks =
      selectedSessionId && activeSession
        ? [activeSession.track_id]
        : selectedTrack
          ? [selectedTrack]
          : null;
    const payload: DevRetrievalSearchRequest = {
      text: trimmed,
      concepts: selectedConcepts,
      session_ids: selectedSessionId ? [selectedSessionId] : null,
      tracks: selectedTrack ? [selectedTrack] : null,
      widen_tracks: widenTracks,
      preview_only: previewOnly,
      max_difficulty: maxDifficulty,
      k,
      source_kinds: selectedKinds.length > 0 ? selectedKinds : null,
    };
    void runSearch(payload);
  };

  const applyPreset = (preset: RetrievalPreset) => {
    setQueryText(preset.text);
    setSelectedConcepts(preset.concepts);
    setSelectedSessionId(preset.sessionIds?.[0] ?? "");
    setSelectedTrack("");
    setPreviewOnly(Boolean(preset.previewOnly));
    setMaxDifficulty(preset.maxDifficulty);
    setSelectedKinds([]);
    const payload: DevRetrievalSearchRequest = {
      text: preset.text,
      concepts: preset.concepts,
      session_ids: preset.sessionIds ?? null,
      tracks: null,
      widen_tracks: preset.widenTracks ?? null,
      preview_only: Boolean(preset.previewOnly),
      max_difficulty: preset.maxDifficulty,
      k,
      source_kinds: null,
    };
    void runSearch(payload);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--canvas)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 min-h-[56px] w-full">
        <div className="mx-auto flex min-h-[56px] w-full max-w-[1160px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-2">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center">
              <DiversifiedLogo compact />
            </Link>
            <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-2)]">
              /dev/retrieval
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="lg-btn-glass px-3 py-1 text-[12px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              Curriculum
            </Link>
            <Link
              href="/dev/traces"
              className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              /dev/traces
            </Link>
            <Link
              href="/dev/pictures"
              className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              /dev/pictures
            </Link>
            <ThemeToggle />
            <AuthNavControl variant="header" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col gap-8 px-5 py-8 outline-none"
      >
        <section className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--rule)] pb-6">
          <div className="max-w-[680px] space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
              Maintainer inspection surface
            </p>
            <h1 className="font-display text-[28px] font-semibold tracking-[-0.025em] text-[var(--ink)]">
              Retrieval Playground
            </h1>
            <p className="text-[14px] leading-[1.55] text-[var(--ink-2)]">
              Inspect hybrid dense+sparse recall, confidence-tiered lesson/class cascade,
              plain-English &amp; LLM query rewrites, difficulty ceilings, and{" "}
              <code className="rounded border border-[var(--rule)] bg-[var(--pane)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--ink)]">
                retrieval_calls
              </code>{" "}
              logs.
            </p>
          </div>

          <dl
            aria-label="Active retrieval adapters"
            className="grid w-full grid-cols-2 gap-2.5 sm:grid-cols-3 lg:w-auto lg:grid-cols-6"
          >
            <div className="lg-glass-tile rounded-[12px] px-3 py-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Chunks
              </dt>
              <dd className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-[var(--ink)]">
                {metaLoading ? "..." : (meta?.indexed_chunks ?? "—")}
              </dd>
            </div>
            <div className="lg-glass-tile rounded-[12px] px-3 py-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Store
              </dt>
              <dd
                title={meta?.vector_store ?? undefined}
                className="mt-0.5 truncate font-mono text-[12px] text-[var(--ink)]"
              >
                {meta?.vector_store ?? "—"}
              </dd>
            </div>
            <div className="lg-glass-tile rounded-[12px] px-3 py-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Dense
              </dt>
              <dd
                title={meta?.embeddings ?? undefined}
                className="mt-0.5 truncate font-mono text-[12px] text-[var(--ink)]"
              >
                {meta?.embeddings ?? "—"}
              </dd>
            </div>
            <div className="lg-glass-tile rounded-[12px] px-3 py-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Sparse
              </dt>
              <dd
                title={meta?.sparse_embeddings ?? "disabled"}
                className="mt-0.5 truncate font-mono text-[12px] text-[var(--ink)]"
              >
                {meta?.sparse_embeddings ?? "disabled"}
              </dd>
            </div>
            <div className="lg-glass-tile rounded-[12px] px-3 py-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Reranker
              </dt>
              <dd
                title={meta?.reranker ?? undefined}
                className="mt-0.5 truncate font-mono text-[12px] text-[var(--ink)]"
              >
                {meta?.reranker ?? "—"}
              </dd>
            </div>
            <div className="lg-glass-tile rounded-[12px] px-3 py-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Cascade floor
              </dt>
              <dd className="mt-0.5 truncate font-mono text-[12px] tabular-nums text-[var(--ink)]">
                {meta ? meta.cascade_widen_floor.toFixed(2) : "—"}
              </dd>
            </div>
          </dl>
        </section>

        {metaError && (
          <div
            role="alert"
            className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-3 text-[13.5px] text-[var(--fin-risk-ink)]"
          >
            <strong className="font-semibold">Metadata error:</strong> {metaError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="lg-glass-card space-y-5 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
              Presets:
            </span>
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="lg-btn-glass px-3 py-1 text-[12px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="retrieval-query"
              className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]"
            >
              Query text
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                id="retrieval-query"
                type="text"
                value={queryText}
                onChange={(event) => setQueryText(event.target.value)}
                placeholder="Ask a finance question (e.g., why did my bank balance drop despite profit)"
                className="lg-glass-input min-w-0 flex-1 px-3.5 py-2.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] outline-none"
              />
              <button
                type="submit"
                disabled={searching}
                className="lg-btn-primary shrink-0 px-5 py-2.5 text-[13.5px] font-semibold"
              >
                {searching ? "Searching..." : "Run retrieval"}
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1.5">
              <span className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Track filter
              </span>
              <select
                aria-label="Track filter"
                value={selectedTrack}
                onChange={(event) => setSelectedTrack(event.target.value)}
                className="lg-glass-input w-full px-3 py-2 text-[13px] text-[var(--ink)] outline-none"
              >
                <option value="" className="bg-[var(--paper)] text-[var(--ink)]">
                  All tracks
                </option>
                {(meta?.tracks ?? []).map((track) => (
                  <option
                    key={track.track_id}
                    value={track.track_id}
                    className="bg-[var(--paper)] text-[var(--ink)]"
                  >
                    Track {track.number}: {track.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Lesson filter
              </span>
              <select
                aria-label="Lesson filter"
                value={selectedSessionId}
                onChange={(event) => setSelectedSessionId(event.target.value)}
                className="lg-glass-input w-full px-3 py-2 text-[13px] text-[var(--ink)] outline-none"
              >
                <option value="" className="bg-[var(--paper)] text-[var(--ink)]">
                  All lessons
                </option>
                {filteredSessions.map((session) => (
                  <option
                    key={session.session_id}
                    value={session.session_id}
                    className="bg-[var(--paper)] text-[var(--ink)]"
                  >
                    {session.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Max difficulty
              </span>
              <select
                aria-label="Max difficulty"
                value={maxDifficulty === null ? "" : String(maxDifficulty)}
                onChange={(event) =>
                  setMaxDifficulty(event.target.value ? Number(event.target.value) : null)
                }
                className="lg-glass-input w-full px-3 py-2 text-[13px] text-[var(--ink)] outline-none"
              >
                <option value="" className="bg-[var(--paper)] text-[var(--ink)]">
                  No ceiling
                </option>
                <option value="1" className="bg-[var(--paper)] text-[var(--ink)]">
                  Level 1 (Foundational)
                </option>
                <option value="2" className="bg-[var(--paper)] text-[var(--ink)]">
                  Level 2 (Core)
                </option>
                <option value="3" className="bg-[var(--paper)] text-[var(--ink)]">
                  Level 3 (Applied)
                </option>
                <option value="4" className="bg-[var(--paper)] text-[var(--ink)]">
                  Level 4 (Advanced)
                </option>
                <option value="5" className="bg-[var(--paper)] text-[var(--ink)]">
                  Level 5 (Mastery)
                </option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Top k hits
              </span>
              <select
                aria-label="Top k hits"
                value={String(k)}
                onChange={(event) => setK(Number(event.target.value))}
                className="lg-glass-input w-full px-3 py-2 text-[13px] text-[var(--ink)] outline-none"
              >
                {[3, 5, 10, 20].map((value) => (
                  <option
                    key={value}
                    value={String(value)}
                    className="bg-[var(--paper)] text-[var(--ink)]"
                  >
                    k = {value}
                  </option>
                ))}
              </select>
            </label>

            <label className="lg-glass-tile flex cursor-pointer items-center gap-2.5 self-end rounded-[12px] px-3 py-2 text-[12.5px] font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={previewOnly}
                onChange={(event) => setPreviewOnly(event.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--blue)]"
              />
              <span>Preview-only tangent</span>
            </label>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
              Source kinds (lab_guide excluded by default unless selected or preview-only)
            </legend>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {SOURCE_KINDS.map((kind) => {
                const active = selectedKinds.includes(kind);
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleSourceKind(kind)}
                    className={`rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      active
                        ? "border-[var(--fin-equity-border)] bg-[var(--blue-wash)] font-semibold text-[var(--blue-deep)]"
                        : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {kind}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-2.5 border-t border-[var(--rule)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Concept filter ({selectedConcepts.length} selected)
                </span>
                {(selectedConcepts.length > 0 || selectedSessionId || selectedTrack) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedConcepts([]);
                      setSelectedSessionId("");
                      setSelectedTrack("");
                    }}
                    className="font-mono text-[11.5px] font-medium text-[var(--blue-deep)] underline underline-offset-2 hover:text-[var(--blue)]"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                type="search"
                aria-label="Filter concepts"
                value={conceptFilterText}
                onChange={(event) => setConceptFilterText(event.target.value)}
                placeholder="Filter concepts..."
                className="lg-glass-input w-full px-2.5 py-1 text-[12px] text-[var(--ink)] placeholder:text-[var(--muted)] outline-none sm:w-56"
              />
            </div>

            <div className="studio-scroll flex max-h-[168px] flex-wrap gap-1.5 overflow-y-auto pr-1">
              {filteredConcepts.map((concept) => {
                const selected = selectedConcepts.includes(concept.concept_id);
                return (
                  <button
                    key={concept.concept_id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleConcept(concept.concept_id)}
                    title={concept.concept_id}
                    className={`rounded-full border px-2.5 py-1 text-[12px] transition-colors ${
                      selected
                        ? "border-[var(--btn-primary-solid)] bg-[var(--btn-primary-solid)] font-medium text-white"
                        : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <span>{concept.name}</span>
                    <span
                      className={`ml-1.5 font-mono text-[10px] ${
                        selected ? "text-white/90" : "text-[var(--muted)]"
                      }`}
                    >
                      D{concept.difficulty}
                    </span>
                  </button>
                );
              })}
              {!metaLoading && filteredConcepts.length === 0 && (
                <p className="text-[12.5px] text-[var(--muted)]">
                  No DAG concepts match this filter.
                </p>
              )}
            </div>
          </div>
        </form>

        {searchError && (
          <div
            role="alert"
            className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-3 text-[13.5px] text-[var(--fin-risk-ink)]"
          >
            <strong className="font-semibold">Retrieval error:</strong> {searchError}
          </div>
        )}

        {result && (
          <section aria-labelledby="results-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="results-heading"
                className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]"
              >
                Returned hits ({result.hits.length})
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
                <span>candidates={result.candidate_count}</span>
                <span>·</span>
                <span>
                  recall=
                  {result.top_recall_score !== null ? result.top_recall_score.toFixed(4) : "—"}
                </span>
                <span>·</span>
                <span>
                  rerank=
                  {result.top_rerank_score !== null ? result.top_rerank_score.toFixed(4) : "—"}
                </span>
                <span>·</span>
                <span>
                  below_floor={result.filtered_below_floor} (floor{" "}
                  {result.relevance_floor.toFixed(2)})
                </span>
                <span>·</span>
                <span>latency={result.call_record.latency_ms}ms</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
              <span className="rounded-md border border-[var(--fin-equity-border)] bg-[var(--blue-wash)] px-2 py-0.5 font-mono font-semibold text-[var(--blue-deep)]">
                cascade: {result.cascade_tier}
              </span>
              <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[var(--ink-2)]">
                {result.hybrid_used ? "hybrid dense+sparse" : "dense-only"}
              </span>
              <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[var(--ink-2)]">
                rewrite: {result.rewrite_tier}
              </span>
              {result.llm_rewrite_used && (
                <span className="rounded-md border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-2 py-0.5 font-mono font-semibold tabular-nums text-[var(--fin-equity-ink)]">
                  LLM rewrite · {result.llm_rewrite_ms}ms
                </span>
              )}
              {result.query.concepts.length > 0 && (
                <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[var(--muted)]">
                  concepts: {result.query.concepts.join(", ")}
                </span>
              )}
              {result.query.session_ids && result.query.session_ids.length > 0 && (
                <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[var(--muted)]">
                  sessions: {result.query.session_ids.join(", ")}
                </span>
              )}
              {result.query.max_difficulty !== null &&
                result.query.max_difficulty !== undefined && (
                  <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[var(--muted)]">
                    max_difficulty &lt;= {result.query.max_difficulty}
                  </span>
                )}
              {result.query.tracks && result.query.tracks.length > 0 && (
                <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[var(--muted)]">
                  tracks: {result.query.tracks.join(", ")}
                </span>
              )}
              {result.query.source_kinds && result.query.source_kinds.length > 0 && (
                <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[var(--muted)]">
                  kinds: {result.query.source_kinds.join(", ")}
                </span>
              )}
            </div>

            {result.rewritten_query && (
              <div className="lg-glass-tile rounded-[12px] px-3.5 py-2.5 text-[12.5px] text-[var(--ink-2)]">
                <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                  Rewritten query:{" "}
                </span>
                <span className="break-words font-mono text-[12px] text-[var(--ink)]">
                  {result.rewritten_query}
                </span>
              </div>
            )}

            {result.hits.length === 0 ? (
              <div className="lg-glass-card p-5 text-[13.5px] leading-[1.6] text-[var(--ink-2)]">
                No chunks cleared the relevance floor ({result.relevance_floor.toFixed(2)}).
                Per grounding rules, the tutor must declare a coverage gap rather than improvising.
              </div>
            ) : (
              <ol className="space-y-3">
                {result.hits.map((hit, idx) => (
                  <li key={hit.chunk.chunk_id} className="lg-glass-card space-y-2.5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-[var(--fin-equity-border)] bg-[var(--blue-wash)] px-2 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums text-[var(--blue-deep)]">
                          #{idx + 1} · {hit.score.toFixed(4)}
                        </span>
                        <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-2)]">
                          {hit.stage}
                        </span>
                        <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-2)]">
                          {hit.chunk.source_kind}
                        </span>
                        <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-2)]">
                          D{hit.chunk.difficulty}
                        </span>
                        <span className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-2)]">
                          {hit.chunk.pedagogical_rung}
                        </span>
                      </div>
                      <span className="break-all font-mono text-[11.5px] text-[var(--muted)]">
                        {hit.chunk.chunk_id}
                      </span>
                    </div>

                    <p className="break-words font-mono text-[12px] font-medium text-[var(--ink)]">
                      {hit.chunk.locator}
                    </p>

                    <p className="break-words whitespace-pre-line text-[13.5px] leading-[1.6] text-[var(--ink-2)]">
                      {hit.chunk.text}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {hit.chunk.concept_ids.map((cid) => (
                        <span
                          key={cid}
                          className="rounded-full border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--fin-equity-ink)]"
                        >
                          {cid}
                        </span>
                      ))}
                      {hit.chunk.session_ids.map((sid) => (
                        <span
                          key={sid}
                          className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--muted)]"
                        >
                          {sid}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        <section
          aria-labelledby="logs-heading"
          className="lg-glass-card space-y-3 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2
              id="logs-heading"
              className="font-display text-[18px] font-semibold tracking-[-0.015em] text-[var(--ink)]"
            >
              Recent retrieval calls ({logs.length})
            </h2>
            <button
              type="button"
              onClick={() => void loadLogs()}
              className="lg-btn-glass px-3.5 py-1 font-mono text-[11.5px] font-medium text-[var(--ink)]"
            >
              Refresh logs
            </button>
          </div>

          {logsError && (
            <div
              role="alert"
              className="rounded-[10px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--fin-risk-ink)]"
            >
              {logsError}
            </div>
          )}

          {logs.length === 0 ? (
            <p className="text-[13px] text-[var(--muted)]">
              No retrieval calls recorded yet. Run a search above to inspect live SQL logs.
            </p>
          ) : (
            <div className="studio-scroll overflow-x-auto rounded-[12px] border border-[var(--rule)] bg-[var(--paper)]">
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead className="bg-[var(--pane)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                  <tr className="border-b border-[var(--rule)]">
                    <th className="whitespace-nowrap px-3 py-2.5">Query</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Concepts</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Candidates</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Hits</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Top score</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule)] tabular-nums">
                  {logs.map((call) => (
                    <tr key={call.call_id} className="transition-colors hover:bg-[var(--wash)]">
                      <td className="max-w-[320px] truncate px-3 py-2 text-[var(--ink)]">
                        {call.query_text}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-[var(--ink-2)]">
                        {call.concept_filters.join(", ")}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--ink)]">
                        {call.candidate_count}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--ink)]">
                        {call.hit_chunk_ids.length}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--ink)]">
                        {call.top_score !== null ? call.top_score.toFixed(4) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--ink)]">
                        {call.latency_ms}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
