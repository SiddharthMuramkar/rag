import type { ExcerptComparisonPanelProps } from "@/lib/a2ui/schemas";
import { WIDGET_GUIDES } from "./guides";
import {
  Chip,
  cn,
  finColor,
  safeHref,
  SafeLink,
  SOURCE_KIND_ACCENT,
  SourceKindBadge,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";

const GUIDE = WIDGET_GUIDES.ExcerptComparisonPanel;

type Props = ExcerptComparisonPanelProps & { onAction?: WidgetActionHandler };

export type HighlightPart = { text: string; highlighted: boolean };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Splits text into plain and highlighted parts for the given terms (case-insensitive).
 * Longer terms win where they overlap. Output is plain data, so React renders it as text.
 */
export function splitHighlight(text: string, terms: readonly string[]): HighlightPart[] {
  const cleaned = [...new Set(terms.map((term) => term.trim()).filter((term) => term !== ""))].sort(
    (a, b) => b.length - a.length,
  );
  if (cleaned.length === 0 || text === "") return [{ text, highlighted: false }];

  const pattern = new RegExp(`(${cleaned.map(escapeRegExp).join("|")})`, "gi");
  const parts: HighlightPart[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) parts.push({ text: text.slice(last, start), highlighted: false });
    parts.push({ text: match[0], highlighted: true });
    last = start + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), highlighted: false });
  return parts;
}

export function ExcerptComparisonPanel({ title, items, highlightTerms }: Props) {
  const cleanedTerms = [...new Set(highlightTerms.map((term) => term.trim()).filter(Boolean))];
  return (
    <WidgetCard
      name="ExcerptComparisonPanel"
      accent={GUIDE.accent}
      howToRead={items.length > 1 && cleanedTerms.length > 0 ? GUIDE.howToRead : undefined}
      heading={
        <WidgetHeading
          title={title || "Excerpts"}
          accent={GUIDE.accent}
          compact
        />
      }
      className="gap-3.5"
    >
      {cleanedTerms.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
            Shared terms
          </span>
          {cleanedTerms.map((term) => (
            <Chip key={term} tone="neutral">
              {term}
            </Chip>
          ))}
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">No excerpts to compare.</p>
      ) : (
        <ol className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
          {items.map((item, index) => {
            const hasLink = safeHref(item.sourceUrl) !== undefined;
            return (
              <li
                key={`${item.chunkId}-${index}`}
                data-chunk-id={item.chunkId}
                data-excerpt-kind={item.sourceKind}
                className="fin-metric-tile flex min-w-0 flex-col gap-2.5 border-l-2 p-3.5"
                style={{ borderLeftColor: finColor(SOURCE_KIND_ACCENT[item.sourceKind]) }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <SourceKindBadge kind={item.sourceKind} />
                  <span className="min-w-0 break-words text-[13.5px] font-semibold text-[var(--ink)]">
                    {item.label}
                  </span>
                </div>
                {item.metaSummary ? (
                  <p className="break-words text-[12px] text-[var(--muted)]">{item.metaSummary}</p>
                ) : null}
                <p
                  className={cn(
                    "break-words whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--ink-2)]",
                  )}
                >
                  {splitHighlight(item.excerpt, highlightTerms).map((part, partIndex) =>
                    part.highlighted ? (
                      <mark
                        key={partIndex}
                        className="rounded-[4px] bg-fin-debt-bg px-1 font-medium text-[var(--ink)] dark:text-fin-debt-ink dark:ring-1 dark:ring-inset dark:ring-fin-debt-border"
                      >
                        {part.text}
                      </mark>
                    ) : (
                      <span key={partIndex}>{part.text}</span>
                    ),
                  )}
                </p>
                {hasLink ? (
                  <div className="mt-auto border-t border-[var(--rule)] pt-2 text-[12px]">
                    <SafeLink href={item.sourceUrl}>Open source</SafeLink>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </WidgetCard>
  );
}
