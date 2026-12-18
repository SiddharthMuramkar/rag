import { Check, Minus, X } from "lucide-react";
import { COMPARISON, type ComparisonMark } from "@/copy/landing";
import { cn } from "@/lib/cn";
import { CARD_CLASS, LandingSection } from "./Section";

function Mark({ mark }: { mark: ComparisonMark }) {
  const Icon = mark === "yes" ? Check : mark === "no" ? X : Minus;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon
        aria-hidden="true"
        strokeWidth={2.2}
        className={cn(
          "h-4 w-4 shrink-0",
          mark === "yes" ? "text-[var(--positive)]" : "text-[var(--muted)]",
        )}
      />
      <span>{COMPARISON.marks[mark]}</span>
    </span>
  );
}

export function Comparison() {
  const ours = COMPARISON.columns.length - 1;
  return (
    <LandingSection id="comparison" heading={COMPARISON.heading} intro={COMPARISON.intro}>
      <div
        tabIndex={0}
        role="region"
        aria-label={COMPARISON.heading}
        className="overflow-x-auto rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
      >
        <table className="w-full min-w-[640px] border-collapse text-left text-[15px]">
          <thead>
            <tr className="border-b border-[var(--rule)]">
              <th scope="col" className="p-4 font-semibold text-[var(--muted)]">
                {COMPARISON.featureHeader}
              </th>
              {COMPARISON.columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  className={cn(
                    "p-4 font-semibold text-[var(--ink)]",
                    index === ours && "bg-[var(--fill-soft)]",
                  )}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARISON.rows.map((row) => (
              <tr key={row.feature} className="border-b border-[var(--rule)] last:border-b-0">
                <th scope="row" className="p-4 font-medium text-[var(--ink)]">
                  {row.feature}
                </th>
                {row.marks.map((mark, index) => (
                  <td
                    key={COMPARISON.columns[index]}
                    className={cn(
                      "p-4 text-[var(--ink-2)]",
                      index === ours && "bg-[var(--fill-soft)] font-medium text-[var(--ink)]",
                    )}
                  >
                    <Mark mark={mark} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={cn(CARD_CLASS, "mt-6")}>
        <h3 className="font-display text-[18px] font-semibold text-[var(--ink)]">
          {COMPARISON.trustHeading}
        </h3>
        <ul className="mt-3 space-y-2">
          {COMPARISON.trust.map((line) => (
            <li key={line} className="flex gap-2.5 text-[15.5px] leading-[1.6] text-[var(--ink-2)]">
              <Check aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-[var(--positive)]" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </LandingSection>
  );
}
