"use client";

import { useMemo } from "react";
import type {
  Lab12ClientScreenParams,
  LabCarryoverContext,
  LabPhase1Inputs,
  LabWorkspaceView,
} from "@/generated/api";
import { computeLab12Screen } from "@/lib/finance/class1Math";

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return `${value.toFixed(1)}%`;
}

function fmtX(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return `${value.toFixed(2)}x`;
}

function fmtMillions(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}M`;
}

export function buildLab12ScreenInput(
  params: Lab12ClientScreenParams,
  opts: {
    shockPct: number;
    includeLeaseBasisB: boolean;
    capitalizeRd: boolean;
    rdAmortLife: number;
    deductSbc: boolean;
  },
) {
  return {
    revenue: params.revenue,
    ebit: params.ebit,
    net_income: params.net_income,
    depreciation: params.depreciation,
    interest_expense: params.interest_expense,
    tax_rate: params.tax_rate,
    book_equity: params.book_equity,
    headline_debt: params.headline_debt,
    cash: params.cash,
    short_term_investments: params.short_term_investments,
    current_assets: params.current_assets,
    accounts_receivable: params.accounts_receivable,
    current_liabilities: params.current_liabilities,
    operating_lease_liability: opts.includeLeaseBasisB ? params.operating_lease_liability : 0,
    hidden_finance_lease_liability: opts.includeLeaseBasisB
      ? params.hidden_finance_lease_liability
      : 0,
    lease_discount_rate_pct: opts.includeLeaseBasisB ? params.lease_discount_rate_pct : 0,
    lease_commitments: opts.includeLeaseBasisB ? params.lease_commitments : [],
    thereafter_lease_commitment: opts.includeLeaseBasisB ? params.thereafter_lease_commitment : 0,
    uncommenced_lease_commitments: params.uncommenced_lease_commitments,
    capitalized_interest: params.capitalized_interest,
    operating_cash_flow: params.operating_cash_flow,
    capex: params.capex,
    stock_based_comp: opts.deductSbc ? params.stock_based_comp : 0,
    rsu_tax_withholdings: params.rsu_tax_withholdings,
    current_rd: opts.capitalizeRd && params.rd_applicable ? params.current_rd : 0,
    past_rd_by_year: opts.capitalizeRd && params.rd_applicable ? params.past_rd_by_year : [],
    rd_amort_life: opts.rdAmortLife,
    variable_costs: params.variable_costs,
    fixed_costs: params.fixed_costs,
    shock_pct: opts.shockPct,
  };
}

export function LabCarryoverBanner({ carryover }: { carryover: LabCarryoverContext }) {
  const isPrior = carryover.source === "prior_brief";
  const eyebrow = isPrior
    ? "Carried Over from Lab 1.1"
    : carryover.switched_from_ticker
      ? "Anchor Company Switched"
      : "Neutral Filing Baseline";

  return (
    <aside
      data-testid="lab-carryover-banner"
      data-carryover-source={carryover.source}
      aria-label={eyebrow}
      className={`rounded-2xl border p-4 ${
        isPrior
          ? "border-emerald-300/80 bg-emerald-50/50"
          : "border-[var(--line)] bg-[var(--paper-raised,#fffdf9)]"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--emerald-deep,#106b4f)]">
            {eyebrow}
          </p>
          <h2 data-course-content="" className="text-[15.5px] font-semibold text-[var(--ink)]">
            {carryover.ticker} vs. {carryover.peer_ticker} · {carryover.headline_call}
          </h2>
        </div>
        {carryover.switched_from_ticker ? (
          <span className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-[var(--ink-muted)]">
            {carryover.switched_from_ticker} → {carryover.ticker}
          </span>
        ) : null}
      </div>

      <p data-course-content="" className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--ink-muted)]">
        {carryover.summary}
      </p>

      {carryover.evidence_pills.length > 0 ? (
        <div data-course-content="" className="mt-2.5 flex flex-wrap gap-1.5">
          {carryover.evidence_pills.map((pill) => (
            <span
              key={pill.computed_path}
              className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-0.5 text-[12px] text-[var(--ink)]"
            >
              {pill.label}: <strong className="font-mono">{pill.formatted_value}</strong>
            </span>
          ))}
        </div>
      ) : null}

      {carryover.falsifier_or_truths ? (
        <p data-course-content="" className="mt-2.5 text-[12.5px] leading-relaxed text-[var(--ink-muted)]">
          <strong className="font-semibold text-[var(--ink)]">
            {isPrior ? "Lab 1.1 falsifier:" : "Verified filing context:"}
          </strong>{" "}
          {carryover.falsifier_or_truths}
        </p>
      ) : null}
    </aside>
  );
}

export interface Lab12Step2Props {
  workspace: LabWorkspaceView;
  inputs: LabPhase1Inputs;
  editable: boolean;
  roicText: string;
  covText: string;
  stressCovText: string;
  onRoicChange: (raw: string) => void;
  onCovChange: (raw: string) => void;
  onStressCovChange: (raw: string) => void;
  onUpdateInputs: (updater: (prev: LabPhase1Inputs) => LabPhase1Inputs) => void;
}

export function Lab12Step2Checks({
  workspace,
  inputs,
  editable,
  roicText,
  covText,
  stressCovText,
  onRoicChange,
  onCovChange,
  onStressCovChange,
  onUpdateInputs,
}: Lab12Step2Props) {
  const screenParams = workspace.screen_params;
  const rdApplicable = Boolean(screenParams?.rd_applicable);
  const rdLife = inputs.rd_amort_life_years ?? screenParams?.default_rd_amort_life ?? 5;

  const liveScreen = useMemo(() => {
    if (!screenParams) return null;
    return computeLab12Screen(
      buildLab12ScreenInput(screenParams, {
        shockPct: inputs.stress_shock_pct,
        includeLeaseBasisB: inputs.include_lease_basis_b,
        capitalizeRd: inputs.capitalize_rd,
        rdAmortLife: rdLife,
        deductSbc: inputs.deduct_sbc_from_fcf,
      }),
    );
  }, [
    inputs.capitalize_rd,
    inputs.deduct_sbc_from_fcf,
    inputs.include_lease_basis_b,
    inputs.stress_shock_pct,
    rdLife,
    screenParams,
  ]);

  const activeRoic =
    liveScreen && inputs.capitalize_rd && rdApplicable && liveScreen.rd_adjusted_roic_after_tax_pct !== null
      ? liveScreen.rd_adjusted_roic_after_tax_pct
      : liveScreen?.basis_b_roic_after_tax_pct;
  const activeFcf =
    liveScreen && inputs.deduct_sbc_from_fcf ? liveScreen.sbc_adjusted_fcf : liveScreen?.headline_fcf;
  const stressBreaks = Boolean(liveScreen?.stress_breaks_all_in_coverage);

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-4">
      <div className="space-y-1">
        <h2 className="text-[15px] font-semibold text-[var(--ink)]">
          Step 2 · Run the cleanup toggles and -20% revenue stress test
        </h2>
        <p className="text-[13px] text-[var(--ink-muted)]">
          Test how leases, R&amp;D, stock-based compensation, and a revenue drop affect coverage and
          returns, then record the canonical -20% filing checks below.
        </p>
      </div>

      {liveScreen ? (
        <div
          data-testid="lab12-stress-preview"
          className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3.5"
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <label htmlFor="lab12-shock-slider" className="font-medium text-[var(--ink)]">
                Revenue shock preview
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[13px] font-semibold text-[var(--ink)]">
                  {inputs.stress_shock_pct.toFixed(0)}%
                </span>
                {inputs.stress_shock_pct !== -20 ? (
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() =>
                      onUpdateInputs((prev) => ({
                        ...prev,
                        step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                        stress_shock_pct: -20,
                      }))
                    }
                    className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    Reset -20%
                  </button>
                ) : null}
              </div>
            </div>
            <input
              id="lab12-shock-slider"
              type="range"
              min={-30}
              max={0}
              step={5}
              disabled={!editable}
              value={inputs.stress_shock_pct}
              onChange={(e) => {
                const shock = Number(e.target.value);
                onUpdateInputs((prev) => ({
                  ...prev,
                  step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                  stress_shock_pct: shock,
                }));
              }}
              className="w-full accent-[var(--emerald-deep,#106b4f)]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!editable}
              aria-pressed={inputs.include_lease_basis_b}
              onClick={() =>
                onUpdateInputs((prev) => ({
                  ...prev,
                  step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                  include_lease_basis_b: !prev.include_lease_basis_b,
                }))
              }
              className={`rounded-full px-3 py-1 text-[12px] font-medium transition ${
                inputs.include_lease_basis_b
                  ? "bg-[var(--emerald-deep,#106b4f)] text-white"
                  : "border border-[var(--line)] text-[var(--ink)]"
              }`}
            >
              Basis B Leases
            </button>
            {rdApplicable ? (
              <button
                type="button"
                disabled={!editable}
                aria-pressed={inputs.capitalize_rd}
                onClick={() =>
                  onUpdateInputs((prev) => ({
                    ...prev,
                    step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                    capitalize_rd: !prev.capitalize_rd,
                  }))
                }
                className={`rounded-full px-3 py-1 text-[12px] font-medium transition ${
                  inputs.capitalize_rd
                    ? "bg-[var(--emerald-deep,#106b4f)] text-white"
                    : "border border-[var(--line)] text-[var(--ink)]"
                }`}
              >
                Capitalize R&amp;D ({rdLife}-yr)
              </button>
            ) : null}
            <button
              type="button"
              disabled={!editable}
              aria-pressed={inputs.deduct_sbc_from_fcf}
              onClick={() =>
                onUpdateInputs((prev) => ({
                  ...prev,
                  step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                  deduct_sbc_from_fcf: !prev.deduct_sbc_from_fcf,
                }))
              }
              className={`rounded-full px-3 py-1 text-[12px] font-medium transition ${
                inputs.deduct_sbc_from_fcf
                  ? "bg-[var(--emerald-deep,#106b4f)] text-white"
                  : "border border-[var(--line)] text-[var(--ink)]"
              }`}
            >
              SBC-Adjusted FCF
            </button>
          </div>

          <div data-course-content="" className="grid gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-2.5">
              <p className="text-[11px] text-[var(--ink-muted)]">Adjusted ROIC</p>
              <p data-testid="lab12-live-roic" className="mt-0.5 font-mono text-[15px] font-semibold text-[var(--ink)]">
                {fmtPct(activeRoic)}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Basis A: {fmtPct(liveScreen.basis_a_roic_after_tax_pct)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-2.5">
              <p className="text-[11px] text-[var(--ink-muted)]">All-In Coverage</p>
              <p data-testid="lab12-live-cov" className="mt-0.5 font-mono text-[15px] font-semibold text-[var(--ink)]">
                {fmtX(liveScreen.all_in_interest_coverage)}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Gross: {fmtX(liveScreen.gross_interest_coverage)}
              </p>
            </div>
            <div
              className={`rounded-xl border p-2.5 ${
                stressBreaks
                  ? "border-amber-300 bg-amber-50/70"
                  : "border-[var(--line)] bg-[var(--paper-raised,#fffdf9)]"
              }`}
            >
              <p className="text-[11px] text-[var(--ink-muted)]">
                Coverage ({inputs.stress_shock_pct.toFixed(0)}%)
              </p>
              <p
                data-testid="lab12-live-stressed-cov"
                className={`mt-0.5 font-mono text-[15px] font-semibold ${
                  stressBreaks ? "text-amber-950" : "text-[var(--ink)]"
                }`}
              >
                {fmtX(liveScreen.stressed_all_in_interest_coverage)}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                EBIT: {fmtMillions(liveScreen.stressed_ebit)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-2.5">
              <p className="text-[11px] text-[var(--ink-muted)]">
                {inputs.deduct_sbc_from_fcf ? "SBC-Adj FCF" : "Headline FCF"}
              </p>
              <p data-testid="lab12-live-fcf" className="mt-0.5 font-mono text-[15px] font-semibold text-[var(--ink)]">
                {fmtMillions(activeFcf)}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                ROE: {fmtPct(liveScreen.roe_pct)}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-3.5 sm:grid-cols-3">
        <label htmlFor="lab12-roic-input" className="block space-y-1.5">
          <span className="block text-[12.5px] font-medium text-[var(--ink)]">
            {rdApplicable ? "R&D-Adjusted Basis B ROIC (%)" : "Basis B After-Tax ROIC (%)"}
          </span>
          <input
            id="lab12-roic-input"
            type="text"
            inputMode="decimal"
            disabled={!editable}
            value={roicText}
            onChange={(e) => onRoicChange(e.target.value)}
            placeholder="e.g. 21.6"
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2 font-mono text-[14px] text-[var(--ink)] disabled:opacity-60"
          />
        </label>

        <label htmlFor="lab12-cov-input" className="block space-y-1.5">
          <span className="block text-[12.5px] font-medium text-[var(--ink)]">
            Baseline All-In Coverage (x)
          </span>
          <input
            id="lab12-cov-input"
            type="text"
            inputMode="decimal"
            disabled={!editable}
            value={covText}
            onChange={(e) => onCovChange(e.target.value)}
            placeholder="e.g. 13.8"
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2 font-mono text-[14px] text-[var(--ink)] disabled:opacity-60"
          />
        </label>

        <label htmlFor="lab12-stress-cov-input" className="block space-y-1.5">
          <span className="block text-[12.5px] font-medium text-[var(--ink)]">
            Stressed -20% Coverage (x)
          </span>
          <input
            id="lab12-stress-cov-input"
            type="text"
            inputMode="decimal"
            disabled={!editable}
            value={stressCovText}
            onChange={(e) => onStressCovChange(e.target.value)}
            placeholder="e.g. 4.5"
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2 font-mono text-[14px] text-[var(--ink)] disabled:opacity-60"
          />
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-medium text-[var(--ink)]">
          Does a -20% revenue shock push all-in interest coverage below 1.0x?
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!editable}
            aria-pressed={inputs.user_stress_breaks_coverage === true}
            onClick={() =>
              onUpdateInputs((prev) => ({
                ...prev,
                step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                user_stress_breaks_coverage: true,
              }))
            }
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
              inputs.user_stress_breaks_coverage === true
                ? "bg-[var(--emerald-deep,#106b4f)] text-white"
                : "border border-[var(--line)] text-[var(--ink)]"
            } disabled:opacity-60`}
          >
            Yes, coverage drops below 1.0x
          </button>
          <button
            type="button"
            disabled={!editable}
            aria-pressed={inputs.user_stress_breaks_coverage === false}
            onClick={() =>
              onUpdateInputs((prev) => ({
                ...prev,
                step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                user_stress_breaks_coverage: false,
              }))
            }
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
              inputs.user_stress_breaks_coverage === false
                ? "bg-[var(--emerald-deep,#106b4f)] text-white"
                : "border border-[var(--line)] text-[var(--ink)]"
            } disabled:opacity-60`}
          >
            No, coverage stays above 1.0x
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <p data-course-content="" className="text-[13px] font-medium text-[var(--ink)]">
          {workspace.clinic_tieback_prompt}
        </p>
        <div className="space-y-2">
          {workspace.clinic_tieback_options.map((opt) => {
            const chosen = inputs.screen_diagnostic_choice === opt.option_id;
            return (
              <button
                key={opt.option_id}
                type="button"
                disabled={!editable}
                aria-pressed={chosen}
                onClick={() =>
                  onUpdateInputs((prev) => ({
                    ...prev,
                    step: Math.max(prev.step, 2) as LabPhase1Inputs["step"],
                    screen_diagnostic_choice: opt.option_id,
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
  );
}

export interface Lab12Step3Props {
  workspace: LabWorkspaceView;
  inputs: LabPhase1Inputs;
  editable: boolean;
  selectedPills: ReadonlySet<string>;
  onSelectLender: (option: string) => void;
  onSelectOwner: (option: string) => void;
  onTogglePill: (path: string) => void;
}

export function Lab12Step3Verdicts({
  workspace,
  inputs,
  editable,
  selectedPills,
  onSelectLender,
  onSelectOwner,
  onTogglePill,
}: Lab12Step3Props) {
  return (
    <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-4">
      <h2 className="text-[15px] font-semibold text-[var(--ink)]">
        Step 3 · Choose your Lender &amp; Owner verdicts and 2–3 supporting numbers
      </h2>

      <div className="space-y-2">
        <p className="text-[13px] font-medium text-[var(--ink)]">
          {workspace.primary_verdict_label ?? "Lender Verdict"}
        </p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {workspace.verdict_options.map((option) => {
            const selected = inputs.primary_call === option;
            return (
              <button
                key={option}
                type="button"
                disabled={!editable}
                aria-pressed={selected}
                onClick={() => onSelectLender(option)}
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
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-medium text-[var(--ink)]">
          {workspace.secondary_verdict_label ?? "Owner Verdict"}
        </p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {workspace.secondary_verdict_options.map((option) => {
            const selected = inputs.secondary_call === option;
            return (
              <button
                key={option}
                type="button"
                disabled={!editable}
                aria-pressed={selected}
                onClick={() => onSelectOwner(option)}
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
                onClick={() => onTogglePill(pill.computed_path)}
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
  );
}
