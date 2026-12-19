"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ItemPoolCard, type ItemPoolPatch } from "@/components/dev/ItemPoolCard";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type {
  DevItemGenerateResponse,
  DevItemPoolListResponse,
  DevItemPoolMetaObjective,
} from "@/generated/api";
import type { FormGroup, Item, ItemProvenance } from "@/generated/domain";

interface PoolFilters {
  objectiveId: string;
  review: "all" | "reviewed" | "unreviewed";
  active: "active" | "all" | "inactive";
  provenance: "all" | ItemProvenance;
  formGroup: "all" | FormGroup;
  exhibit: "all" | "ready" | "missing";
}

async function fetchItemPool(filters: PoolFilters): Promise<DevItemPoolListResponse> {
  const params = new URLSearchParams();
  if (filters.objectiveId) params.set("objective_id", filters.objectiveId);
  if (filters.review === "reviewed") params.set("reviewed", "true");
  if (filters.review === "unreviewed") params.set("reviewed", "false");
  if (filters.active === "active") params.set("active", "true");
  if (filters.active === "inactive") params.set("active", "false");
  if (filters.provenance !== "all") params.set("provenance", filters.provenance);
  if (filters.formGroup !== "all") params.set("form_group", filters.formGroup);
  if (filters.exhibit === "ready") params.set("exhibit_ready", "true");
  if (filters.exhibit === "missing") params.set("exhibit_ready", "false");
  const query = params.toString();
  const res = await fetch(`/api/bff/api/dev/items${query ? `?${query}` : ""}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Failed to load item pool (HTTP ${res.status}).`);
  }
  return (await res.json()) as DevItemPoolListResponse;
}

export function ItemPoolReviewer() {
  const [items, setItems] = useState<Item[]>([]);
  const [objectives, setObjectives] = useState<DevItemPoolMetaObjective[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unreviewedCount, setUnreviewedCount] = useState(0);
  const [missingExhibitCount, setMissingExhibitCount] = useState(0);
  const [formACount, setFormACount] = useState(0);
  const [formBCount, setFormBCount] = useState(0);
  const [diversifiedAuthoredCount, setDiversifiedAuthoredCount] = useState(0);

  const [filterObjectiveId, setFilterObjectiveId] = useState("");
  const [filterReview, setFilterReview] = useState<"all" | "reviewed" | "unreviewed">("all");
  const [filterActive, setFilterActive] = useState<"active" | "all" | "inactive">("active");
  const [filterProvenance, setFilterProvenance] = useState<"all" | ItemProvenance>("all");
  const [filterFormGroup, setFilterFormGroup] = useState<"all" | FormGroup>("all");
  const [filterExhibit, setFilterExhibit] = useState<"all" | "ready" | "missing">("all");

  const [genObjectiveId, setGenObjectiveId] = useState("");
  const [genFormGroup, setGenFormGroup] = useState<FormGroup>("B");
  const [genCount, setGenCount] = useState(2);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentFilters: PoolFilters = {
    objectiveId: filterObjectiveId,
    review: filterReview,
    active: filterActive,
    provenance: filterProvenance,
    formGroup: filterFormGroup,
    exhibit: filterExhibit,
  };

  const applyPoolData = (data: DevItemPoolListResponse) => {
    setItems(data.items);
    setObjectives(data.objectives);
    setTotalCount(data.total_count);
    setUnreviewedCount(data.unreviewed_count);
    setMissingExhibitCount(data.missing_exhibit_count);
    setFormACount(data.form_a_count);
    setFormBCount(data.form_b_count);
    setDiversifiedAuthoredCount(data.diversified_authored_count);
    setGenObjectiveId((prev) => prev || data.objectives[0]?.objective_id || "");
  };

  const loadPool = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchItemPool(currentFilters);
      applyPoolData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load item pool.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchItemPool({
      objectiveId: filterObjectiveId,
      review: filterReview,
      active: filterActive,
      provenance: filterProvenance,
      formGroup: filterFormGroup,
      exhibit: filterExhibit,
    })
      .then((data) => {
        if (cancelled) return;
        applyPoolData(data);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load item pool.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    filterActive,
    filterExhibit,
    filterFormGroup,
    filterObjectiveId,
    filterProvenance,
    filterReview,
  ]);

  const handleGenerate = async () => {
    const obj = objectives.find((o) => o.objective_id === genObjectiveId);
    if (!obj) return;
    setGenerating(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/bff/api/dev/items/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          session_id: obj.session_id,
          objective_id: obj.objective_id,
          count: genCount,
          form_group: genFormGroup,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          detail?: string | { message?: string; call_id?: string };
        };
        const msg =
          typeof body.detail === "string"
            ? body.detail
            : body.detail?.message
              ? `${body.detail.message}${body.detail.call_id ? ` (call_id: ${body.detail.call_id})` : ""}`
              : `Item generation failed (HTTP ${res.status}).`;
        throw new Error(msg);
      }
      const data = (await res.json()) as DevItemGenerateResponse;
      setStatusMessage(
        `Generated ${data.generated.length} unreviewed item${data.generated.length === 1 ? "" : "s"} for ${obj.objective_id}.`,
      );
      await loadPool();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Item generation failed.");
    } finally {
      setGenerating(false);
    }
  };

  const patchItem = async (itemId: string, patch: ItemPoolPatch) => {
    setBusyId(itemId);
    setError(null);
    try {
      const res = await fetch(`/api/bff/api/dev/items/${encodeURIComponent(itemId)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        throw new Error(`Update failed for ${itemId} (HTTP ${res.status}).`);
      }
      setEditingId(null);
      await loadPool();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to patch item.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 h-[56px] w-full">
        <div className="mx-auto flex h-full w-full max-w-[1140px] items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center">
              <DiversifiedLogo compact />
            </Link>
            <span className="font-mono text-[12px] text-[var(--muted)]">/dev/items</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dev/retrieval"
              className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)]"
            >
              /dev/retrieval
            </Link>
            <Link
              href="/dev/widgets"
              className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)]"
            >
              /dev/widgets
            </Link>
            <Link
              href="/dev/traces"
              className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)]"
            >
              /dev/traces
            </Link>
            <ThemeToggle />
            <AuthNavControl variant="header" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1140px] flex-1 space-y-6 px-5 py-8">
        <section className="space-y-3">
          <p className="font-mono text-[11.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
            Maintainer Item Pool Review (§8.2)
          </p>
          <h1 className="font-display text-[28px] font-semibold tracking-[-0.02em]">
            Assessment item bank ({totalCount} total · {unreviewedCount} unreviewed)
          </h1>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px]">
            <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 text-[var(--ink-2)]">
              Form A: {formACount}
            </span>
            <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 text-[var(--ink-2)]">
              Form B: {formBCount}
            </span>
            <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 text-[var(--ink-2)]">
              Diversified authored: {diversifiedAuthoredCount}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 ${
                missingExhibitCount > 0
                  ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
                  : "border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] text-[var(--fin-gain-ink)]"
              }`}
            >
              {missingExhibitCount} missing exhibit{missingExhibitCount === 1 ? "" : "s"}
            </span>
          </div>
          <p className="max-w-[740px] text-[14px] text-[var(--ink-2)]">
            Audit Form A/B provenance, verify filing exhibits, generate grounded items ahead of
            time, and approve, edit, or deactivate items before they serve on frozen assessments.
          </p>
        </section>

        {/* Pre-test generation panel */}
        <section
          aria-label="Generate new assessment items"
          className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-5 space-y-3"
        >
          <p className="font-mono text-[11.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
            Pre-test grounded generation
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-[260px] flex-1 space-y-1">
              <span className="block text-[12px] text-[var(--ink-2)]">Target Objective</span>
              <select
                aria-label="Target Objective"
                value={genObjectiveId}
                onChange={(e) => setGenObjectiveId(e.target.value)}
                className="w-full rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-[13px]"
              >
                {objectives.map((o) => (
                  <option key={o.objective_id} value={o.objective_id}>
                    {o.objective_id} — {o.session_title}
                  </option>
                ))}
              </select>
            </label>
            <label className="w-[150px] space-y-1">
              <span className="block text-[12px] text-[var(--ink-2)]">Form group</span>
              <select
                aria-label="Target form group"
                value={genFormGroup}
                onChange={(e) => setGenFormGroup(e.target.value as FormGroup)}
                className="w-full rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-[13px]"
              >
                <option value="B">Form B (retake)</option>
                <option value="A">Form A (first try)</option>
                <option value="shared">Shared</option>
              </select>
            </label>
            <label className="w-[100px] space-y-1">
              <span className="block text-[12px] text-[var(--ink-2)]">Count</span>
              <input
                type="number"
                min={1}
                max={6}
                aria-label="Generate count"
                value={genCount}
                onChange={(e) => setGenCount(Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
                className="w-full rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 font-mono text-[13px]"
              />
            </label>
            <button
              type="button"
              disabled={generating || !genObjectiveId}
              onClick={() => void handleGenerate()}
              className="rounded-full bg-[var(--ink)] px-4 py-2 text-[13px] font-medium text-[var(--paper)] disabled:opacity-50"
            >
              {generating ? "Generating…" : "Generate grounded items"}
            </button>
          </div>
          {statusMessage ? (
            <p className="font-mono text-[12px] text-[var(--fin-gain-ink)]">{statusMessage}</p>
          ) : null}
        </section>

        {/* Filter bar */}
        <section aria-label="Filter item pool" className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by objective"
            value={filterObjectiveId}
            onChange={(e) => setFilterObjectiveId(e.target.value)}
            className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 text-[13px]"
          >
            <option value="">All objectives</option>
            {objectives.map((o) => (
              <option key={o.objective_id} value={o.objective_id}>
                {o.objective_id}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by provenance"
            value={filterProvenance}
            onChange={(e) => setFilterProvenance(e.target.value as "all" | ItemProvenance)}
            className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 text-[13px]"
          >
            <option value="all">All provenance</option>
            <option value="damodaran">Damodaran</option>
            <option value="diversified_authored">Diversified authored</option>
          </select>

          <select
            aria-label="Filter by form group"
            value={filterFormGroup}
            onChange={(e) => setFilterFormGroup(e.target.value as "all" | FormGroup)}
            className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 text-[13px]"
          >
            <option value="all">All forms</option>
            <option value="A">Form A</option>
            <option value="B">Form B</option>
            <option value="shared">Shared</option>
          </select>

          <select
            aria-label="Filter by exhibit readiness"
            value={filterExhibit}
            onChange={(e) => setFilterExhibit(e.target.value as "all" | "ready" | "missing")}
            className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 text-[13px]"
          >
            <option value="all">All exhibits</option>
            <option value="ready">Exhibit ready</option>
            <option value="missing">Missing exhibit</option>
          </select>

          <select
            aria-label="Filter by review status"
            value={filterReview}
            onChange={(e) => setFilterReview(e.target.value as "all" | "reviewed" | "unreviewed")}
            className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 text-[13px]"
          >
            <option value="all">All review states</option>
            <option value="unreviewed">Unreviewed only</option>
            <option value="reviewed">Reviewed only</option>
          </select>

          <select
            aria-label="Filter by active state"
            value={filterActive}
            onChange={(e) => setFilterActive(e.target.value as "active" | "all" | "inactive")}
            className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 text-[13px]"
          >
            <option value="active">Active only</option>
            <option value="all">Active &amp; inactive</option>
            <option value="inactive">Inactive (killed)</option>
          </select>
        </section>

        {error ? (
          <p
            role="alert"
            className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-2.5 font-mono text-[12px] text-[var(--fin-risk-ink)]"
          >
            {error}
          </p>
        ) : null}

        {loading ? (
          <p className="text-[14px] text-[var(--ink-2)]">Loading item pool…</p>
        ) : items.length === 0 ? (
          <p className="rounded-[14px] border border-dashed border-[var(--rule)] p-6 text-[14px] text-[var(--muted)]">
            No items match the current filters.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <ItemPoolCard
                key={item.item_id}
                item={item}
                isEditing={editingId === item.item_id}
                isBusy={busyId === item.item_id}
                onStartEdit={(id) => setEditingId(id)}
                onCancelEdit={() => setEditingId(null)}
                onPatch={patchItem}
              />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
