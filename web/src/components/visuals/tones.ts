import type { SemanticTone } from "@/generated/visuals";

export interface ToneStyleTokens {
  readonly accent: string;
  readonly bg: string;
  readonly border: string;
  readonly ink: string;
}

/** Semantic finance tone tokens backed by web/src/app/globals.css --fin-* variables (WCAG AA light & dark). */
export const SEMANTIC_TONE_TOKENS: Readonly<Record<SemanticTone, ToneStyleTokens>> = {
  positive: {
    accent: "var(--fin-cash)",
    bg: "var(--fin-cash-bg)",
    border: "var(--fin-cash-border)",
    ink: "var(--fin-cash-ink)",
  },
  info: {
    accent: "var(--fin-equity)",
    bg: "var(--fin-equity-bg)",
    border: "var(--fin-equity-border)",
    ink: "var(--fin-equity-ink)",
  },
  warning: {
    accent: "var(--fin-debt)",
    bg: "var(--fin-debt-bg)",
    border: "var(--fin-debt-border)",
    ink: "var(--fin-debt-ink)",
  },
  negative: {
    accent: "var(--fin-risk)",
    bg: "var(--fin-risk-bg)",
    border: "var(--fin-risk-border)",
    ink: "var(--fin-risk-ink)",
  },
  neutral: {
    accent: "var(--fin-structure)",
    bg: "var(--pane)",
    border: "var(--rule)",
    ink: "var(--ink)",
  },
};

export const SERIES_PALETTE: readonly string[] = [
  "var(--fin-equity)",
  "var(--fin-cash)",
  "var(--fin-debt)",
  "var(--fin-growth)",
  "var(--fin-structure)",
  "var(--fin-risk)",
];
