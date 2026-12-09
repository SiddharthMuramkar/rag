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
        "min-w-0 rounded-[8px] border border-[var(--line)] bg-[var(--paper)] p-4 text-[var(--ink)] transition-colors duration-[160ms] @md:p-5",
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
  ...rest
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "highlight" | "positive" | "negative";
  className?: string;
  title?: string;
  "data-used"?: string;
}) {
  const toneClass = {
    neutral: "border-[var(--rule)] bg-[var(--wash)] text-[var(--muted)]",
    accent: "border-[var(--blue)]/35 bg-[var(--blue-wash)] text-[var(--blue)]",
    highlight: "border-[var(--blue)]/45 bg-[var(--blue-wash)] text-[var(--ink)]",
    positive: "border-[var(--positive)]/45 bg-[var(--positive)]/10 text-[var(--positive)]",
    negative: "border-[var(--danger)]/45 bg-[var(--danger)]/10 text-[var(--danger)]",
  }[tone];
  return (
    <span
      title={title}
      {...rest}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-[6px] border px-2 py-0.5 font-mono text-[11px] leading-[1.35]",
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
    <Chip
      tone="accent"
      className="font-medium uppercase tracking-[0.06em]"
      title={`Source kind: ${kind}`}
    >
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
    return <span className={cn("text-[13px] text-[var(--muted)]", className)}>{children}</span>;
  }
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center gap-1 text-[13px] font-medium text-[var(--blue)] underline-offset-4 transition-colors duration-[140ms] hover:text-[var(--blue-deep)] hover:underline",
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
    "inline-flex items-center justify-center gap-1.5 rounded-[8px] border px-3.5 py-2 text-[13.5px] font-semibold leading-none transition-colors duration-[140ms] disabled:cursor-not-allowed disabled:opacity-40",
    variant === "primary"
      ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)] hover:bg-[var(--fill-hover)] active:bg-[var(--fill-active)]"
      : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)] hover:bg-[var(--wash)]",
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
    <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--rule)] pt-3">
      <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
        {label}
      </span>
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
      <code
        className={cn(
          "block overflow-x-auto rounded-[6px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-2 font-mono text-[13px] text-[var(--ink)]",
          className,
        )}
        data-latex-fallback=""
      >
        {latex}
      </code>
    );
  }
  return (
    <div
      className={cn("max-w-full overflow-x-auto py-1 text-[var(--ink)]", className)}
      data-latex
      // Output is KaTeX's own escaped markup for the formula (trust off), not raw user HTML.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function sectionLabelClass(): string {
  return "font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]";
}
