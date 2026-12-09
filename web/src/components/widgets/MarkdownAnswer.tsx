import { useMemo } from "react";
import Markdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { BFF_ASSET_PREFIX } from "@/lib/a2ui/schemas";
import { normalizeDamodaranMarkdown } from "@/lib/markdown";
import { cn, safeHref } from "./shared";

// No rehype-raw: raw HTML in the answer is not rendered. Math goes through KaTeX.
// Links open in a new tab and go through safeHref. Images load only from our own BFF asset
// prefix; any other image shows its alt text and makes no request.
const COMPONENTS: Components = {
  a({ href, children }) {
    const safe = href === undefined ? undefined : safeHref(href);
    if (safe === undefined) return <span>{children}</span>;
    return (
      <a
        href={safe}
        target="_blank"
        rel="noopener noreferrer"
        className="text-accent underline underline-offset-4 hover:opacity-80"
      >
        {children}
      </a>
    );
  },
  img({ src, alt }) {
    if (typeof src !== "string" || !src.startsWith(BFF_ASSET_PREFIX)) {
      return alt ? <>{alt}</> : null;
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt ?? ""}
        loading="lazy"
        className="my-3 max-w-full rounded-md border border-border bg-background"
      />
    );
  },
  table({ children }) {
    return (
      <div className="my-3 max-w-full overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-max border-collapse text-sm">{children}</table>
      </div>
    );
  },
};

const PROSE_CLASSES = cn(
  "min-w-0 break-words text-foreground leading-relaxed",
  "space-y-3",
  "[&_h1]:font-serif [&_h1]:text-xl [&_h1]:font-semibold",
  "[&_h2]:font-serif [&_h2]:text-lg [&_h2]:font-semibold",
  "[&_h3]:font-serif [&_h3]:text-base [&_h3]:font-semibold",
  "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
  "[&_code]:rounded-sm [&_code]:bg-surface-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.9em]",
  "[&_th]:border-b [&_th]:border-border [&_th]:bg-surface-muted [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-medium",
  "[&_td]:border-t [&_td]:border-border [&_td]:px-2 [&_td]:py-1 [&_td]:align-top",
  "[&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto [&_.katex-display]:py-1",
);

export function MarkdownAnswer({ text }: { text: string }) {
  const normalized = useMemo(() => normalizeDamodaranMarkdown(text), [text]);
  return (
    <div className={PROSE_CLASSES} data-markdown-answer="">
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
