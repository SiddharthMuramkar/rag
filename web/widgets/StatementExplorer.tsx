"use client";

import { useMemo, useState } from "react";
import { renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import type {
  CompanyFiling,
  FinancialStatementTable,
  StatementExplorerEvent,
  StatementLineItem,
  WidgetComponentProps,
} from "@/generated/widgets";

type StatementId = FinancialStatementTable["id"];

interface FlowTarget {
  raw: string;
  statementId: StatementId;
  statementLabel: string;
  rowKey: string;
  rowLabel: string;
}

const STATEMENT_ORDER: readonly StatementId[] = [
  "income_statement",
  "balance_sheet",
  "cash_flow",
];

function formatStatementValue(value: number | null): string {
  if (value === null) return "—";
  const abs = Math.abs(value).toLocaleString("en-US", {
    maximumFractionDigits: Math.abs(value) < 10 ? 2 : 0,
  });
  return value < 0 ? `(${abs})` : abs;
}

function resolveFlowTarget(company: CompanyFiling, rawTarget: string): FlowTarget | null {
  const [stmtId, rowKey] = rawTarget.split(".");
  if (!stmtId || !rowKey) return null;
  const table = company.statements.find((item) => item.id === stmtId);
  if (!table) return null;
  const row = table.rows.find((item) => item.key === rowKey);
  if (!row) return null;
  return {
    raw: rawTarget,
    statementId: table.id,
    statementLabel: table.label,
    rowKey: row.key,
    rowLabel: row.label,
  };
}

function latestRowEntry(
  company: CompanyFiling,
  stmtId: StatementId,
  keys: readonly string[],
): { period: string; value: number } | null {
  const table = company.statements.find((s) => s.id === stmtId);
  if (!table || table.periods.length === 0) return null;
  const row = table.rows.find((r) => keys.includes(r.key));
  if (!row || row.values.length === 0) return null;
  const idx = row.values.length - 1;
  const val = row.values[idx];
  if (val === null || val === undefined) return null;
  const period = table.periods[idx] ?? table.periods[table.periods.length - 1];
  return { period, value: val };
}

function formatCompactMoney(value: number, unitLabel: string): string {
  const lower = unitLabel.toLowerCase();
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (lower.includes("thousand")) {
    const millions = abs / 1000;
    const formatted = millions.toLocaleString("en-US", {
      maximumFractionDigits: millions < 10 ? 1 : 0,
    });
    return `${sign}$${formatted}M`;
  }
  if (lower.includes("million")) {
    const formatted = abs.toLocaleString("en-US", {
      maximumFractionDigits: Number.isInteger(abs) ? 0 : 1,
    });
    return `${sign}$${formatted}M`;
  }
  return `${sign}$${abs.toLocaleString("en-US", { maximumFractionDigits: 1 })}`;
}

function buildConsequenceNote(company: CompanyFiling): string {
  const netIncome = latestRowEntry(company, "income_statement", ["net_income"]);
  const ocf = latestRowEntry(company, "cash_flow", ["operating_cash_flow"]);
  const bookEquity = latestRowEntry(company, "balance_sheet", ["book_equity", "total_equity"]);

  if (netIncome && ocf && netIncome.value > 0 && ocf.value < 0) {
    return `Misreading danger: ${company.name} reported ${formatCompactMoney(netIncome.value, company.unit_label)} of Net Income in ${netIncome.period} while Operating Cash Flow was ${formatCompactMoney(ocf.value, company.unit_label)} because cash spending left the bank faster than accounting expenses hit the Income Statement. Reading only profit misses cash burn.`;
  }
  if (bookEquity && bookEquity.value < 0) {
    return `Misreading danger: ${company.name}'s Book Stockholders' Equity was negative (${formatCompactMoney(bookEquity.value, company.unit_label)}) as of ${bookEquity.period} after accumulated losses, yet the business can still hold positive market equity value. Confusing accounting book equity with business value misleads valuation.`;
  }
  if (netIncome && ocf) {
    return `Misreading danger: ${company.name}'s ${netIncome.period} Net Income (${formatCompactMoney(netIncome.value, company.unit_label)}) is not cash sitting in the bank — it flows into the top of the Cash Flow Statement, gets adjusted for non-cash items and working capital to reach ${formatCompactMoney(ocf.value, company.unit_label)} of Operating Cash Flow, and increases Retained Earnings on the Balance Sheet after dividends.`;
  }
  return `Misreading danger: Reading only one statement for ${company.name} hides how profit, cash movement, and financial position tie together across the three statements.`;
}

export default function StatementExplorer({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"StatementExplorer">) {
  const initialCompany =
    props.companies.find((c) => c.company_id === props.initial_company_id) ?? props.companies[0];
  const [companyId, setCompanyId] = useState<string>(initialCompany.company_id);
  const [statementId, setStatementId] = useState<StatementId>(props.initial_statement_id);
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(props.initial_row_key);
  const [selectedPeriodIdx, setSelectedPeriodIdx] = useState<number | null>(null);

  const company = useMemo(
    () => props.companies.find((c) => c.company_id === companyId) ?? props.companies[0],
    [companyId, props.companies],
  );

  const orderedStatements = useMemo(
    () =>
      STATEMENT_ORDER.map((id) => company.statements.find((s) => s.id === id)).filter(
        (s): s is FinancialStatementTable => Boolean(s),
      ),
    [company],
  );

  const activeStatement = useMemo(
    () => orderedStatements.find((s) => s.id === statementId) ?? orderedStatements[0],
    [orderedStatements, statementId],
  );

  const activePeriodIdx =
    selectedPeriodIdx !== null && selectedPeriodIdx < activeStatement.periods.length
      ? selectedPeriodIdx
      : Math.max(0, activeStatement.periods.length - 1);

  const selectedRow: StatementLineItem | null = useMemo(() => {
    if (!activeStatement) return null;
    if (selectedRowKey) {
      const match = activeStatement.rows.find((row) => row.key === selectedRowKey);
      if (match) return match;
    }
    return activeStatement.rows.find((row) => row.role !== "header") ?? activeStatement.rows[0] ?? null;
  }, [activeStatement, selectedRowKey]);

  const outgoingLinks = useMemo(() => {
    if (!selectedRow) return [];
    return selectedRow.flows_to
      .map((target) => resolveFlowTarget(company, target))
      .filter((item): item is FlowTarget => item !== null);
  }, [company, selectedRow]);

  const incomingLinks = useMemo(() => {
    if (!selectedRow || !activeStatement) return [];
    const targetRef = `${activeStatement.id}.${selectedRow.key}`;
    const sources: FlowTarget[] = [];
    for (const stmt of company.statements) {
      for (const row of stmt.rows) {
        if (row.flows_to.includes(targetRef)) {
          sources.push({
            raw: `${stmt.id}.${row.key}`,
            statementId: stmt.id,
            statementLabel: stmt.label,
            rowKey: row.key,
            rowLabel: row.label,
          });
        }
      }
    }
    return sources;
  }, [activeStatement, company, selectedRow]);

  const emitEvent = (event: StatementExplorerEvent) => {
    if (interactive && reportEvents && onWidgetEvent) {
      onWidgetEvent(event);
    }
  };

  const handleCompanyChange = (nextCompanyId: string) => {
    if (!interactive || nextCompanyId === company.company_id) return;
    const nextCompany = props.companies.find((c) => c.company_id === nextCompanyId);
    if (!nextCompany) return;
    const nextStmt =
      nextCompany.statements.find((s) => s.id === statementId) ?? nextCompany.statements[0];
    const nextRow =
      nextStmt.rows.find((r) => r.key === selectedRow?.key) ??
      nextStmt.rows.find((r) => r.role !== "header") ??
      nextStmt.rows[0] ??
      null;

    setCompanyId(nextCompany.company_id);
    setStatementId(nextStmt.id);
    setSelectedRowKey(nextRow?.key ?? null);

    emitEvent({
      control: "company_select",
      old_value: company.company_id,
      new_value: nextCompany.company_id,
      output_snapshot: {
        company_id: nextCompany.company_id,
        statement_id: nextStmt.id,
        selected_row_key: nextRow?.key ?? null,
        linked_targets: nextRow ? [...nextRow.flows_to] : [],
      },
    });
  };

  const handleStatementChange = (nextStmtId: StatementId) => {
    if (!interactive || nextStmtId === activeStatement.id) return;
    const nextStmt = company.statements.find((s) => s.id === nextStmtId);
    if (!nextStmt) return;
    const firstRow =
      nextStmt.rows.find((r) => r.flows_to.length > 0) ??
      nextStmt.rows.find((r) => r.role !== "header") ??
      nextStmt.rows[0] ??
      null;

    setStatementId(nextStmt.id);
    setSelectedRowKey(firstRow?.key ?? null);

    emitEvent({
      control: "statement_tab",
      old_value: activeStatement.id,
      new_value: nextStmt.id,
      output_snapshot: {
        company_id: company.company_id,
        statement_id: nextStmt.id,
        selected_row_key: firstRow?.key ?? null,
        linked_targets: firstRow ? [...firstRow.flows_to] : [],
      },
    });
  };

  const handleRowSelect = (row: StatementLineItem) => {
    if (!interactive || row.role === "header") return;
    const prevKey = selectedRow?.key ?? null;
    setSelectedRowKey(row.key);
    emitEvent({
      control: "row_select",
      old_value: prevKey,
      new_value: row.key,
      output_snapshot: {
        company_id: company.company_id,
        statement_id: activeStatement.id,
        selected_row_key: row.key,
        linked_targets: [...row.flows_to],
      },
    });
  };

  const handleFollowLink = (target: FlowTarget) => {
    if (!interactive) return;
    const prevRef = selectedRow ? `${activeStatement.id}.${selectedRow.key}` : null;
    const nextStmt = company.statements.find((s) => s.id === target.statementId);
    const nextRow = nextStmt?.rows.find((r) => r.key === target.rowKey);

    setStatementId(target.statementId);
    setSelectedRowKey(target.rowKey);

    emitEvent({
      control: "follow_link",
      old_value: prevRef,
      new_value: target.raw,
      output_snapshot: {
        company_id: company.company_id,
        statement_id: target.statementId,
        selected_row_key: target.rowKey,
        linked_targets: nextRow ? [...nextRow.flows_to] : [],
      },
    });
  };

  return (
    <WidgetFrame
      widgetName="StatementExplorer"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`${company.name} (${company.ticker}) · ${company.filing_label}`}
      accentColor="var(--fin-structure)"
      interactive={interactive}
    >
      {/* Company picker + Statement switcher */}
      <div className="flex flex-col gap-3 @sm:flex-row @sm:items-center @sm:justify-between">
        <div role="group" aria-label="Choose company filing" className="flex flex-wrap gap-1.5">
          {props.companies.map((item) => {
            const active = item.company_id === company.company_id;
            return (
              <button
                key={item.company_id}
                type="button"
                disabled={!interactive}
                aria-pressed={active}
                onClick={() => handleCompanyChange(item.company_id)}
                className={`rounded-full border px-3 py-1 text-[12.5px] font-medium transition ${
                  active
                    ? "border-[var(--fin-structure)] bg-[var(--fin-structure-bg)] text-[var(--fin-structure-ink)]"
                    : "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink-2)] hover:border-[var(--line-strong)]"
                }`}
              >
                {item.name} ({item.ticker})
              </button>
            );
          })}
        </div>

        <div
          role="tablist"
          aria-label="Financial statement"
          className="lg-glass-segment inline-flex rounded-[12px] p-1"
        >
          {orderedStatements.map((stmt) => {
            const active = stmt.id === activeStatement.id;
            return (
              <button
                key={stmt.id}
                type="button"
                role="tab"
                disabled={!interactive}
                aria-selected={active}
                onClick={() => handleStatementChange(stmt.id)}
                className={`rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition ${
                  active
                    ? "lg-glass-segment-active text-[var(--ink)]"
                    : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                }`}
              >
                {stmt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main statement table + plain-language meaning inspector */}
      <div className="grid gap-4 @lg:grid-cols-[1.35fr_1fr]">
        <div className="overflow-x-auto rounded-[14px] border border-[var(--rule)] bg-[var(--paper)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2">
            <span className="text-[12.5px] font-semibold text-[var(--ink)]">
              {activeStatement.label}
            </span>
            <span className="font-mono text-[11px] text-[var(--muted)]">
              Units: {renderTextWithAbbrevs(company.unit_label)}
            </span>
          </div>

          {activeStatement.periods.length > 1 ? (
            <div
              role="group"
              aria-label="Choose fiscal period"
              className="flex flex-wrap items-center gap-1.5 border-b border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2 @md:hidden"
            >
              <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                Period:
              </span>
              {activeStatement.periods.map((period, idx) => {
                const active = idx === activePeriodIdx;
                return (
                  <button
                    key={period}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedPeriodIdx(idx)}
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium transition ${
                      active
                        ? "border-[var(--fin-structure)] bg-[var(--fin-structure-bg)] text-[var(--fin-structure-ink)]"
                        : "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink-2)]"
                    }`}
                  >
                    {period}
                  </button>
                );
              })}
            </div>
          ) : null}

          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--rule)] text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                <th scope="col" className="px-3.5 py-2 font-mono font-medium">
                  Line item (click to inspect)
                </th>
                {activeStatement.periods.map((period, idx) => (
                  <th
                    key={period}
                    scope="col"
                    className={`px-3 py-2 text-right font-mono font-medium ${
                      idx === activePeriodIdx ? "" : "hidden @md:table-cell"
                    }`}
                  >
                    {period}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {activeStatement.rows.map((row) => {
                if (row.role === "header") {
                  return (
                    <tr
                      key={row.key}
                      className="border-t border-[var(--rule)] bg-[var(--wash)] text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]"
                    >
                      <td colSpan={activeStatement.periods.length + 1} className="px-3.5 py-1.5">
                        {renderTextWithAbbrevs(row.label)}
                      </td>
                    </tr>
                  );
                }

                const isSelected = selectedRow?.key === row.key;
                const isTotal = row.role === "total" || row.role === "subtotal";
                const hasLinks = row.flows_to.length > 0;

                return (
                  <tr
                    key={row.key}
                    onClick={() => handleRowSelect(row)}
                    className={`border-t border-[var(--rule)] transition ${
                      interactive ? "cursor-pointer" : ""
                    } ${
                      isSelected
                        ? "bg-[var(--fin-structure-bg)]"
                        : "hover:bg-[var(--pane)]"
                    }`}
                  >
                    <td
                      className={`px-3.5 py-1 ${isTotal ? "font-semibold text-[var(--ink)]" : "text-[var(--ink-2)]"}`}
                      style={{ paddingLeft: `${14 + row.indent * 14}px` }}
                    >
                      <button
                        type="button"
                        disabled={!interactive}
                        aria-pressed={isSelected}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleRowSelect(row);
                        }}
                        className="inline-flex min-h-[28px] w-full items-center justify-between gap-2 py-1 text-left"
                      >
                        <span>{renderTextWithAbbrevs(row.label)}</span>
                        {hasLinks ? (
                          <span className="shrink-0 rounded-full border border-[var(--fin-structure-border)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[10px] text-[var(--fin-structure-ink)]">
                            flows → {row.flows_to.length}
                          </span>
                        ) : null}
                      </button>
                    </td>
                    {row.values.map((val, idx) => (
                      <td
                        key={`${row.key}-${idx}`}
                        className={`px-3 py-2 text-right font-mono tabular-nums ${
                          idx === activePeriodIdx ? "" : "hidden @md:table-cell"
                        } ${
                          val !== null && val < 0
                            ? "text-[var(--fin-risk-ink)]"
                            : isTotal
                              ? "font-semibold text-[var(--ink)]"
                              : "text-[var(--ink-2)]"
                        }`}
                      >
                        {formatStatementValue(val)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Selected line inspector + cross-statement link jump buttons */}
        <aside
          aria-label="Selected line item explanation"
          className="flex flex-col justify-between gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4"
        >
          {selectedRow ? (
            <div className="space-y-3">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Plain-English Meaning
                </p>
                <h4 className="mt-1 font-display text-[16px] font-semibold text-[var(--ink)]">
                  {renderTextWithAbbrevs(selectedRow.label)}
                </h4>
                <p className="mt-1 font-mono text-[12px] text-[var(--fin-structure-ink)]">
                  Latest ({activeStatement.periods[activeStatement.periods.length - 1]}):{" "}
                  {formatStatementValue(selectedRow.values[selectedRow.values.length - 1] ?? null)}{" "}
                  <span className="text-[var(--muted)]">
                    ({renderTextWithAbbrevs(company.unit_label)})
                  </span>
                </p>
              </div>

              <p className="text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
                {renderTextWithAbbrevs(selectedRow.plain_meaning)}
              </p>

              {outgoingLinks.length > 0 ? (
                <div className="space-y-1.5 border-t border-[var(--rule)] pt-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--fin-structure-ink)]">
                    Where this line flows next
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {outgoingLinks.map((target) => (
                      <button
                        key={target.raw}
                        type="button"
                        disabled={!interactive}
                        onClick={() => handleFollowLink(target)}
                        className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--fin-structure-border)] bg-[var(--paper)] px-3 py-2 text-left text-[12.5px] text-[var(--ink)] transition hover:bg-[var(--fin-structure-bg)]"
                      >
                        <span>
                          <span className="font-semibold">{target.statementLabel}:</span>{" "}
                          {target.rowLabel}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--fin-structure-ink)]">
                          Jump →
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="border-t border-[var(--rule)] pt-3 text-[12px] text-[var(--muted)]">
                  Click any row marked <span className="font-mono">flows →</span> to trace how
                  profit, cash, and assets tie together across statements.
                </p>
              )}

              {incomingLinks.length > 0 ? (
                <div className="space-y-1.5 border-t border-[var(--rule)] pt-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                    Fed from other statements
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {incomingLinks.map((source) => (
                      <button
                        key={source.raw}
                        type="button"
                        disabled={!interactive}
                        onClick={() => handleFollowLink(source)}
                        className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 text-[11.5px] text-[var(--ink-2)] hover:border-[var(--fin-structure)] hover:text-[var(--ink)]"
                      >
                        ← {source.statementLabel}: {source.rowLabel}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-[12px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] p-3 text-[12.5px] leading-[1.5] text-[var(--ink)]">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-debt-ink)]">
              Consequence of reading one statement alone
            </p>
            <p className="mt-1">{renderTextWithAbbrevs(buildConsequenceNote(company))}</p>
          </div>
        </aside>
      </div>
    </WidgetFrame>
  );
}
