"use client";

import { useState, type FormEvent } from "react";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import { RagSurface } from "@/lib/a2ui/catalog";
import { WIDGETS_SURFACE_ID } from "@/lib/a2ui/schemas";
import { useRagChat } from "@/lib/a2ui/useRagChat";
import { guideNumber } from "@/lib/finance/guidedValuation";

export type ValuationTutorHelpProps = {
  snapshots: Record<string, string>;
  currentWacc?: number | null;
  currency?: string;
  onClose?: () => void;
};

const COMPARE_YEARS = [1, 3, 5] as const;

function presentValueOf100(ratePct: number, year: number): number {
  return 100 / Math.pow(1 + ratePct / 100, year);
}

export function ValuationTutorHelp({
  snapshots,
  currentWacc = 9,
  currency = "USD",
  onClose,
}: ValuationTutorHelpProps) {
  const chat = useRagChat({ initialModule: "valuation" });
  const [question, setQuestion] = useState("Why does a higher discount rate change the value?");
  const [selected, setSelected] = useState<string[]>([]);
  const latest = chat.turns.at(-1);
  const hasVisual = Boolean(latest?.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const baseRate = currentWacc !== null && Number.isFinite(currentWacc) && currentWacc > 0 ? currentWacc : 9;
  const higherRate = baseRate + 2;
  const unitLabel = currency === "USD" ? "$" : `${currency} `;

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || chat.busy) return;
    const sharedValues = selected.map((label) => snapshots[label]).join("\n");
    chat.reset();
    chat.send(sharedValues ? `${question.trim()}\n\nFigures I chose to share:\n${sharedValues}` : question.trim());
  }

  return (
    <div className="space-y-4 border-t border-[var(--line)] pt-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-[var(--ink)]">Valuation tutor help</p>
        {onClose && (
          <button
            type="button"
            className="lg-btn-glass px-3 py-1.5 text-xs"
            onClick={onClose}
          >
            Return to clinic valuation
          </button>
        )}
      </div>

      <div
        data-testid="valuation-two-rate-comparison"
        className="rounded-xl border border-[var(--line)] bg-[var(--fill-soft)]/50 p-3"
      >
        <p className="text-xs font-medium text-[var(--ink)]">
          Quick two-rate comparison: today&apos;s value of {unitLabel}100 arriving later
        </p>
        <table className="mt-2 w-full table-fixed border-collapse text-left text-xs">
          <thead className="border-b border-[var(--line)] text-[var(--ink-3)]">
            <tr>
              <th scope="col" className="py-1 pr-1 font-medium">When cash arrives</th>
              <th scope="col" className="px-1 py-1 text-right font-medium">At {guideNumber(baseRate)}%</th>
              <th scope="col" className="px-1 py-1 text-right font-medium">At {guideNumber(higherRate)}%</th>
              <th scope="col" className="py-1 pl-1 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE_YEARS.map((year) => {
              const basePv = presentValueOf100(baseRate, year);
              const higherPv = presentValueOf100(higherRate, year);
              const diff = higherPv - basePv;
              return (
                <tr key={year} className="border-b border-[var(--line)] last:border-b-0">
                  <th scope="row" className="py-1 pr-1 font-normal">Year {year}</th>
                  <td className="px-1 py-1 text-right tabular-nums">{unitLabel}{guideNumber(basePv)}</td>
                  <td className="px-1 py-1 text-right tabular-nums">{unitLabel}{guideNumber(higherPv)}</td>
                  <td className="py-1 pl-1 text-right tabular-nums font-medium">{guideNumber(diff)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <form className="space-y-3" onSubmit={ask}>
        <label className="block font-medium" htmlFor="valuation-tutor-question">Your question</label>
        <textarea
          id="valuation-tutor-question"
          rows={2}
          maxLength={500}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          className="lg-glass-input block w-full rounded-lg p-2"
        />
        <fieldset className="space-y-2">
          <legend className="font-medium">Figures to share with the tutor</legend>
          <p className="text-[var(--ink-3)]">Your question goes with only the figures you select here.</p>
          {Object.keys(snapshots).map((label) => (
            <label key={label} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={selected.includes(label)}
                onChange={(event) => setSelected((previous) => event.target.checked
                  ? [...previous, label]
                  : previous.filter((item) => item !== label)
                )}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <button type="submit" className="lg-btn-primary px-4 py-2" disabled={chat.busy || !question.trim()}>
          {chat.busy ? "Asking…" : "Send to tutor"}
        </button>
      </form>
      {latest?.status === "error" && (
        <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--fill-soft)] p-3">
          <p role="alert" className="font-medium">
            The tutor could not answer. Your calculation is still available.
          </p>
          <p data-testid="valuation-tutor-fallback" className="text-xs leading-relaxed text-[var(--ink-2)]">
            Reviewed guide: raising the discount rate (WACC) from {guideNumber(baseRate)}% to {guideNumber(higherRate)}%
            increases the denominator (1 + WACC)^t for every future year. Later cash flows shrink the most, so total
            operating value drops even when your cash forecast stays fixed.
          </p>
        </div>
      )}
      {latest?.answer && <MarkdownAnswer text={latest.answer.text} size="sm" />}
      {hasVisual && latest && (
        <section aria-label="Tutor visual" className="min-w-0">
          <RagSurface processor={latest.processor} surfaceId={WIDGETS_SURFACE_ID} />
        </section>
      )}
    </div>
  );
}
