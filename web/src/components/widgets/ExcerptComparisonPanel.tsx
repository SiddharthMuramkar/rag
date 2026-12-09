import type { ExcerptComparisonPanelProps } from "@/lib/a2ui/schemas";
import { SafeLink, SourceKindBadge, WidgetCard, type WidgetActionHandler, cn } from "./shared";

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
  return (
    <WidgetCard name="ExcerptComparisonPanel" className="flex flex-col gap-3">
      <h3 className="font-serif text-lg leading-snug text-foreground">{title || "Excerpts"}</h3>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No excerpts to compare.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((item, index) => (
            <li
              key={`${item.chunkId}-${index}`}
              className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-background p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <SourceKindBadge kind={item.sourceKind} />
                <span className="min-w-0 break-words text-sm font-medium text-foreground">{item.label}</span>
              </div>
              {item.metaSummary ? (
                <p className="text-xs text-muted-foreground">{item.metaSummary}</p>
              ) : null}
              <p className={cn("break-words whitespace-pre-line text-sm leading-relaxed text-foreground")}>
                {splitHighlight(item.excerpt, highlightTerms).map((part, partIndex) =>
                  part.highlighted ? (
                    <mark
                      key={partIndex}
                      className="rounded-sm bg-highlight px-0.5 text-foreground"
                    >
                      {part.text}
                    </mark>
                  ) : (
                    <span key={partIndex}>{part.text}</span>
                  ),
                )}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                {item.sourceUrl ? <SafeLink href={item.sourceUrl}>Open source</SafeLink> : <span />}
                <span className="font-mono text-muted-foreground" title="Chunk id">
                  {item.chunkId}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </WidgetCard>
  );
}
