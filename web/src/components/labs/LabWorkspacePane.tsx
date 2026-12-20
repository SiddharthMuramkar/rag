"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { VisualRenderer, createFinanceOperationSync } from "@/components/visuals";
import type {
  LabFilingLine,
  LabPhase1Inputs,
  LabWorkspaceView,
} from "@/generated/api";
import type {
  DataModelValue,
  VisualAction,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import {
  Lab12Step2Checks,
  Lab12Step3Verdicts,
  LabCarryoverBanner,
  buildLab12ScreenInput,
} from "./Lab12Steps";

const STATEMENT_LABELS: Readonly<Record<LabFilingLine["statement"], string>> = {
  income_statement: "Income Statement",
  cash_flow: "Cash Flow Statement",
  balance_sheet: "Balance Sheet",
};

export interface LabWorkspacePaneProps {
  workspace: LabWorkspaceView;
  busy: boolean;
  onSaveCheckpoint: (inputs: LabPhase1Inputs) => void;
  onCommit: (inputs: LabPhase1Inputs) => void;
  onSkip?: () => void;
  renderVisualSurface?: (surface: VisualSurfaceSnapshot) => ReactNode;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim().replaceAll(",", "");
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function LabWorkspacePane({
  workspace,
  busy,
  onSaveCheckpoint,
  onCommit,
  onSkip,
  renderVisualSurface,
}: LabWorkspacePaneProps) {
  const isLab12 = workspace.lab.lab_id === "lab.1_2";
  const [inputs, setInputs] = useState<LabPhase1Inputs>(workspace.phase1_inputs);
  const [fcfText, setFcfText] = useState<string>(
    workspace.phase1_inputs.user_headline_fcf !== null
      ? String(workspace.phase1_inputs.user_headline_fcf)
      : "",
  );
  const [cashText, setCashText] = useState<string>(
    workspace.phase1_inputs.user_cash_reconciled_total !== null
      ? String(workspace.phase1_inputs.user_cash_reconciled_total)
      : "",
  );
  const [roicText, setRoicText] = useState<string>(
    workspace.phase1_inputs.user_basis_b_roic_pct !== null
      ? String(workspace.phase1_inputs.user_basis_b_roic_pct)
      : "",
  );
  const [covText, setCovText] = useState<string>(
    workspace.phase1_inputs.user_all_in_coverage !== null
      ? String(workspace.phase1_inputs.user_all_in_coverage)
      : "",
  );
  const [stressCovText, setStressCovText] = useState<string>(
    workspace.phase1_inputs.user_stressed_all_in_coverage !== null
      ? String(workspace.phase1_inputs.user_stressed_all_in_coverage)
      : "",
  );

  const editable = workspace.session.phase === "investigate" && workspace.session.status !== "completed";
  const taggedSet = new Set(inputs.tagged_line_ids);
  const selectedPills = new Set(inputs.selected_evidence_paths);

  const canCommit =
    editable &&
    !busy &&
    Boolean(inputs.primary_call) &&
    (!isLab12 || Boolean(inputs.secondary_call)) &&
    inputs.selected_evidence_paths.length >= 2 &&
    inputs.selected_evidence_paths.length <= 3 &&
    inputs.falsifier.trim().length >= 12;

  const lab12Sync = useMemo(() => {
    const screenParams = workspace.screen_params;
    if (!isLab12 || !screenParams) return null;
    return createFinanceOperationSync({
      operation: "lab1_2_screen",
      mapParams: (params) => {
        const shockPct =
          typeof params.shock_pct === "number" ? params.shock_pct : inputs.stress_shock_pct;
        const includeLease =
          typeof params.include_lease_basis_b === "boolean"
            ? params.include_lease_basis_b
            : inputs.include_lease_basis_b;
        const capRd =
          typeof params.capitalize_rd === "boolean" ? params.capitalize_rd : inputs.capitalize_rd;
        const deductSbc =
          typeof params.deduct_sbc_from_fcf === "boolean"
            ? params.deduct_sbc_from_fcf
            : inputs.deduct_sbc_from_fcf;
        return buildLab12ScreenInput(screenParams, {
          shockPct,
          includeLeaseBasisB: includeLease,
          capitalizeRd: capRd,
          rdAmortLife: inputs.rd_amort_life_years ?? screenParams.default_rd_amort_life,
          deductSbc,
        });
      },
    });
  }, [
    inputs.capitalize_rd,
    inputs.deduct_sbc_from_fcf,
    inputs.include_lease_basis_b,
    inputs.rd_amort_life_years,
    inputs.stress_shock_pct,
    isLab12,
    workspace.screen_params,
  ]);

  function toggleTag(lineId: string) {
    if (!editable) return;
    setInputs((prev) => {
      const exists = prev.tagged_line_ids.includes(lineId);
      const next = exists
        ? prev.tagged_line_ids.filter((id) => id !== lineId)
        : [...prev.tagged_line_ids, lineId];
      return { ...prev, step: Math.max(prev.step, 1) as LabPhase1Inputs["step"], tagged_line_ids: next };
    });
  }

  function toggleEvidencePill(path: string) {
    if (!editable) return;
    setInputs((prev) => {
      if (prev.selected_evidence_paths.includes(path)) {
        return {
          ...prev,
          step: Math.max(prev.step, 3) as LabPhase1Inputs["step"],
          selected_evidence_paths: prev.selected_evidence_paths.filter((p) => p !== path),
        };
      }
      const next =
        prev.selected_evidence_paths.length >= 3
          ? [...prev.selected_evidence_paths.slice(1), path]
          : [...prev.selected_evidence_paths, path];
      return {
        ...prev,
        step: Math.max(prev.step, 3) as LabPhase1Inputs["step"],
        selected_evidence_paths: next,
      };
    });
  }

  function currentSnapshot(): LabPhase1Inputs {
    return {
      ...inputs,
      step: 4,
      user_headline_fcf: parseOptionalNumber(fcfText),
      user_cash_reconciled_total: parseOptionalNumber(cashText),
      user_basis_b_roic_pct: parseOptionalNumber(roicText),
      user_all_in_coverage: parseOptionalNumber(covText),
      user_stressed_all_in_coverage: parseOptionalNumber(stressCovText),
    };
  }

  const handleVisualInputChange = useCallback(
    (path: string, value: DataModelValue) => {
      if (!editable) return;
      if (path === "/inputs/tagged_rows" && Array.isArray(value)) {
        const lineIds = value
          .filter((item): item is string => typeof item === "string")
          .map((rowId) => (rowId.startsWith("row.") ? `line.${rowId.slice(4)}` : rowId));
        setInputs((prev) => ({
          ...prev,
          step: Math.max(prev.step, 1) as LabPhase1Inputs["step"],
          tagged_line_ids: lineIds,
        }));
      } else if (path === "/inputs/shock_pct" && typeof value === "number") {
        setInputs((prev) => ({
          ...prev,
          step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
          stress_shock_pct: value,
        }));
      } else if (path === "/inputs/include_lease_basis_b" && typeof value === "boolean") {
        setInputs((prev) => ({
          ...prev,
          step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
          include_lease_basis_b: value,
        }));
      } else if (path === "/inputs/capitalize_rd" && typeof value === "boolean") {
        setInputs((prev) => ({
          ...prev,
          step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
          capitalize_rd: value,
        }));
      } else if (path === "/inputs/deduct_sbc_from_fcf" && typeof value === "boolean") {
        setInputs((prev) => ({
          ...prev,
          step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
          deduct_sbc_from_fcf: value,
        }));
      } else if (path === "/inputs/verdict" && typeof value === "string") {
        setInputs((prev) => ({
          ...prev,
          step: Math.max(prev.step, 3) as LabPhase1Inputs["step"],
          primary_call: value || null,
        }));
      } else if (path === "/inputs/falsifier" && typeof value === "string") {
        setInputs((prev) => ({
          ...prev,
          step: 4,
          falsifier: value,
        }));
      }
    },
    [editable],
  );

  const handleVisualAction = useCallback(
    (action: VisualAction) => {
      if (!editable || busy || action.action_name !== "commit_lab_verdict") return;
      const defaultPills = workspace.available_evidence_pills
        .slice(0, 3)
        .map((pill) => pill.computed_path);
      const activePills =
        inputs.selected_evidence_paths.length >= 2 && inputs.selected_evidence_paths.length <= 3
          ? inputs.selected_evidence_paths
          : defaultPills;
      const next: LabPhase1Inputs = {
        ...inputs,
        step: 4,
        user_headline_fcf: parseOptionalNumber(fcfText),
        user_cash_reconciled_total: parseOptionalNumber(cashText),
        user_basis_b_roic_pct: parseOptionalNumber(roicText),
        user_all_in_coverage: parseOptionalNumber(covText),
        user_stressed_all_in_coverage: parseOptionalNumber(stressCovText),
        selected_evidence_paths: activePills,
      };
      if (next.primary_call && (!isLab12 || next.secondary_call) && next.falsifier.trim().length >= 12) {
        onCommit(next);
      }
    },
    [
      busy,
      cashText,
      covText,
      editable,
      fcfText,
      inputs,
      isLab12,
      onCommit,
      roicText,
      stressCovText,
      workspace.available_evidence_pills,
    ],
  );

  return (
    <section
      data-testid="lab-workspace-pane"
      aria-label="Filing investigation workspace"
      className="flex h-full flex-col overflow-y-auto bg-[var(--paper)] px-5 py-5 sm:px-6"
    >
      <div className="mx-auto w-full max-w-[760px] space-y-6 pb-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div className="space-y-1">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--emerald-deep,#106b4f)]">
              {workspace.lab.title}
            </p>
            <h1 className="font-serif text-[23px] font-semibold tracking-tight text-[var(--ink)]">
              {workspace.anchor.name} ({workspace.anchor.ticker}) vs. {workspace.peer.name} (
              {workspace.peer.ticker})
            </h1>
            <p className="text-[13px] text-[var(--ink-muted)]">
              {workspace.anchor.fiscal_year_label} Form 10-K · {workspace.anchor.units_note}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={workspace.anchor.edgar_url}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[var(--line)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink)] hover:border-[var(--ink-muted)]"
            >
              View SEC filing ↗
            </a>
            {editable && !workspace.lab.is_class_gate && onSkip ? (
              <button
                type="button"
                disabled={busy}
                onClick={onSkip}
                className="rounded-full px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink-muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--ink)] disabled:opacity-60"
              >
                Skip Lab 1.1 for now
              </button>
            ) : null}
          </div>
        </div>

        {workspace.carryover ? <LabCarryoverBanner carryover={workspace.carryover} /> : null}

        {workspace.visual_surface ? (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-4">
            {renderVisualSurface ? (
              renderVisualSurface(workspace.visual_surface)
            ) : (
              <VisualRenderer
                snapshot={workspace.visual_surface}
                interactive={editable}
                localCalculator={lab12Sync?.localCalculator}
                remoteCompute={lab12Sync?.remoteCompute}
                onInputChange={handleVisualInputChange}
                onAction={handleVisualAction}
              />
            )}
          </div>
        ) : (
          <div
            data-course-content=""
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {workspace.computed_metrics.slice(0, 6).map((metric) => (
              <div
                key={metric.path}
                className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-3"
              >
                <p className="text-[12px] font-medium text-[var(--ink-muted)]">{metric.label}</p>
                <p className="mt-1 font-mono text-[18px] font-semibold text-[var(--ink)]">
                  {metric.formatted_value}
                </p>
                {metric.peer_formatted_value ? (
                  <p className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                    {workspace.peer.ticker}: {metric.peer_formatted_value}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {/* Step 1: Spot core filing lines */}
        <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[var(--ink)]">
              {isLab12
                ? "Step 1 · Spot the debt, lease, and earnings lines in the 10-K"
                : "Step 1 · Spot the cash bridge in the 10-K"}
            </h2>
            <span className="text-[12px] text-[var(--ink-muted)]">
              Tagged {inputs.tagged_line_ids.length} lines
            </span>
          </div>
          <p className="text-[13.5px] text-[var(--ink-muted)]">
            {isLab12
              ? "Mark Operating Income (EBIT), Gross Interest Expense, ASC 842 Operating Lease Liabilities, and Cash & Short-Term Investments before adjusting ratios and stress-testing coverage."
              : "Mark Net Income, Operating Cash Flow, Capital Expenditures, and Ending Cash & Restricted Cash so you can trace accrual profit into cash."}
          </p>

          <div data-course-content="" className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[var(--line)] text-[12px] text-[var(--ink-muted)]">
                  <th className="py-2 pr-3 font-medium">Filing line</th>
                  <th className="py-2 pr-3 font-medium">Statement</th>
                  <th className="py-2 pr-3 text-right font-medium">{workspace.anchor.ticker}</th>
                  <th className="py-2 pr-3 text-right font-medium">{workspace.peer.ticker}</th>
                  <th className="py-2 text-right font-medium">Mark</th>
                </tr>
              </thead>
              <tbody>
                {workspace.filing_lines.map((line) => {
                  const isTagged = taggedSet.has(line.line_id);
                  return (
                    <tr key={line.line_id} className="border-b border-[var(--line)]/60 last:border-0">
                      <td className="py-2 pr-3 font-medium text-[var(--ink)]">{line.label}</td>
                      <td className="py-2 pr-3 text-[12.5px] text-[var(--ink-muted)]">
                        {STATEMENT_LABELS[line.statement]}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-[var(--ink)]">
                        {line.formatted_anchor}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-[var(--ink-muted)]">
                        {line.formatted_peer}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          disabled={!editable || !line.taggable}
                          aria-pressed={isTagged}
                          aria-label={`Tag ${line.label}`}
                          onClick={() => toggleTag(line.line_id)}
                          className={`rounded-full px-2.5 py-1 text-[12px] font-medium transition ${
                            isTagged
                              ? "bg-[var(--emerald-deep,#106b4f)] text-white"
                              : "border border-[var(--line)] text-[var(--ink)] hover:border-[var(--ink-muted)]"
                          } disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          {isTagged ? "Tagged" : "Tag"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Step 2 & Step 3: Lab 1.2 screen/dual-verdict vs Lab 1.1 cash-check/single-verdict */}
        {isLab12 ? (
          <>
            <Lab12Step2Checks
              workspace={workspace}
              inputs={inputs}
              editable={editable}
              roicText={roicText}
              covText={covText}
              stressCovText={stressCovText}
              onRoicChange={(raw) => {
                setRoicText(raw);
                setInputs((prev) => ({
                  ...prev,
                  step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                  user_basis_b_roic_pct: parseOptionalNumber(raw),
                }));
              }}
              onCovChange={(raw) => {
                setCovText(raw);
                setInputs((prev) => ({
                  ...prev,
                  step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                  user_all_in_coverage: parseOptionalNumber(raw),
                }));
              }}
              onStressCovChange={(raw) => {
                setStressCovText(raw);
                setInputs((prev) => ({
                  ...prev,
                  step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                  user_stressed_all_in_coverage: parseOptionalNumber(raw),
                }));
              }}
              onUpdateInputs={setInputs}
            />
            <Lab12Step3Verdicts
              workspace={workspace}
              inputs={inputs}
              editable={editable}
              selectedPills={selectedPills}
              onSelectLender={(option) =>
                setInputs((prev) => ({
                  ...prev,
                  step: Math.max(prev.step, 3) as LabPhase1Inputs["step"],
                  primary_call: option,
                }))
              }
              onSelectOwner={(option) =>
                setInputs((prev) => ({
                  ...prev,
                  step: Math.max(prev.step, 3) as LabPhase1Inputs["step"],
                  secondary_call: option,
                }))
              }
              onTogglePill={toggleEvidencePill}
            />
          </>
        ) : (
          <>
        {/* Step 2: Deterministic numerical checks + clinic tie-back */}
        <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-4">
          <h2 className="text-[15px] font-semibold text-[var(--ink)]">
            Step 2 · Verify the cash checks
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <label htmlFor="lab-fcf-input" className="block space-y-1.5">
              <span className="block text-[13px] font-medium text-[var(--ink)]">
                Headline Free Cash Flow ($M)
              </span>
              <input
                id="lab-fcf-input"
                type="text"
                inputMode="decimal"
                disabled={!editable}
                value={fcfText}
                onChange={(e) => {
                  const val = e.target.value;
                  setFcfText(val);
                  setInputs((prev) => ({
                    ...prev,
                    step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                    user_headline_fcf: parseOptionalNumber(val),
                  }));
                }}
                placeholder="Operating Cash Flow minus CapEx"
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2 font-mono text-[14px] text-[var(--ink)] disabled:opacity-60"
              />
            </label>

            <label htmlFor="lab-cash-input" className="block space-y-1.5">
              <span className="block text-[13px] font-medium text-[var(--ink)]">
                Balance sheet cash and restricted cash ($M)
              </span>
              <input
                id="lab-cash-input"
                type="text"
                inputMode="decimal"
                disabled={!editable}
                value={cashText}
                onChange={(e) => {
                  const val = e.target.value;
                  setCashText(val);
                  setInputs((prev) => ({
                    ...prev,
                    step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                    user_cash_reconciled_total: parseOptionalNumber(val),
                  }));
                }}
                placeholder="Reconcile to ending cash flow"
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2 font-mono text-[14px] text-[var(--ink)] disabled:opacity-60"
              />
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-[13px] font-medium text-[var(--ink)]">
              Did dividends and share buybacks exceed Headline Free Cash Flow?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!editable}
                aria-pressed={inputs.user_payout_exceeds_fcf === true}
                onClick={() =>
                  setInputs((prev) => ({
                    ...prev,
                    step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                    user_payout_exceeds_fcf: true,
                  }))
                }
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
                  inputs.user_payout_exceeds_fcf === true
                    ? "bg-[var(--emerald-deep,#106b4f)] text-white"
                    : "border border-[var(--line)] text-[var(--ink)]"
                } disabled:opacity-60`}
              >
                Yes, payouts exceed FCF
              </button>
              <button
                type="button"
                disabled={!editable}
                aria-pressed={inputs.user_payout_exceeds_fcf === false}
                onClick={() =>
                  setInputs((prev) => ({
                    ...prev,
                    step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                    user_payout_exceeds_fcf: false,
                  }))
                }
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
                  inputs.user_payout_exceeds_fcf === false
                    ? "bg-[var(--emerald-deep,#106b4f)] text-white"
                    : "border border-[var(--line)] text-[var(--ink)]"
                } disabled:opacity-60`}
              >
                No, FCF covers payouts
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p data-course-content="" className="text-[13px] font-medium text-[var(--ink)]">
              {workspace.clinic_tieback_prompt}
            </p>
            <div className="space-y-2">
              {workspace.clinic_tieback_options.map((opt) => {
                const chosen = inputs.clinic_tieback_choice === opt.option_id;
                return (
                  <button
                    key={opt.option_id}
                    type="button"
                    disabled={!editable}
                    aria-pressed={chosen}
                    onClick={() =>
                      setInputs((prev) => ({
                        ...prev,
                        step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                        clinic_tieback_choice: opt.option_id,
                      }))
                    }
                    className={`block w-full rounded-xl border px-3.5 py-2.5 text-left text-[13.5px] transition ${
                      chosen
                        ? "border-[var(--emerald-deep,#106b4f)] bg-emerald-50/70 font-medium text-[var(--ink)]"
                        : "border-[var(--line)] text-[var(--ink)] hover:border-[var(--ink-muted)]"
                    } disabled:opacity-60`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Step 3: Verdict + 2-3 Evidence Pills */}
        <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-4">
          <h2 className="text-[15px] font-semibold text-[var(--ink)]">
            Step 3 · Choose your verdict and 2–3 supporting numbers
          </h2>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {workspace.verdict_options.map((option) => {
              const selected = inputs.primary_call === option;
              return (
                <button
                  key={option}
                  type="button"
                  disabled={!editable}
                  aria-pressed={selected}
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      step: Math.max(prev.step, 3) as LabPhase1Inputs["step"],
                      primary_call: option,
                    }))
                  }
                  className={`rounded-xl border px-3.5 py-3 text-left text-[14px] font-semibold transition ${
                    selected
                      ? "border-[var(--emerald-deep,#106b4f)] bg-[var(--emerald-deep,#106b4f)] text-white"
                      : "border-[var(--line)] text-[var(--ink)] hover:border-[var(--ink-muted)]"
                  } disabled:opacity-60`}
                >
                  {option}
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-medium text-[var(--ink)]">Pin 2 or 3 filing figures</span>
              <span className="text-[var(--ink-muted)]">
                Selected {inputs.selected_evidence_paths.length} of 3
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {workspace.available_evidence_pills.map((pill) => {
                const active = selectedPills.has(pill.computed_path);
                return (
                  <button
                    key={pill.computed_path}
                    type="button"
                    disabled={!editable}
                    aria-pressed={active}
                    onClick={() => toggleEvidencePill(pill.computed_path)}
                    className={`rounded-full border px-3 py-1.5 text-[13px] transition ${
                      active
                        ? "border-[var(--emerald-deep,#106b4f)] bg-emerald-50 font-semibold text-[var(--ink)]"
                        : "border-[var(--line)] text-[var(--ink)] hover:border-[var(--ink-muted)]"
                    } disabled:opacity-60`}
                  >
                    {pill.label}: <span className="font-mono">{pill.formatted_value}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
          </>
        )}

        {/* Step 4: Falsifier + Commit */}
        <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-4">
          <h2 className="text-[15px] font-semibold text-[var(--ink)]">
            Step 4 · Name your falsifier and commit
          </h2>

          <label htmlFor="lab-falsifier-input" className="block space-y-1.5">
            <span className="block text-[13px] font-medium text-[var(--ink)]">
              What would change your call?
            </span>
            <textarea
              id="lab-falsifier-input"
              rows={3}
              disabled={!editable}
              value={inputs.falsifier}
              onChange={(e) =>
                setInputs((prev) => ({
                  ...prev,
                  step: 4,
                  falsifier: e.target.value,
                }))
              }
              placeholder="Write 1–2 plain sentences naming the filing shift that would change your verdict."
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-[14px] text-[var(--ink)] disabled:opacity-60"
            />
          </label>

          {workspace.phase1_verification.checks.length > 0 ? (
            <ul className="space-y-1.5 rounded-xl bg-[var(--paper)] p-3 text-[13px]">
              {workspace.phase1_verification.checks.map((chk) => (
                <li key={chk.check_id} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className={chk.passed ? "text-emerald-700" : "text-amber-700"}
                  >
                    {chk.passed ? "✓" : "•"}
                  </span>
                  <span className="text-[var(--ink)]">{chk.label}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {editable ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => onSaveCheckpoint(currentSnapshot())}
                className="rounded-full border border-[var(--line)] px-4 py-2 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--ink-muted)] disabled:opacity-60"
              >
                Save draft
              </button>
              <button
                type="button"
                disabled={!canCommit}
                onClick={() => onCommit(currentSnapshot())}
                className="rounded-full bg-[var(--emerald-deep,#106b4f)] px-5 py-2.5 text-[14px] font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Commit Decision Brief
              </button>
            </div>
          ) : (
            <p className="text-[13px] text-[var(--ink-muted)]">
              Your draft is locked in for defense on the right. Use Revise Brief if you want to
              update your numbers.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
