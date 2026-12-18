"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Download, Lock, RotateCcw } from "lucide-react";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/lib/cn";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import {
  ALMARAI_BASELINE_INPUTS,
  buildValuationCsv,
  evaluateFcffModel,
  VALUATOR_PRESETS,
  type FcffInputs,
} from "@/lib/finance/fcffValuator";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { GuidedValuator } from "./GuidedValuator";
import { downloadValuationFile } from "./formatters";
import { InputsPanel } from "./InputsPanel";
import { ProjectionChart } from "./ProjectionChart";
import { ProjectionTable } from "./ProjectionTable";
import { SensitivityHeatmap } from "./SensitivityHeatmap";
import { ValuationHeroCard } from "./ValuationHeroCard";
import { ValueBridgeChart } from "./ValueBridgeChart";

const LOGIN_RETURN_HREF = "/login?returnTo=%2Flearn%2Fbeta";

function storageKey(userId: string): string {
  return `diversified:fcff-valuator:v1:${userId}`;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function mergeTypedFields<T extends object>(defaults: T, candidate: unknown): T {
  if (!isPlainObject(candidate)) return { ...defaults };
  const merged = { ...(defaults as Record<string, unknown>) };
  for (const key of Object.keys(defaults)) {
    const defVal = merged[key];
    const rawVal = candidate[key];
    if (typeof defVal === "string" && typeof rawVal === "string") {
      merged[key] = rawVal;
    } else if (typeof defVal === "boolean" && typeof rawVal === "boolean") {
      merged[key] = rawVal;
    } else if (typeof defVal === "number" && typeof rawVal === "number" && Number.isFinite(rawVal)) {
      merged[key] = rawVal;
    }
  }
  return merged as T;
}

function sanitizeInputs(candidate: unknown): FcffInputs {
  if (!isPlainObject(candidate)) return ALMARAI_BASELINE_INPUTS;
  const base = mergeTypedFields(ALMARAI_BASELINE_INPUTS, candidate);
  const guidedWacc = mergeTypedFields(ALMARAI_BASELINE_INPUTS.guidedWacc, candidate.guidedWacc);
  const overrides = mergeTypedFields(ALMARAI_BASELINE_INPUTS.overrides, candidate.overrides);

  const validRegion = base.benchmarkRegion === "us" ? "us" : "global";
  const validWaccMode = base.waccMode === "guided" ? "guided" : "direct";
  const validDebtMode =
    guidedWacc.debtPricingMode === "rating" || guidedWacc.debtPricingMode === "direct"
      ? guidedWacc.debtPricingMode
      : "synthetic";
  const validFirmSize = guidedWacc.firmSizeForSynthetic === "small" ? "small" : "large";
  const validDistressTie = overrides.distressProceedsTieTo === "fair" ? "fair" : "book";
  const validLag =
    overrides.reinvestmentLag === 0 ||
    overrides.reinvestmentLag === 1 ||
    overrides.reinvestmentLag === 2 ||
    overrides.reinvestmentLag === 3
      ? overrides.reinvestmentLag
      : 1;

  return {
    ...base,
    benchmarkRegion: validRegion,
    waccMode: validWaccMode,
    guidedWacc: {
      ...guidedWacc,
      debtPricingMode: validDebtMode,
      firmSizeForSynthetic: validFirmSize,
    },
    overrides: {
      ...overrides,
      distressProceedsTieTo: validDistressTie,
      reinvestmentLag: validLag,
    },
  };
}

function loadDraft(userId: string): { presetId: string; inputs: FcffInputs } {
  if (typeof window === "undefined") {
    return { presetId: "almarai", inputs: ALMARAI_BASELINE_INPUTS };
  }
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { presetId: "almarai", inputs: ALMARAI_BASELINE_INPUTS };
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed) || !isPlainObject(parsed.inputs)) {
      return { presetId: "almarai", inputs: ALMARAI_BASELINE_INPUTS };
    }
    return {
      presetId: typeof parsed.presetId === "string" ? parsed.presetId : "almarai",
      inputs: sanitizeInputs(parsed.inputs),
    };
  } catch {
    return { presetId: "almarai", inputs: ALMARAI_BASELINE_INPUTS };
  }
}

function SignedInValuator({ userId }: { userId: string }) {
  const [draft, setDraft] = useState<{ presetId: string; inputs: FcffInputs }>(() =>
    loadDraft(userId),
  );
  const { presetId, inputs } = draft;
  const [advanced, setAdvanced] = useState(false);

  const output = useMemo(() => evaluateFcffModel(inputs), [inputs]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(draft));
    } catch {
      // Ignore quota / privacy mode storage errors gracefully.
    }
  }, [userId, draft]);

  const handleInputsChange = useCallback((nextInputs: FcffInputs) => {
    setDraft((prev) => ({ ...prev, inputs: nextInputs }));
  }, []);

  const handleSelectPreset = useCallback((id: string) => {
    const found = VALUATOR_PRESETS.find((p) => p.id === id);
    if (!found) return;
    setDraft({ presetId: found.id, inputs: found.inputs });
  }, []);

  const handleReset = useCallback(() => {
    const found = VALUATOR_PRESETS.find((p) => p.id === presetId) ?? VALUATOR_PRESETS[0];
    setDraft({ presetId: found.id, inputs: found.inputs });
  }, [presetId]);

  const handleExportCsv = useCallback(() => {
    const csv = buildValuationCsv(inputs, output);
    const slug = (inputs.companyName || "valuation")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    downloadValuationFile(`${slug || "valuation"}-fcff.csv`, csv, "text/csv;charset=utf-8");
  }, [inputs, output]);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      {/* Docked 52px macOS Liquid Glass header */}
      <header className="lg-glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-[52px] w-full max-w-[1320px] items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <Link
              href={JOURNEY_HREF}
              aria-label="Back to Lessons"
              className="lg-btn-glass h-8 gap-1.5 whitespace-nowrap px-2.5 text-xs font-medium sm:px-3"
            >
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">Lessons</span>
            </Link>

            <Link
              href="/"
              aria-label="Diversified home"
              className="hidden shrink-0 items-center sm:inline-flex"
            >
              <DiversifiedLogo compact />
            </Link>

            <span className="lg-glass-pill hidden min-w-0 items-center truncate px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-2)] min-[420px]:inline-flex">
              Valuation Workbench
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAdvanced(!advanced)}
              aria-label={advanced ? "Guided walkthrough" : "Full workbook model"}
              className="lg-btn-glass h-8 whitespace-nowrap px-2.5 text-xs font-medium"
            >
              <span className="sm:hidden">{advanced ? "Guided" : "Workbook"}</span>
              <span className="hidden sm:inline">
                {advanced ? "Guided walkthrough" : "Full workbook model"}
              </span>
            </button>
            {advanced && (
              <>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Reset preset defaults"
                  className="lg-btn-glass h-8 gap-1.5 px-2.5 text-xs font-medium"
                >
                  <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Reset</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  aria-label="Download valuation CSV"
                  className="lg-btn-glass h-8 gap-1.5 px-2.5 text-xs font-medium"
                >
                  <Download className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">CSV</span>
                </button>
              </>
            )}
            <AuthOrThemeSlot variant="studio" returnTo="/learn/beta" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 sm:py-8 focus:outline-none"
      >
        {advanced ? (
          <>
            {/* Intro + Preset Selector Ribbon */}
            <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--ink)] sm:text-[28px]">
                  FCFF Intrinsic Valuator
                </h1>
                <p className="mt-1 text-sm text-[var(--ink-3)]">
                  10-year cash flow valuation with 2026 global industry benchmarks, guided cost of
                  capital, and live diagnostics.
                </p>
              </div>

              <div
                role="group"
                aria-label="Valuation starter presets"
                className="flex flex-wrap items-center gap-1.5"
              >
                {VALUATOR_PRESETS.map((preset) => {
                  const active = preset.id === presetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectPreset(preset.id)}
                      className={cn(
                        "lg-glass-tile flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-all",
                        active
                          ? "lg-glass-tile-active text-[var(--ink)]"
                          : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                      )}
                    >
                      <span>{preset.name}</span>
                      <span className="hidden text-[10.5px] text-[var(--ink-3)] sm:inline">
                        · {preset.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Main 2-Column Split Workbench */}
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[410px_minmax(0,1fr)]">
              {/* Left Rail: Core Inputs & 4 Value Drivers */}
              <div className="studio-scroll lg:sticky lg:top-[68px] lg:max-h-[calc(100dvh-88px)] lg:overflow-y-auto lg:pr-1">
                <InputsPanel inputs={inputs} output={output} onChange={handleInputsChange} />
              </div>

              {/* Right Canvas: Live Valuation Story */}
              <div className="min-w-0 space-y-5">
                <ValuationHeroCard inputs={inputs} output={output} />

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                  <ValueBridgeChart inputs={inputs} output={output} />
                  <ProjectionChart inputs={inputs} output={output} />
                </div>

                <DiagnosticsPanel inputs={inputs} output={output} />

                <SensitivityHeatmap inputs={inputs} output={output} />

                <ProjectionTable inputs={inputs} output={output} onExportCsv={handleExportCsv} />
              </div>
            </div>
          </>
        ) : (
          <GuidedValuator userId={userId} />
        )}
      </main>
    </div>
  );
}

export function ValuatorWorkspace() {
  const { enabled, loading, user } = useDiversifiedAuth();

  if (loading) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="flex min-h-dvh items-center justify-center bg-[var(--paper)] px-6 text-[var(--ink)] outline-none"
      >
        <p role="status" className="text-sm text-[var(--ink-3)]">
          Loading Valuation Workbench…
        </p>
      </main>
    );
  }

  if (enabled && !user) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <header className="flex h-[52px] w-full items-center justify-end px-4 sm:px-6">
          <ThemeToggle className="h-8 w-8" />
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="flex flex-1 items-center justify-center px-6 pb-12 outline-none"
        >
          <div className="lg-glass-card w-full max-w-md space-y-4 p-6 text-center sm:p-8">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[var(--fill-soft)] text-[var(--ink)]">
              <Lock className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-semibold tracking-tight">
                Sign in to open Valuation Workbench
              </h1>
              <p className="text-sm text-[var(--ink-3)]">
                Use your learner account to open the guided valuation and full workbook model.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <a
                href={LOGIN_RETURN_HREF}
                className="lg-btn-primary h-9 px-4 text-sm font-medium"
              >
                Sign in
              </a>
              <Link href="/" className="lg-btn-glass h-9 px-4 text-sm font-medium">
                Home
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const effectiveUserId = user?.id ?? "offline-learner";
  return <SignedInValuator key={effectiveUserId} userId={effectiveUserId} />;
}
