// Shared primitives for the widget catalog: class helpers, chips, safe links, formula rendering.
import katex from "katex";
import { clsx, type ClassValue } from "clsx";
import { ExternalLink } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import type { ActionName, SourceKind } from "@/lib/a2ui/schemas";

export type WidgetActionHandler = (
  name: ActionName,
  context: Record<string, unknown>,
) => void;

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** True for C0 controls and DEL. Browsers strip tab, CR and LF out of URLs, so they can change where a link goes. */
function hasControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function isAbsoluteHttpUrl(value: string): boolean {
  if (hasControlChar(value)) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** A single leading slash, then not another slash or a backslash (browsers read both as a host). */
function isSameOriginPath(value: string): boolean {
  if (!value.startsWith("/")) return false;
  const second = value.charAt(1);
  if (second === "/" || second === "\\") return false;
  return !hasControlChar(value);
}

/**
 * Allows only absolute http(s) URLs and same-origin paths. Anything else (javascript:, data:,
 * protocol-relative or backslash paths, control characters, empty) returns undefined, so the
 * widget renders plain text instead of a link.
 */
export function safeHref(url: string): string | undefined {
  const trimmed = url.trim();
  if (trimmed === "") return undefined;
  if (isAbsoluteHttpUrl(trimmed) || isSameOriginPath(trimmed)) return trimmed;
  return undefined;
}

export function WidgetCard({
  name,
  children,
  className,
}: {
  name: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-widget={name}
      className={cn(
        "min-w-0 rounded-lg border border-border bg-surface p-4 text-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Chip({
  children,
  tone = "neutral",
  className,
  title,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "highlight" | "positive" | "negative";
  className?: string;
  title?: string;
}) {
  const toneClass = {
    neutral: "border-border text-muted-foreground",
    accent: "border-accent text-accent",
    highlight: "border-brass bg-highlight text-foreground",
    positive: "border-positive text-positive",
    negative: "border-negative text-negative",
  }[tone];
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs leading-5",
        toneClass,
        className,
      )}
    >
      {children}
    </span>
  );
}

const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  slide: "Slide",
  transcript: "Transcript",
  image: "Image",
};

export function SourceKindBadge({ kind }: { kind: SourceKind }) {
  return (
    <Chip tone="accent" className="font-medium uppercase tracking-wide" title={`Source kind: ${kind}`}>
      <span data-source-kind={kind}>{SOURCE_KIND_LABEL[kind]}</span>
    </Chip>
  );
}

export function SafeLink({
  href,
  children,
  className,
  showIcon = true,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  showIcon?: boolean;
}) {
  const safe = safeHref(href);
  if (safe === undefined) {
    return <span className={cn("text-sm text-muted-foreground", className)}>{children}</span>;
  }
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center gap-1 text-sm text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent",
        className,
      )}
    >
      {children}
      {showIcon ? <ExternalLink aria-hidden className="size-3.5 shrink-0" /> : null}
    </a>
  );
}

export type ButtonVariant = "primary" | "secondary";

export function buttonClass(variant: ButtonVariant = "secondary", className?: string): string {
  return cn(
    "inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50",
    variant === "primary"
      ? "border-accent bg-accent text-accent-foreground hover:opacity-90"
      : "border-border bg-surface text-foreground hover:bg-surface-muted",
    className,
  );
}

export function SourceChunkChips({
  ids,
  label = "Sources",
}: {
  ids: readonly string[];
  label?: string;
}) {
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {ids.map((id, index) => (
        <Chip key={`${id}-${index}`} className="font-mono" title="Chunk id">
          {id}
        </Chip>
      ))}
    </div>
  );
}

/**
 * LaTeX to HTML through KaTeX. KaTeX escapes its input and `trust` stays off, so the output
 * contains no scripts or links from the formula. Invalid LaTeX returns null (plain fallback).
 */
export function renderLatex(latex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: true,
      trust: false,
      strict: "ignore",
    });
  } catch {
    return null;
  }
}

export function KatexFormula({
  latex,
  displayMode = true,
  className,
}: {
  latex: string;
  displayMode?: boolean;
  className?: string;
}) {
  const html = useMemo(() => renderLatex(latex, displayMode), [latex, displayMode]);
  if (html === null) {
    return (
      <code className={cn("block overflow-x-auto font-mono text-sm", className)} data-latex-fallback="">
        {latex}
      </code>
    );
  }
  return (
    <div
      className={cn("max-w-full overflow-x-auto py-1", className)}
      data-latex
      // Output is KaTeX's own escaped markup for the formula (trust off), not raw user HTML.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function sectionLabelClass(): string {
  return "text-xs font-medium uppercase tracking-wide text-muted-foreground";
}
