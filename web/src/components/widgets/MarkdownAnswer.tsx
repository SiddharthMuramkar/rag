"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import Markdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { BFF_ASSET_PREFIX } from "@/lib/a2ui/schemas";
import { triggerHaptic } from "@/lib/ios/haptics";
import { normalizeDamodaranMarkdown } from "@/lib/markdown";
import { cn, safeHref } from "./shared";
import { useOverflowFocus } from "./useOverflowFocus";

type LightboxImage = {
  src: string;
  alt: string;
};

function MarkdownTable({ children }: { children?: ReactNode }) {
  const { ref, canScrollLeft, canScrollRight, focusProps } = useOverflowFocus<HTMLDivElement>("Table");
  return (
    <div className="relative my-3 max-w-full">
      <div
        ref={ref}
        {...focusProps}
        className="studio-scroll max-w-full overflow-x-auto overscroll-x-contain rounded-[10px] border border-[var(--line)]"
      >
        <table className="w-full border-collapse text-[13.5px]">{children}</table>
      </div>
      {canScrollLeft ? (
        <span
          aria-hidden
          data-scroll-fade="left"
          className="pointer-events-none absolute inset-y-0 left-0 w-7 rounded-l-[10px]"
          style={{ background: "linear-gradient(to left, transparent, var(--paper))" }}
        />
      ) : null}
      {canScrollRight ? (
        <span
          aria-hidden
          data-scroll-fade="right"
          className="pointer-events-none absolute inset-y-0 right-0 w-7 rounded-r-[10px]"
          style={{ background: "linear-gradient(to right, transparent, var(--paper))" }}
        />
      ) : null}
    </div>
  );
}

function MarkdownPre({ children }: { children?: ReactNode }) {
  const { ref, canScrollLeft, canScrollRight, focusProps } = useOverflowFocus<HTMLPreElement>("Code block");
  return (
    <div className="relative my-3 max-w-full">
      <pre
        ref={ref}
        {...focusProps}
        className="studio-scroll max-w-full overflow-x-auto overscroll-x-contain rounded-[10px] border border-[var(--rule)] bg-[var(--wash)] p-3 text-[13px]"
      >
        {children}
      </pre>
      {canScrollLeft ? (
        <span
          aria-hidden
          data-scroll-fade="left"
          className="pointer-events-none absolute inset-y-0 left-0 w-7 rounded-l-[10px]"
          style={{ background: "linear-gradient(to left, transparent, var(--wash))" }}
        />
      ) : null}
      {canScrollRight ? (
        <span
          aria-hidden
          data-scroll-fade="right"
          className="pointer-events-none absolute inset-y-0 right-0 w-7 rounded-r-[10px]"
          style={{ background: "linear-gradient(to right, transparent, var(--wash))" }}
        />
      ) : null}
    </div>
  );
}

const PROSE_BASE = cn(
  "markdown-answer min-w-0 break-words leading-[1.62] text-[var(--ink-2)]",
  "[&_strong]:font-semibold [&_strong]:text-[var(--ink)]",
  "[&_h1]:font-display [&_h1]:font-semibold [&_h1]:tracking-[-0.02em] [&_h1]:text-[var(--ink)]",
  "[&_h2]:font-display [&_h2]:font-semibold [&_h2]:tracking-[-0.015em] [&_h2]:text-[var(--ink)]",
  "[&_h3]:font-display [&_h3]:font-semibold [&_h3]:text-[var(--ink)]",
  "[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5",
  "[&_blockquote]:border-l-2 [&_blockquote]:border-[var(--blue)] [&_blockquote]:pl-3.5 [&_blockquote]:text-[var(--muted)]",
  "[&_code]:wrap-anywhere [&_code]:break-words [&_code]:rounded-[6px] [&_code]:bg-[var(--wash)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.86em] [&_code]:text-[var(--ink)]",
  "[&_pre]:studio-scroll [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:overscroll-x-contain [&_pre_code]:wrap-normal [&_pre_code]:break-normal [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_th]:border-b [&_th]:border-[var(--rule)] [&_th]:bg-[var(--wash)] [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-mono [&_th]:text-[11.5px] [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-[0.05em] [&_th]:text-[var(--muted)]",
  "[&_td]:border-t [&_td]:border-[var(--rule)] [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_td]:text-[var(--ink)]",
  "[&_.katex]:max-w-full [&_.katex]:whitespace-normal [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto [&_.katex-display]:overscroll-x-contain [&_.katex-display]:py-2.5",
);

const PROSE_SIZE = {
  md: "space-y-3 text-[15px] [&_h1]:text-[21px] [&_h2]:text-[18px] [&_h3]:text-[16px]",
  sm: "space-y-2 text-[14px] @md:text-[13.5px] [&_h1]:text-[17px] [&_h2]:text-[15.5px] [&_h3]:text-[14.5px]",
} as const;

export function MarkdownAnswer({
  text,
  size = "md",
  className,
}: {
  text: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const normalized = useMemo(() => normalizeDamodaranMarkdown(text), [text]);

  useEffect(() => {
    if (!lightbox) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setLightbox(null);
        triggerHaptic("selection");
        openerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [lightbox]);

  // No rehype-raw: raw HTML in the answer is not rendered. Math goes through KaTeX.
  // Links open in a new tab and go through safeHref. Images load only from our own BFF asset
  // prefix; any other image shows its alt text and makes no request.
  const components = useMemo<Components>(
    () => ({
      a({ href, children }) {
        const safe = href === undefined ? undefined : safeHref(href);
        if (safe === undefined) return <span>{children}</span>;
        return (
          <a
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--blue)] underline underline-offset-4 transition-colors duration-[140ms] [@media(hover:hover)]:hover:text-[var(--blue-deep)]"
          >
            {children}
          </a>
        );
      },
      img({ src, alt }) {
        if (typeof src !== "string" || !src.startsWith(BFF_ASSET_PREFIX)) {
          return alt ? <>{alt}</> : null;
        }
        const label = alt ?? "";
        return (
          <button
            type="button"
            aria-label={label ? `Expand ${label}` : "Expand image"}
            onClick={(event) => {
              openerRef.current = event.currentTarget;
              triggerHaptic("selection");
              setLightbox({ src, alt: label });
            }}
            className="my-3 block max-w-full cursor-zoom-in rounded-[8px] text-left"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={label}
              loading="lazy"
              className="block max-w-full rounded-[8px] border border-[var(--line)] bg-[var(--paper)]"
            />
          </button>
        );
      },
      table({ children }) {
        return <MarkdownTable>{children}</MarkdownTable>;
      },
      pre({ children }) {
        return <MarkdownPre>{children}</MarkdownPre>;
      },
    }),
    [],
  );

  const closeLightbox = () => {
    setLightbox(null);
    triggerHaptic("selection");
    openerRef.current?.focus();
  };

  return (
    <div className={cn(PROSE_BASE, PROSE_SIZE[size], className)} data-markdown-answer="">
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {normalized}
      </Markdown>

      {lightbox && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={lightbox.alt || "Image preview"}
              data-testid="markdown-image-lightbox"
              className="fixed inset-0 z-50 flex h-[var(--vvh,100dvh)] w-full flex-col bg-[var(--paper)] text-[var(--ink)]"
            >
              <div
                className="flex items-center justify-between gap-3 border-b border-[var(--rule)] bg-[var(--paper)] py-2.5"
                style={{
                  paddingTop: "max(0.75rem, var(--safe-top, 0px))",
                  paddingLeft: "max(1rem, var(--safe-left, 0px))",
                  paddingRight: "max(1rem, var(--safe-right, 0px))",
                }}
              >
                <p className="min-w-0 truncate text-[13.5px] font-medium text-[var(--ink)]">
                  {lightbox.alt || "Slide preview"}
                </p>
                <button
                  ref={closeRef}
                  type="button"
                  aria-label="Close image preview"
                  onClick={closeLightbox}
                  className="lg-btn-icon min-h-[44px] min-w-[44px] shrink-0"
                >
                  <X aria-hidden className="size-5" />
                </button>
              </div>
              <div
                className="flex flex-1 items-center justify-center overflow-auto bg-[var(--wash)] p-4"
                style={{
                  paddingBottom: "max(1rem, var(--safe-bottom, 0px))",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lightbox.src}
                  alt={lightbox.alt}
                  className="max-h-full max-w-full rounded-[8px] border border-[var(--line)] bg-[var(--paper)] object-contain"
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
