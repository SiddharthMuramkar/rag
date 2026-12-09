import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "./cn";
import { ANSWER_MODEL_LABEL, CORPUS_LABEL, RERANKER_LABEL } from "./config";
import { EVIDENCE_DRAWER_ID } from "./EvidenceDrawer";

type Props = {
  onReset: () => void;
  evidenceOpen: boolean;
  evidenceCount: number;
  onToggleEvidence: () => void;
};

const BADGE = "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs text-muted-foreground";

export function ScopeBar({ onReset, evidenceOpen, evidenceCount, onToggleEvidence }: Props) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 lg:px-6">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="font-serif text-xl font-semibold tracking-tight text-foreground">
            Ragbot
          </h1>
          <span
            data-testid="corpus-pill"
            className="inline-flex max-w-full items-center rounded-full border border-brass/60 bg-highlight/30 px-2.5 py-0.5 font-mono text-xs text-brass"
          >
            {CORPUS_LABEL}
          </span>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className={BADGE}>
            Answer model
            <code className="min-w-0 truncate font-mono text-foreground">{ANSWER_MODEL_LABEL}</code>
          </span>
          <span className={BADGE}>
            Reranker
            <code className="min-w-0 truncate font-mono text-foreground">{RERANKER_LABEL}</code>
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label="Evidence drawer"
            aria-expanded={evidenceOpen}
            aria-controls={EVIDENCE_DRAWER_ID}
            onClick={onToggleEvidence}
            className={cn(
              "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-sm transition-colors",
              evidenceOpen
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-surface text-foreground hover:border-accent hover:text-accent",
            )}
          >
            Evidence
            <span className="font-mono text-xs tabular-nums opacity-80" aria-hidden="true">
              {evidenceCount}
            </span>
          </button>
          <ThemeToggle />
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-8 items-center rounded-full border border-brass bg-brass px-3 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            New Session
          </button>
        </div>
      </div>
    </header>
  );
}
