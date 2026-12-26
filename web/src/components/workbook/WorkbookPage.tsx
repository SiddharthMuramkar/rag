"use client";

// The full version of "Value a business yourself": ten years, real companies to compare with, and every setting.

import "@/components/look/look.css";
import "@/components/value/value.css";
import "./workbook.css";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  ChevronDown,
  Download,
  Minus,
  Percent,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { SceneView } from "@/components/scene/SceneView";
import { Lines } from "@/components/value/Lines";
import { saveText } from "@/components/value/sums";
import { useOwner } from "@/components/value/useOwner";
import { VALUE } from "@/copy/value";
import { COMPANY_QUESTIONS, SAVED, WORKBOOK as W, type CompanyQuestionId, type GroupId } from "@/copy/workbook";
import { cn } from "@/lib/cn";
import { evaluateFcffModel } from "@/lib/finance/fcffValuator";
import { STARTING_COMPANIES } from "@/lib/finance/startingCompanies";
import { VALUE_HREF, WORKBOOK_HREF } from "@/lib/links";
import { Compared } from "./Compared";
import { InSpreadsheet, TenYears } from "./Folded";
import { rangeOf, rangePicture, splitPicture, tenYearsPicture, type Range, type Worked } from "./pictures";
import { asSpreadsheet, fileNameFor } from "./saved";
import { atAverage, GROUPS, workedOut } from "./settings";
import { TwoAtOnce } from "./TwoAtOnce";
import { useCompany } from "./useCompany";
import { share, writingFor } from "./writing";

type Own = NonNullable<ReturnType<typeof useCompany>>;

const GROUP_ICONS: Readonly<Record<GroupId, typeof Building2>> = {
  today: Building2,
  future: TrendingUp,
  returns: Percent,
  rare: SlidersHorizontal,
};

function groupPreview(id: GroupId, { company, output, writing }: Worked): string {
  switch (id) {
    case "today":
      return `${company.companyName.trim() || W.starts.custom} · ${writing.about(company.revenues)}`;
    case "future":
      return `${share(company.cagr2To5)} · ${share(company.targetMargin)}`;
    case "returns":
      return share(output.initialWacc);
    case "rare":
      return `${share(output.terminalGrowth)} · ${share(output.terminalWacc)}`;
  }
}

function Top({ own }: { own: Own | null }) {
  const id = useId();
  return (
    <div className="workbook-top mb-3 sm:mb-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 max-w-[720px]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]">
            {W.level}
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink)] sm:text-[26px]">
            {W.title}
          </h1>
          <p className="mt-1 text-[13.5px] leading-snug text-[var(--ink-2)]">
            {W.intro}
          </p>
        </div>

        <Link
          href={VALUE_HREF}
          className="lg-btn-glass inline-flex min-h-[44px] max-w-full items-center gap-2 px-4 py-2 text-[13.5px] font-medium text-[var(--ink)] no-underline"
        >
          <span>{W.short}</span>
          <ArrowUpRight className="size-4 shrink-0 text-[var(--ink-3)]" aria-hidden="true" />
        </Link>
      </div>

      {own ? (
        <div className="lg-glass-card mt-3 flex flex-wrap items-center gap-3 rounded-[18px] px-3 py-2 sm:mt-2 sm:px-4 sm:py-1.5">
          <label htmlFor={id} className="shrink-0 text-sm font-semibold text-[var(--ink)]">
            {W.start}
          </label>
          <span className="lg-glass-input relative flex h-11 min-h-[44px] min-w-0 flex-1 basis-[210px] items-center rounded-xl sm:max-w-[380px]">
            <select
              id={id}
              value={own.start}
              onChange={(e) => own.startFrom(e.currentTarget.value)}
              className="workbook-start-select h-full min-h-[44px] w-full cursor-pointer appearance-none rounded-xl border-0 bg-transparent pl-3.5 pr-10 text-[14px] font-medium text-ellipsis text-[var(--ink)] outline-none"
            >
              {STARTING_COMPANIES.map((c) => (
                <option key={c.id} value={c.id} className="bg-[var(--paper)] text-[var(--ink)]">
                  {W.starts[c.id]}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3.5 size-4 shrink-0 text-[var(--ink-3)]"
              aria-hidden="true"
            />
          </span>
          {own.putBack ? (
            <button
              type="button"
              onClick={own.putBack}
              className="lg-btn-glass inline-flex min-h-[44px] max-w-full items-center justify-center gap-2 px-4 py-2 text-[13.5px] font-medium text-[var(--ink)]"
            >
              <RotateCcw className="size-4 shrink-0 text-[var(--ink-3)]" aria-hidden="true" />
              <span>{W.putBack}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ValuationHero({ worked, range }: { worked: Worked; range: Range | null }) {
  const heroId = useId();
  const { company, output, writing } = worked;
  const isValid = output.hasAnswer && range !== null;
  const companyTitle = company.companyName.trim() || W.starts.custom;

  const hasPositiveSum = isValid && output.sumOfPv > 0;
  const pv10Share = hasPositiveSum ? output.pvTenYearFcff / output.sumOfPv : null;
  const pvTermShare = hasPositiveSum ? output.pvTerminalValue / output.sumOfPv : null;
  const pv10BarShare = pv10Share !== null ? Math.max(0, Math.min(1, pv10Share)) : 0;
  const pvTermBarShare =
    pvTermShare !== null ? Math.max(0, Math.min(1 - pv10BarShare, pvTermShare)) : 0;

  const gapPct =
    isValid && company.currentStockPrice > 0
      ? (output.estimatedValuePerShare - company.currentStockPrice) / company.currentStockPrice
      : null;
  const gapSigned = gapPct !== null ? `${gapPct >= 0 ? "+" : "−"}${share(Math.abs(gapPct))}` : null;
  const gapTone = !isValid
    ? "risk"
    : gapPct === null
      ? "equity"
      : gapPct >= 0.05
        ? "cash"
        : gapPct <= -0.05
          ? "risk"
          : "equity";

  const glowColor =
    gapTone === "cash"
      ? "var(--fin-cash)"
      : gapTone === "risk"
        ? "var(--fin-risk)"
        : "var(--fin-equity)";

  const GapIcon =
    gapTone === "cash" ? ArrowUpRight : gapTone === "risk" ? ArrowDownRight : Minus;

  const rangeLabel =
    isValid && range
      ? writing.aboutShare(range.low) === writing.aboutShare(range.high)
        ? writing.aboutShare(range.high)
        : `${writing.aboutShare(range.low)} – ${writing.aboutShare(range.high)}`
      : null;

  return (
    <section
      aria-labelledby={heroId}
      data-testid="workbook-hero"
      className="lg-glass-card relative overflow-hidden p-3.5 sm:px-5 sm:py-3"
    >
      {/* Subtle optical ambient wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-14 -top-14 h-28 w-28 rounded-full opacity-[0.1] blur-3xl dark:opacity-[0.16]"
        style={{ background: glowColor }}
      />

      <div className="relative flex flex-col gap-3 sm:gap-2.5">
        {/* Top Row: Company identity, tabular estimated value, range & price gap */}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
          <div className="min-w-0 sm:min-w-[260px] sm:flex-1">
            <p className="text-[11.5px] font-medium uppercase tracking-[0.07em] text-[var(--ink-3)]">
              {output.industry.name} · {output.country.name}
            </p>
            <h2
              id={heroId}
              className="font-display mt-0.5 text-lg font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)] sm:text-[19px]"
            >
              {companyTitle}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span
                data-testid="workbook-hero-value"
                className={cn(
                  "font-mono text-2xl font-semibold tracking-tight tabular-nums sm:text-[30px] sm:leading-none",
                  isValid ? "whitespace-nowrap text-[var(--ink)]" : "text-[var(--fin-risk-ink)]",
                )}
              >
                {isValid ? writing.price.said(output.estimatedValuePerShare) : SAVED.none}
              </span>
              <span className="text-sm text-[var(--ink-3)]">{SAVED.middle}</span>
            </div>
          </div>

          <div className="flex max-w-full flex-col items-start gap-2 sm:shrink-0 sm:items-end">
            {rangeLabel ? (
              <div
                data-testid="workbook-hero-range"
                className="lg-glass-pill inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3.5 py-1.5 text-xs"
              >
                <span className="font-medium text-[var(--ink-3)]">{W.range}</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                  {rangeLabel}
                </span>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3 py-1 text-xs font-semibold text-[var(--fin-risk-ink)]">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{SAVED.none}</span>
              </span>
            )}

            {company.currentStockPrice > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-2)] sm:text-sm">
                <span className="text-[var(--ink-3)]">{SAVED.price}</span>
                <span
                  data-testid="workbook-hero-price"
                  className="font-mono font-semibold tabular-nums text-[var(--ink)]"
                >
                  {writing.price.said(company.currentStockPrice)}
                </span>
                {gapSigned !== null ? (
                  <span
                    data-testid="workbook-hero-gap"
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums",
                      gapTone === "cash" &&
                        "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
                      gapTone === "risk" &&
                        "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]",
                      gapTone === "equity" &&
                        "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]",
                    )}
                  >
                    <GapIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{gapSigned}</span>
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* 4 Key Valuation Summary Tiles */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="lg-glass-tile min-w-0 rounded-xl px-3 py-2 sm:py-1.5">
            <p className="text-[11px] font-medium leading-snug text-[var(--ink-3)]">{SAVED.whole}</p>
            <p className="mt-0.5 break-words font-mono text-[14.5px] font-semibold tabular-nums text-[var(--ink)] sm:text-[15.5px]">
              {isValid ? writing.about(output.valueOfOperatingAssets) : "—"}
            </p>
            <p className="mt-0.5 break-words font-mono text-[11px] tabular-nums text-[var(--ink-3)]">
              {isValid ? writing.millions.said(output.valueOfOperatingAssets) : "—"}
            </p>
          </div>

          <div className="lg-glass-tile min-w-0 rounded-xl px-3 py-2 sm:py-1.5">
            <p className="text-[11px] font-medium leading-snug text-[var(--ink-3)]">
              {SAVED.shareholders}
            </p>
            <p className="mt-0.5 break-words font-mono text-[14.5px] font-semibold tabular-nums text-[var(--ink)] sm:text-[15.5px]">
              {isValid ? writing.about(output.valueOfCommonEquity) : "—"}
            </p>
            <p className="mt-0.5 break-words text-[11px] text-[var(--ink-3)]">
              {COMPANY_QUESTIONS.shares.short}:{" "}
              <span className="font-mono tabular-nums">
                {writing.count.said(company.sharesOutstanding)}
              </span>
            </p>
          </div>

          <div className="lg-glass-tile min-w-0 rounded-xl px-3 py-2 sm:py-1.5">
            <p className="text-[11px] font-medium leading-snug text-[var(--ink-3)]">
              {SAVED.tenYears}
            </p>
            <p className="mt-0.5 break-words font-mono text-[14.5px] font-semibold tabular-nums text-[var(--fin-cash-ink)] sm:text-[15.5px]">
              {isValid ? writing.about(output.pvTenYearFcff) : "—"}
            </p>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-3)]">
              {pv10Share !== null ? share(pv10Share) : "—"}
            </p>
          </div>

          <div className="lg-glass-tile min-w-0 rounded-xl px-3 py-2 sm:py-1.5">
            <p className="text-[11px] font-medium leading-snug text-[var(--ink-3)]">{SAVED.later}</p>
            <p className="mt-0.5 break-words font-mono text-[14.5px] font-semibold tabular-nums text-[var(--fin-equity-ink)] sm:text-[15.5px]">
              {isValid ? writing.about(output.pvTerminalValue) : "—"}
            </p>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-3)]">
              {pvTermShare !== null ? share(pvTermShare) : "—"}
            </p>
          </div>
        </div>

        {/* Value Split Bar: 10-Year Cash vs. Years After That */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--ink-3)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block size-2 shrink-0 rounded-full bg-[var(--fin-cash)]"
              />
              <span>
                {SAVED.tenYears} (
                <span className="font-mono tabular-nums text-[var(--ink-2)]">
                  {pv10Share !== null ? share(pv10Share) : "—"}
                </span>
                )
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span>
                {SAVED.later} (
                <span className="font-mono tabular-nums text-[var(--ink-2)]">
                  {pvTermShare !== null ? share(pvTermShare) : "—"}
                </span>
                )
              </span>
              <span
                aria-hidden="true"
                className="inline-block size-2 shrink-0 rounded-full bg-[var(--fin-equity)]"
              />
            </span>
          </div>
          <div className="lg-glass-progress-track flex h-2 w-full overflow-hidden rounded-full">
            <div
              className="workbook-split-fill h-full"
              style={{
                width: `${(pv10BarShare * 100).toFixed(1)}%`,
                background: "var(--fin-cash)",
              }}
            />
            <div
              className="workbook-split-fill h-full"
              style={{
                width: `${(pvTermBarShare * 100).toFixed(1)}%`,
                background: "var(--fin-equity)",
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function Settings({ own, said, worked }: { own: Own; said: string | null; worked: Worked }) {
  const [open, setOpen] = useState<CompanyQuestionId | null>(null);
  const { company, change } = own;
  const parts = workedOut(company);

  return (
    <div className="flex flex-col gap-2.5">
      {GROUPS.map(({ id, settings }) => {
        const GroupIcon = GROUP_ICONS[id];
        return (
          <details key={id} open={id === "future"} className="group lg-glass-card overflow-hidden">
            <summary className="workbook-group-summary flex min-h-[48px] w-full cursor-pointer list-none items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--fill-soft)] [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <span className="lg-glass-tile flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-2)]">
                  <GroupIcon className="workbook-group-icon size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <h3 className="font-display text-[15.5px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
                    {W.groups[id].title}
                  </h3>
                  <span className="mt-0.5 block truncate font-mono text-xs font-normal tabular-nums text-[var(--ink-3)]">
                    {groupPreview(id, worked)}
                  </span>
                </span>
              </span>
              <span className="lg-btn-icon pointer-events-none flex size-8 shrink-0 items-center justify-center text-[var(--ink-2)]">
                <ChevronDown className="workbook-group-chevron size-4" aria-hidden="true" />
              </span>
            </summary>

            <div className="border-t border-[var(--glass-divider-color)] px-4 pt-3.5 pb-4 sm:px-5 sm:pb-5">
              <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{W.groups[id].text}</p>
              {id === "returns" && company.waccMode === "guided" ? (
                <p className="lg-glass-tile mt-2.5 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink-2)]">
                  {W.builtFrom(
                    share(parts.costOfEquity),
                    share(parts.afterTaxCostOfDebt),
                    share(parts.debtWeight),
                  )}
                </p>
              ) : null}

              <Lines
                questions={settings}
                words={COMPANY_QUESTIONS}
                b={company}
                change={change}
                writing={worked.writing}
                said={said}
                open={open}
                onOpen={setOpen}
              />

              {id === "future" ? (
                <div className="mt-2 pt-1">
                  <button
                    type="button"
                    className="lg-btn-glass inline-flex min-h-[44px] max-w-full items-center gap-2 px-4 py-2 text-xs font-medium text-[var(--ink)] sm:text-sm"
                    onClick={() => change(atAverage)}
                  >
                    <Sparkles
                      className="size-3.5 shrink-0 text-[var(--fin-equity-ink)]"
                      aria-hidden="true"
                    />
                    <span>{W.average}</span>
                  </button>
                </div>
              ) : null}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function Everything({ own }: { own: Own }) {
  const behindId = useId();
  const { company } = own;
  const worked = useMemo<Worked>(
    () => ({
      company,
      output: evaluateFcffModel(company),
      writing: writingFor(company.currencySymbol),
    }),
    [company],
  );
  const range = useMemo(() => rangeOf(worked), [worked]);
  const main = useMemo(() => range && rangePicture(worked, range), [worked, range]);
  const [split, ten] = useMemo(() => [splitPicture(worked), tenYearsPicture(worked)], [worked]);

  return (
    <>
      <ValuationHero worked={worked} range={range} />

      <div className="workbook-now mt-4 sm:mt-3">
        <div className="value-picture">
          <h2 className="sr-only">{W.range}</h2>
          {main ? (
            <SceneView scene={main} />
          ) : (
            <p className="value-empty" role="alert">
              {W.noAnswer}
            </p>
          )}
        </div>

        <div className="value-words">
          {range ? (
            <p className="lg-glass-tile rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-snug text-[var(--ink-2)]">
              {W.why}
              {company.currentStockPrice > 0 ? ` ${W.priceApart}` : null}
            </p>
          ) : null}
          <div className="numbers">
            <h2 className="font-display mb-2.5 text-lg font-semibold tracking-[-0.02em] text-[var(--ink)]">
              {W.numbers}
            </h2>
            <Settings own={own} said={main?.say[0].text ?? null} worked={worked} />
          </div>
        </div>
      </div>

      <div className="workbook-more">
        {range ? (
          <section aria-labelledby={behindId} className="workbook-behind">
            <h2
              id={behindId}
              className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-xl"
            >
              {W.behind}
            </h2>
            <div className="workbook-behind-grid">
              <SceneView scene={split} />
              <SceneView scene={ten} />
            </div>
          </section>
        ) : null}

        <Compared {...worked} />
        {range ? <TwoAtOnce {...worked} /> : null}
        <div className="workbook-folds">
          <TenYears output={worked.output} />
          <InSpreadsheet />
        </div>

        <section className="workbook-end lg-glass-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <button
              type="button"
              className="lg-btn-primary inline-flex min-h-[46px] max-w-full items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium"
              onClick={() => saveText(asSpreadsheet(worked), fileNameFor(company.companyName))}
            >
              <Download className="size-4 shrink-0" aria-hidden="true" />
              <span>{W.save}</span>
            </button>
            <span className="text-sm text-[var(--ink-2)]">{W.saveText}</span>
          </div>
          <p className="mt-4 border-t border-[var(--glass-divider-color)] pt-4 text-xs leading-relaxed text-[var(--ink-3)] sm:text-[13.5px]">
            {VALUE.practice} {VALUE.keptHere}
          </p>
        </section>
      </div>
    </>
  );
}

export function WorkbookPage() {
  const own = useCompany(useOwner());
  return (
    <div className="pl value workbook">
      <LearnerHeader current="value" returnTo={WORKBOOK_HREF} />
      <main id="main-content" tabIndex={-1} className="value-main">
        <Top own={own} />
        {own ? (
          <Everything own={own} />
        ) : (
          <div className="space-y-6" aria-busy="true">
            <div className="lg-glass-card h-52 animate-pulse rounded-3xl" />
            <div className="workbook-now">
              <div className="value-picture">
                <div className="value-empty" />
              </div>
              <div className="space-y-3.5">
                <div className="lg-glass-card h-24 animate-pulse rounded-2xl" />
                <div className="lg-glass-card h-44 animate-pulse rounded-2xl" />
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
