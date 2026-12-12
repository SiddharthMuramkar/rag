"use client";

// Shared primitives for the widget catalog: class helpers, chips, safe links, formula rendering.
import katex from "katex";
import { clsx, type ClassValue } from "clsx";
import { CircleHelp, ExternalLink, FlaskConical } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import type { ActionName, SourceKind } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
import { useOverflowFocus } from "./useOverflowFocus";

export type WidgetActionHandler = (
  name: ActionName,
  context: Record<string, unknown>,
) => void;

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Observes a widget container's rendered CSS width and reports whether it sits below `thresholdPx`
 * (default 448px = Tailwind `@md`). Returns `false` during SSR and in layout-less test DOMs (`clientWidth === 0`).
 */
export function useNarrowContainer<T extends HTMLElement = HTMLDivElement>(
  thresholdPx = 448,
): { ref: (node: T | null) => void; isNarrow: boolean; width: number } {
  const [node, setNode] = useState<T | null>(null);
  const [width, setWidth] = useState(0);

  const measure = useCallback((target: HTMLElement) => {
    const next = target.clientWidth;
    if (next > 0) {
      setWidth((prev) => (prev === next ? prev : next));
    }
  }, []);

  const ref = useCallback(
    (next: T | null) => {
      setNode(next);
      if (next) measure(next);
    },
    [measure],
  );

  useEffect(() => {
    if (!node) return;
    const remeasure = () => measure(node);
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", remeasure);
      return () => window.removeEventListener("resize", remeasure);
    }
    const observer = new ResizeObserver(remeasure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, measure]);

  return { ref, isNarrow: width > 0 && width < thresholdPx, width };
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

// ---------------------------------------------------------------------------
// Semantic finance colors (SPEC 6.1): the --fin-* tokens of globals.css
// ---------------------------------------------------------------------------

export const FIN_ACCENTS = ["cash", "equity", "debt", "growth", "risk", "structure"] as const;
/** A finance domain: cash flow, equity value, debt, growth, risk or structure. */
export type FinAccent = (typeof FIN_ACCENTS)[number];

/**
 * The CSS color of a domain: its fill and stroke shade, its tint (`bg`), its border shade or its text shade
 * (`ink`, >= 4.5:1 on paper and on the tint). SVG fills and strokes use these values directly.
 */
export function finColor(accent: FinAccent, part: "" | "bg" | "border" | "ink" = ""): string {
  return `var(--fin-${accent}${part ? `-${part}` : ""})`;
}

/** Literal Tailwind classes per domain (literal, so Tailwind generates them). */
export const ACCENT_CLASS: Record<
  FinAccent,
  { bar: string; pill: string; soft: string; text: string; solid: string }
> = {
  cash: {
    bar: "bg-fin-cash",
    pill: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
    soft: "border-fin-cash-border bg-fin-cash-bg",
    text: "text-fin-cash-ink",
    solid: "border-fin-cash bg-fin-cash",
  },
  equity: {
    bar: "bg-fin-equity",
    pill: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
    soft: "border-fin-equity-border bg-fin-equity-bg",
    text: "text-fin-equity-ink",
    solid: "border-fin-equity bg-fin-equity",
  },
  debt: {
    bar: "bg-fin-debt",
    pill: "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink",
    soft: "border-fin-debt-border bg-fin-debt-bg",
    text: "text-fin-debt-ink",
    solid: "border-fin-debt bg-fin-debt",
  },
  growth: {
    bar: "bg-fin-growth",
    pill: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
    soft: "border-fin-growth-border bg-fin-growth-bg",
    text: "text-fin-growth-ink",
    solid: "border-fin-growth bg-fin-growth",
  },
  risk: {
    bar: "bg-fin-risk",
    pill: "border-fin-risk-border bg-fin-risk-bg text-fin-risk-ink",
    soft: "border-fin-risk-border bg-fin-risk-bg",
    text: "text-fin-risk-ink",
    solid: "border-fin-risk bg-fin-risk",
  },
  structure: {
    bar: "bg-fin-structure",
    pill: "border-fin-structure-border bg-fin-structure-bg text-fin-structure-ink",
    soft: "border-fin-structure-border bg-fin-structure-bg",
    text: "text-fin-structure-ink",
    solid: "border-fin-structure bg-fin-structure",
  },
};

/** A domain pill such as CASH FLOW MODEL (the text is shown in capitals). */
export function CategoryPill({
  accent,
  children,
  className,
}: {
  accent: FinAccent;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      data-category=""
      className={cn(
        "inline-flex w-fit max-w-full items-center rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase leading-[1.5] tracking-[0.1em]",
        ACCENT_CLASS[accent].pill,
        className,
      )}
    >
      {children}
    </span>
  );
}

/** The plain-English "How to read this" line and the "Try this experiment" chip of a widget. */
export function LearnerGuide({
  accent,
  howToRead,
  experimentPrompt,
}: {
  accent: FinAccent;
  howToRead?: string;
  experimentPrompt?: string;
}) {
  const read = howToRead?.trim() ?? "";
  const experiment = experimentPrompt?.trim() ?? "";
  if (!read && !experiment) return null;
  return (
    <div data-learner-guide="" className="flex flex-col gap-2">
      {read ? (
        <p data-how-to-read="" className="text-[13px] leading-relaxed text-[var(--ink-2)]">
          <span className="font-semibold text-[var(--ink)]">How to read this: </span>
          {read}
        </p>
      ) : null}
      {experiment ? (
        <p
          data-experiment=""
          className={cn(
            "flex w-fit max-w-full items-start gap-1.5 rounded-[14px] border px-3 py-1.5 text-[12.5px] leading-snug",
            ACCENT_CLASS[accent].pill,
          )}
        >
          <FlaskConical aria-hidden className="mt-[1px] size-3.5 shrink-0" />
          <span>
            <span className="font-semibold">Try this experiment: </span>
            {experiment}
          </span>
        </p>
      ) : null}
    </div>
  );
}

/** Quiet optional `?` popover button for concise "How to read this visual" guidance. */
function WidgetHelpButton({ hint }: { hint: string }) {
  const [open, setOpen] = useState(false);
  const helpId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-label="How to read this visual"
        aria-expanded={open}
        aria-controls={open ? helpId : undefined}
        onClick={() => {
          triggerHaptic("selection");
          setOpen((current) => !current);
        }}
        className={cn(
          "lg-btn-icon size-11 @md:size-8",
          open && "text-[var(--ink)] ring-2 ring-[var(--blue)]/35",
        )}
      >
        <CircleHelp aria-hidden className="size-4" />
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-max(3rem,var(--safe-left,0px)+var(--safe-right,0px)))]">
          <div
            id={helpId}
            role="note"
            data-how-to-read=""
            className="lg-glass-popover rounded-[14px] p-3.5 text-[13px] leading-relaxed text-[var(--ink)]"
          >
            {hint}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The solid-canvas frame of every widget: crisp `--paper` surface styled by `.fin-widget-card` with a subtle
 * specular top hairline glow, optional `?` Liquid Glass help popover, and a single subtle experiment cue.
 */
export function WidgetCard({
  name,
  children,
  className,
  accent,
  categoryLabel: _categoryLabel,
  howToRead,
  experimentPrompt,
  heading,
  chunkId,
}: {
  name: string;
  children?: ReactNode;
  className?: string;
  accent?: FinAccent;
  categoryLabel?: string;
  howToRead?: string;
  experimentPrompt?: string;
  heading?: ReactNode;
  chunkId?: string;
}) {
  void _categoryLabel;
  const helpText = howToRead?.trim() ?? "";
  const experimentText = experimentPrompt?.trim() ?? "";
  const cleanChunkId = chunkId?.trim() || undefined;
  return (
    <div
      data-widget={name}
      data-accent={accent}
      data-chunk-id={cleanChunkId}
      className={cn(
        "@container fin-widget-card flex min-w-0 flex-col gap-4 overflow-visible p-3.5 text-[var(--ink)] @md:p-5",
        className,
      )}
      style={accent ? { ["--fin-card-accent" as string]: finColor(accent) } : undefined}
    >
      {accent ? (
        <span
          aria-hidden
          data-accent-bar=""
          className="pointer-events-none absolute inset-x-10 top-0 h-[2px] rounded-full"
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${finColor(accent)} 50%, transparent 100%)`,
          }}
        />
      ) : null}
      {heading || helpText ? (
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">{heading}</div>
          {helpText ? <WidgetHelpButton hint={helpText} /> : null}
        </div>
      ) : null}
      {children}
      {experimentText ? (
        <p
          data-experiment=""
          className="flex min-w-0 items-start gap-1.5 border-t border-[var(--rule)] pt-2.5 text-[12.5px] leading-relaxed text-[var(--muted)]"
        >
          <FlaskConical aria-hidden className="mt-[2px] size-3.5 shrink-0" />
          <span>{experimentText}</span>
        </p>
      ) : null}
    </div>
  );
}

/** The heading of a widget: optional eyebrow, domain indicator dot, title and subtitle. */
export function WidgetHeading({
  title,
  subtitle,
  id,
  aside,
  accent,
  compact = false,
  eyebrow,
}: {
  title: string;
  subtitle?: ReactNode;
  id?: string;
  aside?: ReactNode;
  accent?: FinAccent;
  compact?: boolean;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 flex-col gap-1">
        {eyebrow ? <div className="flex flex-wrap items-center gap-1.5">{eyebrow}</div> : null}
        <h3
          id={id}
          className={cn(
            "flex min-w-0 items-baseline gap-2 break-words font-display font-semibold leading-snug text-[var(--ink)]",
            compact
              ? "text-[17.5px] tracking-[-0.015em]"
              : "text-[21px] tracking-[-0.02em]",
          )}
        >
          {accent ? (
            <span
              aria-hidden
              className="mb-[2px] inline-block size-2 shrink-0 rounded-full"
              style={{ backgroundColor: finColor(accent) }}
            />
          ) : null}
          <span className="min-w-0 break-words">{title}</span>
        </h3>
        {subtitle ? (
          <p className={cn("text-[var(--muted)]", compact ? "text-[13px]" : "text-[14px]")}>{subtitle}</p>
        ) : null}
      </div>
      {aside}
    </div>
  );
}

/**
 * Calm, elevated KPI readout tile shared across interactive calculators and charts:
 * neutral `.fin-metric-tile` surface with top specular catchlight, optional 6px semantic indicator dot,
 * crisp tabular numerals and optional caption.
 */
export function MetricTile({
  label,
  accent,
  testId,
  containerTestId,
  caption,
  captionTestId,
  size = "md",
  className,
  children,
}: {
  label: string;
  accent?: FinAccent;
  /** Placed on the live value container (matches chart/distribution/growth test IDs). */
  testId?: string;
  /** Placed on the outer tile container (matches calculator `output-*` test IDs). */
  containerTestId?: string;
  caption?: ReactNode;
  captionTestId?: string;
  size?: "md" | "lg";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-testid={containerTestId}
      data-accent={accent}
      className={cn("fin-metric-tile flex min-w-0 flex-col gap-1 p-3 @md:p-3.5", className)}
    >
      <span className={cn("inline-flex items-center gap-1.5", sectionLabelClass())}>
        {accent ? (
          <span
            aria-hidden
            className="size-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: finColor(accent) }}
          />
        ) : null}
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <div
        data-testid={testId}
        className={cn(
          "flex flex-wrap items-baseline gap-x-2 gap-y-1 break-normal font-mono font-semibold leading-tight tabular-nums [overflow-wrap:break-word]",
          size === "lg" ? "text-[21px] @md:text-[24px]" : "text-[18.5px] @md:text-[20px]",
          !accent && "text-[var(--ink)]",
        )}
        style={accent ? { color: finColor(accent, "ink") } : undefined}
      >
        {children}
      </div>
      {caption ? (
        <p
          data-testid={captionTestId}
          className="min-w-0 break-words text-[11.5px] leading-snug text-[var(--muted)]"
        >
          {caption}
        </p>
      ) : null}
    </div>
  );
}

export type DeltaTone = "good" | "bad" | "flat";

/** Whether a change is good news: up, unless lower is better (a cost, a WACC); zero is flat. */
export function deltaTone(delta: number, lowerIsBetter = false): DeltaTone {
  if (!Number.isFinite(delta) || Math.abs(delta) < 1e-9) return "flat";
  return delta < 0 === lowerIsBetter ? "good" : "bad";
}

/** "+1.25" or "−0.4" (a real minus sign), at most `digits` decimals. */
export function signedNumber(value: number, digits = 2): string {
  const text = formatNumber(Math.abs(value), digits);
  if (text === "0") return "0";
  return `${value < 0 ? "\u2212" : "+"}${text}`;
}

/**
 * The live change of an output against its baseline: `+12.4% vs. baseline` in emerald when the change is
 * good news, `−0.45 pts WACC` in coral when it is not. Renders nothing for no change.
 */
export function DeltaBadge({
  delta,
  unit = "",
  label = "vs. baseline",
  lowerIsBetter = false,
  digits = 2,
  className,
}: {
  delta: number | null;
  unit?: string;
  label?: string;
  lowerIsBetter?: boolean;
  digits?: number;
  className?: string;
}) {
  if (delta === null) return null;
  const tone = deltaTone(delta, lowerIsBetter);
  const text = signedNumber(delta, digits);
  if (tone === "flat" || text === "0") return null;
  return (
    <span
      data-delta={tone}
      className={cn(
        "fin-pill-glass w-fit border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums leading-[1.45]",
        tone === "good" ? ACCENT_CLASS.cash.pill : ACCENT_CLASS.risk.pill,
        className,
      )}
    >
      {text}
      {unit}
      {label ? ` ${label}` : ""}
    </span>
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
    // The domain pills: their text shades hold 4.5:1 on their tints in both themes.
    positive: ACCENT_CLASS.cash.pill,
    negative: ACCENT_CLASS.risk.pill,
  }[tone];
  return (
    <span
      title={title}
      {...rest}
      className={cn(
        "fin-pill-glass max-w-full gap-1 border px-2.5 py-0.5 font-mono text-[11px] leading-[1.35]",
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
  image: "Visual slide",
};

/** The domain color of a source kind: cobalt slides, violet transcripts, amber visual slides. */
export const SOURCE_KIND_ACCENT: Record<SourceKind, FinAccent> = {
  slide: "equity",
  transcript: "growth",
  image: "debt",
};

export function SourceKindBadge({ kind }: { kind: SourceKind }) {
  return (
    <span
      className={cn(
        "fin-pill-glass max-w-full gap-1 border px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase leading-[1.35] tracking-[0.06em]",
        ACCENT_CLASS[SOURCE_KIND_ACCENT[kind]].pill,
      )}
    >
      <span data-source-kind={kind}>{SOURCE_KIND_LABEL[kind]}</span>
    </span>
  );
}

export function SafeLink({
  href,
  children,
  className,
  showIcon = true,
}: {
  href: string;
  children?: ReactNode;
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
        "inline-flex min-h-[44px] @md:min-h-8 h-auto items-center gap-1 py-1.5 @md:py-0 text-[13px] font-medium text-[var(--blue)] underline-offset-4 transition-colors duration-[140ms] [@media(hover:hover)]:hover:text-[var(--blue-deep)] [@media(hover:hover)]:hover:underline",
        className,
      )}
    >
      {children}
      {showIcon ? <ExternalLink aria-hidden className="size-3.5 shrink-0" /> : null}
    </a>
  );
}

export type ButtonVariant = "primary" | "secondary" | "ghost";

export function buttonClass(variant: ButtonVariant = "secondary", className?: string): string {
  return cn(
    "min-h-[44px] @md:min-h-8 h-auto gap-1.5 px-3.5 py-2 text-[13.5px] font-semibold leading-snug",
    variant === "primary"
      ? "fin-btn-primary"
      : variant === "ghost"
        ? "lg-btn-ghost"
        : "fin-btn-secondary",
    className,
  );
}

/**
 * Quiet optional source trigger: never prints raw internal chunk IDs. When `onInspectChunk` is
 * supplied, shows a calm "1 course source" / "N course sources" button while preserving
 * `data-chunk-id` attributes for DOM citation lookup.
 */
export function SourceChunkChips({
  ids,
  onInspectChunk,
}: {
  ids: readonly string[];
  label?: string;
  onInspectChunk?: (chunkId: string) => void;
}) {
  const cleaned = ids.map((id) => id.trim()).filter(Boolean);
  if (cleaned.length === 0 || !onInspectChunk) return null;
  const count = cleaned.length;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-2.5 text-[12px] text-[var(--muted)]">
      <button
        type="button"
        data-chunk-id={cleaned[0]}
        onClick={() => onInspectChunk(cleaned[0])}
        className="inline-flex min-h-[44px] @md:min-h-8 h-auto items-center gap-1 py-2 @md:py-1 text-[12px] font-medium text-[var(--muted)] underline-offset-4 transition-colors duration-[140ms] [@media(hover:hover)]:hover:text-[var(--ink)] [@media(hover:hover)]:hover:underline"
      >
        {count === 1 ? "1 course source" : `${count} course sources`}
      </button>
    </div>
  );
}

/**
 * True only for long prose/arrow conceptual chains (e.g. `\text{...} \rightarrow \text{...}`),
 * keeping algebraic display equations (`\frac`, `\sum`, `\int`, `\sqrt`) intact inside horizontal scroll.
 */
export function shouldSoftWrapLatex(latex: string): boolean {
  const trimmed = latex.trim();
  if (trimmed.length < 36) return false;
  if (/\\(?:frac|dfrac|tfrac|sum|prod|int|sqrt|begin)\b/.test(trimmed)) return false;
  return /\\(?:rightarrow|longrightarrow|to|text\b|mathrm\b|operatorname\b)/.test(trimmed);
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
  fadeColor,
}: {
  latex: string;
  displayMode?: boolean;
  className?: string;
  fadeColor?: string;
}) {
  const html = useMemo(() => renderLatex(latex, displayMode), [latex, displayMode]);
  const softWrap = displayMode && shouldSoftWrapLatex(latex);
  // [data-latex] is the SOLE horizontal scroll container so useOverflowFocus enables keyboard scrolling.
  const { ref, canScrollLeft, canScrollRight, focusProps } = useOverflowFocus<HTMLElement>("Formula", html ?? latex);
  const resolvedFade = fadeColor ?? "var(--paper)";
  if (html === null) {
    return (
      <div className="relative min-w-0 max-w-full @container">
        <code
          ref={ref}
          {...focusProps}
          className={cn(
            "studio-scroll block min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-2.5 font-mono text-[13px] text-[var(--ink)]",
            className,
          )}
          data-latex-fallback=""
        >
          {latex}
        </code>
        {canScrollLeft ? (
          <span
            aria-hidden
            data-scroll-fade="left"
            className="pointer-events-none absolute inset-y-0 left-0 w-8 rounded-l-[8px]"
            style={{ background: "linear-gradient(to left, transparent, var(--wash))" }}
          />
        ) : null}
        {canScrollRight ? (
          <span
            aria-hidden
            data-scroll-fade="right"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-[8px]"
            style={{ background: "linear-gradient(to right, transparent, var(--wash))" }}
          />
        ) : null}
      </div>
    );
  }
  if (!displayMode) {
    return (
      <span
        ref={ref}
        {...focusProps}
        className={cn("inline-block max-w-full overflow-x-auto overscroll-x-contain align-baseline text-[var(--ink)]", className)}
        data-latex
        // Output is KaTeX's own escaped markup for the formula (trust off), not raw user HTML.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return (
    <div className="relative min-w-0 max-w-full @container">
      <div
        ref={ref}
        {...focusProps}
        className={cn(
          "studio-scroll min-w-0 max-w-full overflow-x-auto overscroll-x-contain py-2.5 text-[clamp(0.85rem,2.5cqi,1.05rem)] text-[var(--ink)]",
          softWrap && "katex-wrap",
          className,
        )}
        data-latex
        // Output is KaTeX's own escaped markup for the formula (trust off), not raw user HTML.
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {canScrollLeft ? (
        <span
          aria-hidden
          data-scroll-fade="left"
          className="pointer-events-none absolute inset-y-0 left-0 w-8"
          style={{ background: `linear-gradient(to left, transparent, ${resolvedFade})` }}
        />
      ) : null}
      {canScrollRight ? (
        <span
          aria-hidden
          data-scroll-fade="right"
          className="pointer-events-none absolute inset-y-0 right-0 w-8"
          style={{ background: `linear-gradient(to right, transparent, ${resolvedFade})` }}
        />
      ) : null}
    </div>
  );
}

export function sectionLabelClass(): string {
  return "font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]";
}
