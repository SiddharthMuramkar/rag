"use client";

import { useMemo } from "react";
import Markdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { cn } from "@/lib/cn";
import { normalizeDamodaranMarkdown } from "@/lib/markdown";
import { safeHref } from "@/lib/safeHref";

const BFF_ASSET_PREFIX = "/api/bff/api/assets/";
const UNSAFE_ASSET_PATTERN = /(?:[\x00-\x1f\x7f\\]|\/\/|\.\.|%2e|%2f|%5c)/i;

function sanitizeBffAssetSrc(src: unknown): string | null {
  if (typeof src !== "string") return null;
  const trimmed = src.trim();
  if (!trimmed.startsWith(BFF_ASSET_PREFIX) || UNSAFE_ASSET_PATTERN.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed, "http://diversified.local");
    if (
      parsed.origin !== "http://diversified.local" ||
      !parsed.pathname.startsWith(BFF_ASSET_PREFIX) ||
      parsed.pathname.length <= BFF_ASSET_PREFIX.length ||
      parsed.search.length > 0 ||
      parsed.hash.length > 0
    ) {
      return null;
    }
    return parsed.pathname;
  } catch {
    return null;
  }
}

// No rehype-raw: raw HTML is never rendered. Math goes through KaTeX.
// Links open safely via safeHref. Images load only from our normalized BFF asset prefix.
const COMPONENTS: Components = {
  a({ href, children }) {
    const safe = href === undefined ? undefined : safeHref(href);
    if (safe === undefined) return <span>{children}</span>;
    return (
      <a
        href={safe}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-[var(--blue)] underline underline-offset-4 transition-colors duration-[140ms] hover:text-[var(--blue-deep)]"
      >
        {children}
      </a>
    );
  },
  img({ src, alt }) {
    const safeSrc = sanitizeBffAssetSrc(src);
    if (!safeSrc) {
      return alt ? <>{alt}</> : null;
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={safeSrc}
        alt={alt ?? ""}
        loading="lazy"
        className="my-3 max-w-full rounded-[8px] border border-[var(--line)] bg-[var(--paper)]"
      />
    );
  },
  table({ children }) {
    return (
      <div className="studio-scroll my-3 max-w-full overflow-x-auto rounded-[10px] border border-[var(--line)]">
        <table className="w-full border-collapse text-[13.5px]">{children}</table>
      </div>
    );
  },
};

const PROSE_BASE = cn(
  "markdown-answer min-w-0 break-words leading-[1.62] text-[var(--ink-2)]",
  "[&_strong]:font-semibold [&_strong]:text-[var(--ink)]",
  "[&_h1]:font-display [&_h1]:font-semibold [&_h1]:tracking-[-0.02em] [&_h1]:text-[var(--ink)]",
  "[&_h2]:font-display [&_h2]:font-semibold [&_h2]:tracking-[-0.015em] [&_h2]:text-[var(--ink)]",
  "[&_h3]:font-display [&_h3]:font-semibold [&_h3]:text-[var(--ink)]",
  "[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5",
  "[&_blockquote]:border-l-2 [&_blockquote]:border-[var(--blue)] [&_blockquote]:pl-3.5 [&_blockquote]:text-[var(--muted)]",
  "[&_code]:rounded-[6px] [&_code]:bg-[var(--wash)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.86em] [&_code]:text-[var(--ink)]",
  "[&_pre]:studio-scroll [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:rounded-[10px] [&_pre]:border [&_pre]:border-[var(--rule)] [&_pre]:bg-[var(--wash)] [&_pre]:p-3 [&_pre]:text-[13px] [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_th]:border-b [&_th]:border-[var(--rule)] [&_th]:bg-[var(--wash)] [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-mono [&_th]:text-[11.5px] [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-[0.05em] [&_th]:text-[var(--muted)]",
  "[&_td]:border-t [&_td]:border-[var(--rule)] [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_td]:text-[var(--ink)]",
  "[&_.katex]:max-w-full [&_.katex]:whitespace-normal [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto [&_.katex-display]:py-1",
);

const PROSE_SIZE = {
  md: "space-y-3 text-[15px] [&_h1]:text-[21px] [&_h2]:text-[18px] [&_h3]:text-[16px]",
  sm: "space-y-2 text-[13.5px] [&_h1]:text-[17px] [&_h2]:text-[15.5px] [&_h3]:text-[14.5px]",
} as const;

const INLINE_COMPONENTS: Components = {
  ...COMPONENTS,
  p({ children }) {
    return <span>{children}</span>;
  },
};

export function MarkdownAnswer({
  text,
  size = "md",
  inline = false,
  className,
}: {
  text: string;
  size?: "sm" | "md";
  inline?: boolean;
  className?: string;
}) {
  const normalized = useMemo(() => normalizeDamodaranMarkdown(text), [text]);
  if (inline) {
    return (
      <span
        className={cn(
          "markdown-answer min-w-0 break-words [&_strong]:font-semibold [&_code]:rounded-[4px] [&_code]:bg-[var(--wash)] [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.88em]",
          className,
        )}
        data-markdown-answer=""
      >
        <Markdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[rehypeKatex]}
          components={INLINE_COMPONENTS}
        >
          {normalized}
        </Markdown>
      </span>
    );
  }
  return (
    <div className={cn(PROSE_BASE, PROSE_SIZE[size], className)} data-markdown-answer="">
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={COMPONENTS}
      >
        {normalized}
      </Markdown>
    </div>
  );
}
