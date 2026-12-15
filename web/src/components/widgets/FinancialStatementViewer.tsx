"use client";

import { useId, useMemo, useState } from "react";
import {
  Building2,
  Check,
  CircleCheck,
  CircleX,
  Eye,
  HandHelping,
  Info,
  RotateCcw,
} from "lucide-react";
import type {
  FinancialStatementViewerProps,
  StatementDriver,
  StatementRow,
  StatementRowRole,
  StatementSection,
} from "@/lib/a2ui/schemas";
import { computeStatementScenario, type StatementScenarioResult } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionInputValue,
  type InteractionOutputValue,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { ChartSlider } from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  buttonClass,
  Chip,
  cn,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";
import { useOverflowFocus } from "./useOverflowFocus";

type Props = FinancialStatementViewerProps & { onAction?: WidgetActionHandler };

const CLINIC_PAYMENT_KEY = "clinic-invoice-payment";

function rememberedClinicPayment(storageKey: string): "this-month" | "next-month" | null {
  if (typeof window === "undefined") return null;
  const value = window.sessionStorage.getItem(storageKey);
  return value === "this-month" || value === "next-month" ? value : null;
}

function formatDelta(delta: number, isUsd: boolean): string {
  const sign = delta > 0 ? "+" : "-";
  const abs = Math.abs(delta);
  const decimals = Math.abs(abs - Math.round(abs)) < 1e-6 ? 0 : 2;
  return `${sign}${isUsd ? "$" : ""}${formatNumber(abs, decimals)}`;
}

const GUIDE = WIDGET_GUIDES.FinancialStatementViewer;

function scenarioMapOf(res: StatementScenarioResult): Record<string, number> {
  return {
    revenue: res.revenue,
    cogs: res.cogs,
    gross_profit: res.grossProfit,
    sga: res.sga,
    depreciation: res.depreciation,
    operating_income: res.operatingIncome,
    interest_expense: res.interestExpense,
    taxable_income: res.taxableIncome,
    income_taxes: res.incomeTaxes,
    net_income: res.netIncome,
    profit: res.netIncome,
    delta_ncwc: res.deltaNcwc === 0 ? 0 : -res.deltaNcwc,
    non_cash_working_capital: res.accountsReceivable + res.inventory - res.deferredRevenue,
    operating_cash_flow: res.operatingCashFlow,
    cfo: res.operatingCashFlow,
    investing_cash_flow: res.investingCashFlow,
    capex_out: res.investingCashFlow,
    cfi: res.investingCashFlow,
    financing_cash_flow: res.financingCashFlow,
    cff: res.financingCashFlow,
    change_in_cash: res.changeInCash,
    free_cash_flow: res.freeCashFlow,
    fcf: res.freeCashFlow,
    cash: res.endCash,
    accounts_receivable: res.accountsReceivable,
    ar: res.accountsReceivable,
    inventory: res.inventory,
    ppe_net: res.endPpe,
    total_assets: res.totalAssets,
    deferred_revenue: res.deferredRevenue,
    long_term_debt: res.longTermDebt,
    total_debt: res.longTermDebt,
    total_liabilities: res.totalLiabilities,
    book_equity: res.bookEquity,
    total_equity: res.bookEquity,
    total_liabilities_and_equity: res.totalLiabilitiesAndEquity,
  };
}

function driverDefaults(drivers: readonly StatementDriver[]): Record<string, number> {
  return Object.fromEntries(drivers.map((d) => [d.key, d.value]));
}

function formatCell(value: number | null): string {
  if (value === null) return "—";
  if (value < 0) return `(${formatNumber(Math.abs(value), 2)})`;
  return formatNumber(value, 2);
}

function roleRowClass(role: StatementRowRole | undefined): string {
  if (role === "header") return "bg-[var(--wash)] font-semibold text-[var(--ink-2)]";
  if (role === "subtotal") return "border-t border-[var(--line)] bg-[var(--paper)] font-semibold text-[var(--ink)]";
  if (role === "total") return "border-t border-[var(--ink-2)] border-b-4 border-double bg-[var(--wash)]/70 font-semibold text-[var(--ink)]";
  return "border-t border-[var(--rule)] text-[var(--ink)]";
}

function matchesNumeric(actual: number, expected: number): boolean {
  const tol = Math.max(0.5, Math.abs(expected) * 0.015);
  return Math.abs(actual - expected) <= tol;
}

/**
 * Authentic multi-period company financial statements (Income Statement, Balance Sheet, Cash Flow)
 * supporting line-by-line inspection, spot-item discovery, fill-in practice, and deterministic
 * what-if simulations.
 */
export function FinancialStatementViewer({
  companyName,
  filingBadge,
  isIllustrative = false,
  unitLabel,
  mode = "explore",
  prompt,
  hint,
  targetRowKey,
  misconceptionTag,
  scenarioKey,
  scenarioBaseline,
  statements,
  drivers = [],
  explanation,
  sourceChunkIds = [],
  onAction,
}: Props) {
  const idBase = useId();
  const [activeTabId, setActiveTabId] = useState<string>(statements[0]?.id ?? "");
  const [selectedMeaningKey, setSelectedMeaningKey] = useState<string | null>(null);
  const [spotPickedKey, setSpotPickedKey] = useState<string | null>(null);
  const [fillInputs, setFillInputs] = useState<Record<string, string>>({});
  const [fillChecked, setFillChecked] = useState<boolean | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const { user } = useDiversifiedAuth();
  const isClinicInvoice = scenarioKey === "clinic-invoice";
  const clinicDriver = isClinicInvoice ? drivers[0] : undefined;
  const clinicPaymentKey = `${CLINIC_PAYMENT_KEY}:${user?.id ?? "guest"}`;
  const [clinicPaymentState, setClinicPaymentState] = useState<{
    key: string;
    value: "this-month" | "next-month" | null;
  }>(() => ({
    key: clinicPaymentKey,
    value: isClinicInvoice ? rememberedClinicPayment(clinicPaymentKey) : null,
  }));
  const clinicPayment = isClinicInvoice
    ? clinicPaymentState.key === clinicPaymentKey
      ? clinicPaymentState.value
      : rememberedClinicPayment(clinicPaymentKey)
    : null;

  const driverBasis = `${scenarioKey ?? ""}:${drivers.map((d) => `${d.key}=${d.value}`).join("|")}`;
  const [sliderState, setSliderState] = useState<{ basis: string; values: Record<string, number> }>(() => ({
    basis: driverBasis,
    values: driverDefaults(drivers),
  }));
  const currentDrivers = useMemo(() => {
    const values = sliderState.basis === driverBasis ? sliderState.values : driverDefaults(drivers);
    if (!clinicDriver || !clinicPayment) return values;
    const outstanding = clinicPayment === "this-month" ? clinicDriver.min : clinicDriver.max;
    return { ...values, [clinicDriver.key]: outstanding };
  }, [clinicDriver, clinicPayment, driverBasis, drivers, sliderState]);
  const baselineDrivers = useMemo(() => driverDefaults(drivers), [drivers]);

  const {
    ref: scrollerRef,
    overflowing: scrollerOverflowing,
    focusProps: scrollerProps,
  } = useOverflowFocus("Financial statement table");

  const activeStatement: StatementSection | undefined =
    statements.find((s) => s.id === activeTabId) ?? statements[0];

  const scenarioScenario = useMemo(() => {
    if (mode !== "what_if" || drivers.length === 0) return null;
    return computeStatementScenario({ ...(scenarioBaseline ?? {}), ...currentDrivers });
  }, [mode, drivers.length, scenarioBaseline, currentDrivers]);

  const baselineScenario = useMemo(() => {
    if (mode !== "what_if" || drivers.length === 0) return null;
    return computeStatementScenario({ ...(scenarioBaseline ?? {}), ...baselineDrivers });
  }, [mode, drivers.length, scenarioBaseline, baselineDrivers]);

  const liveValueMap = useMemo(
    () => (scenarioScenario ? scenarioMapOf(scenarioScenario) : null),
    [scenarioScenario],
  );
  const baselineValueMap = useMemo(
    () => (baselineScenario ? scenarioMapOf(baselineScenario) : null),
    [baselineScenario],
  );

  const rowDeltaMap = useMemo(() => {
    const out: Record<string, number> = {};
    if (mode !== "what_if" || !liveValueMap || !baselineValueMap) return out;
    for (const key of Object.keys(liveValueMap)) {
      const liveVal = liveValueMap[key];
      const baseVal = baselineValueMap[key];
      if (liveVal !== undefined && baseVal !== undefined && Math.abs(liveVal - baseVal) > 1e-6) {
        out[key] = liveVal - baseVal;
      }
    }
    return out;
  }, [mode, liveValueMap, baselineValueMap]);

  const changedStatementIds = useMemo(() => {
    const ids = new Set<string>();
    if (mode !== "what_if" || Object.keys(rowDeltaMap).length === 0) return ids;
    for (const stmt of statements) {
      if (stmt.rows.some((row) => rowDeltaMap[row.key] !== undefined)) {
        ids.add(stmt.id);
      }
    }
    return ids;
  }, [mode, rowDeltaMap, statements]);

  const displayedRows: StatementRow[] = useMemo(() => {
    if (!activeStatement) return [];
    if (!liveValueMap) return activeStatement.rows;
    return activeStatement.rows.map((row) => {
      const updated = liveValueMap[row.key];
      if (updated === undefined || row.values.length === 0) return row;
      const nextValues = [...row.values];
      nextValues[nextValues.length - 1] = updated;
      return { ...row, values: nextValues };
    });
  }, [activeStatement, liveValueMap]);

  // Build fill-in targets across active statement (or all statements)
  const fillCells = useMemo(() => {
    const out: Array<{ statementId: string; rowKey: string; colIdx: number; expected: number; label: string }> = [];
    for (const stmt of statements) {
      for (const row of stmt.rows) {
        if (!row.editableIndices?.length) continue;
        for (const colIdx of row.editableIndices) {
          const val = row.values[colIdx];
          if (typeof val === "number" && Number.isFinite(val)) {
            out.push({
              statementId: stmt.id,
              rowKey: row.key,
              colIdx,
              expected: val,
              label: `${row.label} (${stmt.periods[colIdx] ?? `Col ${colIdx + 1}`})`,
            });
          }
        }
      }
    }
    return out;
  }, [statements]);

  const targetRow = useMemo(() => {
    if (!targetRowKey) return undefined;
    for (const stmt of statements) {
      const found = stmt.rows.find((r) => r.key === targetRowKey);
      if (found) return found;
    }
    return undefined;
  }, [statements, targetRowKey]);

  const meaningRow = useMemo(() => {
    if (!selectedMeaningKey || !activeStatement) return undefined;
    return activeStatement.rows.find((r) => r.key === selectedMeaningKey);
  }, [activeStatement, selectedMeaningKey]);

  // Latest interaction report for WidgetInteractionBar
  const [explicitReport, setExplicitReport] = useState<InteractionReport | null>(null);

  const sliderChanged =
    mode === "what_if" &&
    ((isClinicInvoice && clinicPayment !== null) ||
      drivers.some((d) => Math.abs((currentDrivers[d.key] ?? d.value) - d.value) > 1e-9));

  const liveSliderReport: InteractionReport | null = useMemo(() => {
    if (!sliderChanged || !scenarioScenario || !baselineScenario) return null;
    const inputs: Record<string, InteractionInputValue> = {};
    for (const d of drivers) {
      inputs[d.key] = currentDrivers[d.key] ?? d.value;
    }
    if (misconceptionTag) inputs.misconception_tag = misconceptionTag;
    const outputs: Record<string, InteractionOutputValue> = {
      net_income: scenarioScenario.netIncome,
      operating_cash_flow: scenarioScenario.operatingCashFlow,
      end_cash: scenarioScenario.endCash,
      is_correct: 1,
    };
    const baselineOutputs: Record<string, InteractionOutputValue> = {
      net_income: baselineScenario.netIncome,
      operating_cash_flow: baselineScenario.operatingCashFlow,
      end_cash: baselineScenario.endCash,
    };
    return {
      widget: "FinancialStatementViewer",
      interactionType: "statement_what_if",
      summary: `Adjusted ${companyName} scenario: Net Income is ${formatNumber(scenarioScenario.netIncome, 2)}, Operating Cash Flow is ${formatNumber(scenarioScenario.operatingCashFlow, 2)}, Ending Cash is ${formatNumber(scenarioScenario.endCash, 2)}.`,
      inputs,
      outputs,
      baselineOutputs,
    };
  }, [sliderChanged, scenarioScenario, baselineScenario, drivers, currentDrivers, misconceptionTag, companyName]);

  const activeReport = explicitReport ?? liveSliderReport;
  const interaction = useWidgetInteraction(activeReport, onAction);

  function handleSpotPick(row: StatementRow) {
    if (row.role === "header") return;
    setSpotPickedKey(row.key);
    const isHit = targetRowKey ? row.key === targetRowKey : true;
    const nextReport: InteractionReport = {
      widget: "FinancialStatementViewer",
      interactionType: "statement_spot",
      summary: isHit
        ? `Identified "${row.label}" on ${companyName}'s statement.`
        : `Selected "${row.label}" on ${companyName}'s statement instead of the target line.`,
      inputs: {
        selected_row: row.key,
        target_row: targetRowKey ?? "",
        ...(misconceptionTag && !isHit ? { misconception_tag: misconceptionTag } : {}),
      },
      outputs: { is_correct: isHit ? 1 : 0 },
    };
    setExplicitReport(nextReport);
    interaction.share(nextReport);
  }

  function handleFillCheck() {
    if (fillCells.length === 0) return;
    let allRight = true;
    const submittedNums: Record<string, InteractionInputValue> = {};
    for (const cell of fillCells) {
      const k = `${cell.statementId}:${cell.rowKey}:${cell.colIdx}`;
      const raw = (fillInputs[k] ?? "").trim();
      const parsed = Number(raw);
      if (raw === "" || !Number.isFinite(parsed) || !matchesNumeric(parsed, cell.expected)) {
        allRight = false;
      }
      if (Number.isFinite(parsed)) {
        submittedNums[cell.rowKey] = parsed;
      }
    }
    setFillChecked(allRight);
    if (!allRight && misconceptionTag) {
      submittedNums.misconception_tag = misconceptionTag;
    }
    const nextReport: InteractionReport = {
      widget: "FinancialStatementViewer",
      interactionType: "statement_fill",
      summary: allRight
        ? `Calculated the missing statement line(s) for ${companyName} accurately.`
        : `Entered values for ${companyName}'s statement that need another look.`,
      inputs: submittedNums,
      outputs: { is_correct: allRight ? 1 : 0 },
    };
    setExplicitReport(nextReport);
    interaction.share(nextReport);
  }

  function handleRevealAnswer() {
    setRevealed(true);
    if (mode === "spot_item" && targetRowKey) {
      setSpotPickedKey(targetRowKey);
    } else if (mode === "fill_in") {
      const filled: Record<string, string> = {};
      for (const cell of fillCells) {
        filled[`${cell.statementId}:${cell.rowKey}:${cell.colIdx}`] = String(cell.expected);
      }
      setFillInputs((prev) => ({ ...prev, ...filled }));
      setFillChecked(true);
    }
    const nextReport: InteractionReport = {
      widget: "FinancialStatementViewer",
      interactionType: "reveal_answer",
      summary: `Asked to see the answer for ${companyName} (${prompt.slice(0, 80)}).`,
      inputs: {
        concept_id: targetRowKey ?? (fillCells[0]?.rowKey || companyName),
        mode,
      },
      outputs: { revealed: 1 },
    };
    setExplicitReport(nextReport);
    interaction.share(nextReport);
  }

  function handleDoneExploring() {
    const nextReport: InteractionReport = {
      widget: "FinancialStatementViewer",
      interactionType: "statement_spot",
      summary: `Inspected ${companyName}'s financial statements (${activeStatement?.label ?? ""}).`,
      inputs: { company: companyName, mode },
      outputs: { is_correct: 1 },
    };
    setExplicitReport(nextReport);
    interaction.share(nextReport);
  }

  const hintId = `${idBase}-hint`;
  const allFillEntered =
    fillCells.length > 0 &&
    fillCells.every((c) => {
      const raw = (fillInputs[`${c.statementId}:${c.rowKey}:${c.colIdx}`] ?? "").trim();
      return raw !== "" && Number.isFinite(Number(raw));
    });

  return (
    <WidgetCard
      name="FinancialStatementViewer"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={GUIDE.experimentPrompt}
      chunkId={sourceChunkIds[0]}
      heading={
        <WidgetHeading
          title={companyName}
          subtitle={prompt}
          accent={GUIDE.accent}
          compact
          eyebrow={
            <>
              <Chip tone={isIllustrative ? "neutral" : "accent"} className="font-medium">
                <Building2 aria-hidden="true" className="mr-1 size-3" />
                {isIllustrative ? `Illustrative Example · ${filingBadge}` : filingBadge}
              </Chip>
              <span className="font-mono text-[11px] font-medium text-[var(--muted)]">
                ({unitLabel})
              </span>
            </>
          }
        />
      }
    >
      {statements.length > 1 ? (
        <div
          role="group"
          aria-label={`${companyName} financial statements`}
          className="flex flex-wrap gap-1.5"
        >
          {statements.map((stmt) => {
            const active = stmt.id === activeStatement?.id;
            const stmtChanged = changedStatementIds.has(stmt.id);
            return (
              <button
                key={stmt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTabId(stmt.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors",
                  active
                    ? ACCENT_CLASS.equity.pill
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:text-[var(--ink)]",
                )}
              >
                {stmt.label}
                {stmtChanged ? (
                  <span className="ml-1 font-mono text-[10.5px] opacity-85">· changed</span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {clinicDriver ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{clinicDriver.label}</legend>
          <div className="flex flex-wrap gap-2">
            {(["next-month", "this-month"] as const).map((payment) => {
              const selected = (clinicPayment ?? "next-month") === payment;
              return (
                <button
                  key={payment}
                  type="button"
                  aria-pressed={selected}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-sm font-medium",
                    selected ? ACCENT_CLASS.cash.soft : "border-[var(--line)]",
                  )}
                  onClick={() => {
                    setClinicPaymentState({ key: clinicPaymentKey, value: payment });
                    if (typeof window !== "undefined") {
                      window.sessionStorage.setItem(clinicPaymentKey, payment);
                    }
                  }}
                >
                  {payment === "this-month" ? "Paid this month" : "Paid next month"}
                </button>
              );
            })}
          </div>
          {scenarioScenario ? (
            <p className="text-sm tabular-nums" role="status">
              Bank cash: ${formatNumber(scenarioScenario.endCash)} · Profit: ${formatNumber(scenarioScenario.netIncome)}
            </p>
          ) : null}
          {scenarioScenario && baselineScenario ? (
            <p className="rounded-[10px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
              {clinicPayment === "this-month"
                ? `Paying this month moves $${formatNumber(Math.abs(scenarioScenario.endCash - baselineScenario.endCash), 0)} out of Money customers owe ($${formatNumber(scenarioScenario.accountsReceivable, 0)}) into Closing bank cash ($${formatNumber(scenarioScenario.endCash, 0)}). Work earned and Profit ($${formatNumber(scenarioScenario.netIncome, 0)}) stay the same.${explanation ? ` ${explanation}` : ""}`
                : explanation ||
                  "The customer has not paid yet, so the invoice stays in Money customers owe while profit already counts the earned work."}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {activeStatement ? (
        <div className="relative min-w-0 max-w-full">
          <div
            ref={scrollerRef}
            {...scrollerProps}
            className="studio-scroll max-w-full overflow-x-auto rounded-[12px] border border-[var(--line)] bg-[var(--paper)]"
          >
            <table className="w-full border-collapse text-[13px]">
              <caption className="sr-only">
                {companyName} — {activeStatement.label} ({unitLabel})
              </caption>
              <thead>
                <tr className="bg-[var(--wash)] text-[var(--muted)]">
                  <th
                    scope="col"
                    className="border-b border-[var(--rule)] px-3 py-2 text-left font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em]"
                  >
                    Line Item
                  </th>
                  {activeStatement.periods.map((period) => (
                    <th
                      key={period}
                      scope="col"
                      className="border-b border-[var(--rule)] px-3 py-2 text-right font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap"
                    >
                      {period}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayedRows.map((row) => {
                  const isSpotTarget = mode === "spot_item" && row.key === targetRowKey;
                  const isPicked = spotPickedKey === row.key;
                  const pickedHit = isPicked && isSpotTarget;
                  const pickedMiss = isPicked && targetRowKey && !isSpotTarget;
                  const rowDelta = rowDeltaMap[row.key];
                  const isChanged = rowDelta !== undefined;
                  const rowHighlight =
                    pickedHit || (revealed && isSpotTarget)
                      ? "bg-fin-cash-bg"
                      : pickedMiss
                        ? "bg-fin-risk-bg"
                        : isChanged
                          ? rowDelta > 0
                            ? "bg-fin-cash-bg"
                            : "bg-fin-debt-bg"
                          : "";
                  const indentPx = (row.indent ?? 0) * 14;
                  return (
                    <tr
                      key={row.key}
                      data-changed={isChanged ? "true" : undefined}
                      className={cn(roleRowClass(row.role), rowHighlight)}
                    >
                      <th
                        scope="row"
                        className="px-3 py-2 text-left font-normal"
                        style={{ paddingLeft: `${12 + indentPx}px` }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                            {mode === "spot_item" && row.role !== "header" ? (
                              <button
                                type="button"
                                aria-pressed={isPicked}
                                onClick={() => handleSpotPick(row)}
                                className={cn(
                                  "min-w-0 flex-1 rounded-[6px] px-1.5 py-0.5 text-left transition-colors hover:bg-[var(--wash)]",
                                  row.role === "total" || row.role === "subtotal"
                                    ? "font-semibold"
                                    : "font-medium",
                                )}
                              >
                                {row.label}
                              </button>
                            ) : (
                              <span
                                className={cn(
                                  row.role === "total" || row.role === "subtotal" || row.role === "header"
                                    ? "font-semibold"
                                    : "font-normal",
                                )}
                              >
                                {row.label}
                              </span>
                            )}
                            {isChanged ? (
                              <span
                                data-changed-row={row.key}
                                className={cn(
                                  "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                                  rowDelta > 0 ? ACCENT_CLASS.cash.soft : ACCENT_CLASS.debt.soft,
                                )}
                              >
                                Changed {formatDelta(rowDelta, isClinicInvoice)}
                              </span>
                            ) : null}
                          </div>
                          {row.plainMeaning ? (
                            <button
                              type="button"
                              aria-label={`Plain meaning of ${row.label}`}
                              aria-pressed={selectedMeaningKey === row.key}
                              onClick={() =>
                                setSelectedMeaningKey((cur) => (cur === row.key ? null : row.key))
                              }
                              className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--wash)] hover:text-[var(--ink)]"
                            >
                              <Info aria-hidden="true" className="size-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </th>
                      {row.values.map((val, colIdx) => {
                        const editable =
                          mode === "fill_in" && (row.editableIndices?.includes(colIdx) ?? false);
                        const cellKey = `${activeStatement.id}:${row.key}:${colIdx}`;
                        const periodLabel = activeStatement.periods[colIdx] ?? `Period ${colIdx + 1}`;
                        return (
                          <td
                            key={colIdx}
                            className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap"
                          >
                            {editable ? (
                              <input
                                type="number"
                                step="any"
                                aria-label={`${row.label} for ${periodLabel}`}
                                value={fillInputs[cellKey] ?? ""}
                                onChange={(e) =>
                                  setFillInputs((prev) => ({ ...prev, [cellKey]: e.target.value }))
                                }
                                placeholder="?"
                                className="w-24 rounded-[8px] border border-[var(--line)] bg-[var(--paper)] px-2 py-1 text-right font-mono text-[13px] tabular-nums text-[var(--ink)]"
                              />
                            ) : (
                              formatCell(val)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {scrollerOverflowing ? (
            <p className="mt-1 text-[11px] text-[var(--muted)]">Scroll sideways to see every period.</p>
          ) : null}
        </div>
      ) : null}

      {meaningRow?.plainMeaning ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[12px] border border-fin-structure-border bg-fin-structure-bg px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink)]"
        >
          <span className="font-semibold text-fin-structure-ink">{meaningRow.label}: </span>
          {meaningRow.plainMeaning}
        </div>
      ) : null}

      {mode === "what_if" && drivers.length > 0 && !clinicDriver ? (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {drivers.map((driver) => {
            const val = currentDrivers[driver.key] ?? driver.value;
            return (
              <ChartSlider
                key={driver.key}
                id={`${idBase}-driver-${driver.key}`}
                label={driver.label}
                value={val}
                min={driver.min}
                max={driver.max}
                step={driver.step}
                unit={driver.unit}
                accent={GUIDE.accent}
                baselineValue={driver.value}
                description={driver.description}
                descriptionId={driver.description ? `${idBase}-desc-${driver.key}` : undefined}
                onChange={(nextVal) =>
                  setSliderState({
                    basis: driverBasis,
                    values: { ...currentDrivers, [driver.key]: nextVal },
                  })
                }
              />
            );
          })}
        </div>
      ) : null}

      {mode === "spot_item" && spotPickedKey ? (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "flex items-start gap-2 rounded-[12px] border px-3.5 py-2.5 text-[13.5px]",
            spotPickedKey === targetRowKey || !targetRowKey
              ? ACCENT_CLASS.cash.soft
              : ACCENT_CLASS.risk.soft,
          )}
        >
          {spotPickedKey === targetRowKey || !targetRowKey ? (
            <CircleCheck aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.cash.text)} />
          ) : (
            <CircleX aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.risk.text)} />
          )}
          <p className="text-[var(--ink)]">
            {spotPickedKey === targetRowKey || !targetRowKey
              ? explanation || "Nice find — that is the exact statement line."
              : `Look closer — you picked "${activeStatement?.rows.find((r) => r.key === spotPickedKey)?.label ?? spotPickedKey}" instead of ${targetRow?.label ?? "the target line"}.`}
          </p>
        </div>
      ) : null}

      {mode === "fill_in" && fillChecked !== null ? (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "flex items-start gap-2 rounded-[12px] border px-3.5 py-2.5 text-[13.5px]",
            fillChecked ? ACCENT_CLASS.cash.soft : ACCENT_CLASS.risk.soft,
          )}
        >
          {fillChecked ? (
            <CircleCheck aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.cash.text)} />
          ) : (
            <CircleX aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.risk.text)} />
          )}
          <p className="text-[var(--ink)]">
            {fillChecked
              ? explanation || "Exact match — your numbers reconcile with the statement."
              : "Not quite yet — check the rows directly above this total and try again."}
          </p>
        </div>
      ) : null}

      {revealed && explanation ? (
        <p className="rounded-[12px] border border-fin-equity-border bg-fin-equity-bg px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink)]">
          {explanation}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {mode === "fill_in" && fillCells.length > 0 ? (
          <button
            type="button"
            disabled={!allFillEntered}
            onClick={handleFillCheck}
            className={buttonClass("primary", "h-8 px-3 text-[12.5px]")}
          >
            <Check aria-hidden="true" className="size-3.5" />
            Check answer
          </button>
        ) : null}

        {mode === "explore" ? (
          <button
            type="button"
            onClick={handleDoneExploring}
            className={buttonClass("primary", "h-8 px-3 text-[12.5px]")}
          >
            <Check aria-hidden="true" className="size-3.5" />
            Done inspecting
          </button>
        ) : null}

        {mode === "what_if" && sliderChanged ? (
          <button
            type="button"
            onClick={() => {
              setSliderState({ basis: driverBasis, values: driverDefaults(drivers) });
              if (isClinicInvoice) {
                setClinicPaymentState({ key: clinicPaymentKey, value: null });
                if (typeof window !== "undefined") {
                  window.sessionStorage.removeItem(clinicPaymentKey);
                }
              }
              setExplicitReport(null);
            }}
            className={buttonClass("ghost", "h-8 px-2.5 text-[12.5px]")}
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            Reset numbers
          </button>
        ) : null}

        {hint ? (
          <button
            type="button"
            aria-expanded={hintOpen}
            aria-controls={hintOpen ? hintId : undefined}
            onClick={() => setHintOpen((o) => !o)}
            className={buttonClass("ghost", "h-8 px-2.5 text-[12.5px]")}
          >
            <HandHelping aria-hidden="true" className="size-3.5" />
            {hintOpen ? "Hide hint" : "Hint"}
          </button>
        ) : null}

        {!revealed && (mode === "spot_item" || mode === "fill_in") ? (
          <button
            type="button"
            onClick={handleRevealAnswer}
            className={buttonClass("secondary", "h-8 px-2.5 text-[12.5px]")}
          >
            <Eye aria-hidden="true" className="size-3.5" />
            Show me the answer
          </button>
        ) : null}
      </div>

      {hintOpen && hint ? (
        <p
          id={hintId}
          className={cn(
            "rounded-[12px] border px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink)]",
            ACCENT_CLASS.debt.soft,
          )}
        >
          {hint}
        </p>
      ) : null}

      <WidgetInteractionBar
        interaction={interaction}
        accent={GUIDE.accent}
        shareLabel="Check & share with Tutor"
      />
    </WidgetCard>
  );
}
