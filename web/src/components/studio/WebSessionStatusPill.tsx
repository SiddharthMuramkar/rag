"use client";

import { useEffect, useRef, type ReactElement } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import { useIosBridge } from "@/lib/ios/useIosBridge";

export interface WebSessionStatusPillProps {
  /** Current lesson/session title used when annotating document.title. */
  lessonTitle?: string | null;
  /** True while a tutor stream is actively running. */
  busy: boolean;
  /** Current SSE phase ("retrieving" | "reranking" | "generating" | "composing_ui" | null). */
  phase?: string | null;
  /** True while confusion-mode / simpler visual composition is active. */
  isConfusionMode?: boolean;
  /** True while a mastery test is active on the Visual pane. */
  examActive?: boolean;
  /** Answered question count in an active mastery test. */
  quizAnswered?: number | null;
  /** Total questions in an active mastery test. */
  quizTotal?: number | null;
  /** Lesson completion percentage (0..100) for compact ring indicator. */
  progressPct?: number;
  /** Currently focused mobile pane ("left" = Tutor, "right" = Visual). */
  activePane: "left" | "right";
  /** Optional explicit flag when an unseen update waits on the other pane. */
  hasAlternateActivity?: boolean;
  /** Invoked when learner taps the pill to jump to the active pane. */
  onJumpToPane?: (pane: "left" | "right") => void;
  className?: string;
}

type NavigatorWithBadge = Navigator & {
  setAppBadge?: (contents?: number) => Promise<void> | void;
  clearAppBadge?: () => Promise<void> | void;
};

function phaseCopy(phase?: string | null): string {
  switch (phase) {
    case "retrieving":
      return "Reading the lesson…";
    case "reranking":
      return "Finding key ideas…";
    case "generating":
      return "Writing an explanation…";
    case "composing_ui":
      return "Preparing your visual…";
    default:
      return "Tutor is replying…";
  }
}

/**
 * Graceful Safari & PWA session-status pill fallback for non-native iOS browsers.
 *
 * - Returns `null` inside the native iOS app (`useIosBridge().isNative === true`), where
 *   real hardware ActivityKit Dynamic Island Live Activities handle session status.
 * - Never fakes a hardware cutout; sits cleanly below `StudioHeader` (`top: calc(var(--safe-top) + 58px)`).
 * - Hidden when idle (relying on `StudioHeader`'s 2px progress hairline).
 * - Appears during active streaming, confusion mode, or active mastery test when on the alternate pane.
 * - Synchronizes `document.title` and PWA `navigator.setAppBadge?.(1)` / `clearAppBadge?.()`.
 */
export function WebSessionStatusPill({
  lessonTitle,
  busy,
  phase = null,
  isConfusionMode = false,
  examActive = false,
  quizAnswered = null,
  quizTotal = null,
  progressPct = 0,
  activePane,
  hasAlternateActivity = false,
  onJumpToPane,
  className,
}: WebSessionStatusPillProps): ReactElement | null {
  const { isNative } = useIosBridge();
  const originalTitleRef = useRef<string | null>(null);

  const clampedPct = Math.min(100, Math.max(0, Math.round(progressPct)));
  const isActiveSession = busy || isConfusionMode || examActive;

  // Determine whether activity is happening on the alternate pane (or confusion/visual composition).
  let statusLabel: string | null = null;
  let targetPane: "left" | "right" | null = null;

  if (isConfusionMode && (busy || activePane === "left")) {
    statusLabel = busy ? "Finding a simpler visual…" : "Simpler visual ready";
    targetPane = activePane === "left" ? "right" : "left";
  } else if (examActive && activePane === "left") {
    const hasQuizCounts =
      typeof quizAnswered === "number" && typeof quizTotal === "number" && quizTotal > 0;
    statusLabel = hasQuizCounts
      ? `Mastery Test · ${quizAnswered}/${quizTotal}`
      : "Mastery Test in progress";
    targetPane = "right";
  } else if (busy && activePane === "right") {
    statusLabel = phaseCopy(phase);
    targetPane = "left";
  } else if (busy && activePane === "left" && phase === "composing_ui") {
    statusLabel = "Preparing your visual…";
    targetPane = "right";
  } else if (hasAlternateActivity && isActiveSession) {
    statusLabel = examActive ? "Mastery Test in progress" : phaseCopy(phase);
    targetPane = activePane === "left" ? "right" : "left";
  }

  // Sync browser tab title & PWA app badge on Safari / web only (never inside native WKWebView).
  useEffect(() => {
    if (isNative || typeof document === "undefined") return;

    if (originalTitleRef.current === null) {
      originalTitleRef.current = document.title;
    }

    const nav = typeof navigator !== "undefined" ? (navigator as NavigatorWithBadge) : null;
    const baseTitle = lessonTitle?.trim()
      ? `${lessonTitle.trim()} · Diversified`
      : originalTitleRef.current || "Diversified";

    if (isActiveSession) {
      const prefix = isConfusionMode
        ? "Simpler visual"
        : examActive
          ? typeof quizAnswered === "number" && typeof quizTotal === "number" && quizTotal > 0
            ? `Mastery Test ${quizAnswered}/${quizTotal}`
            : "Mastery Test"
          : phaseCopy(phase);
      document.title = `● ${prefix} · ${baseTitle}`;
      try {
        const res = nav?.setAppBadge?.(1);
        if (res && typeof (res as Promise<void>).catch === "function") {
          (res as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Ignore unsupported badge APIs.
      }
    } else {
      if (originalTitleRef.current !== null) {
        document.title = originalTitleRef.current;
      }
      try {
        const res = nav?.clearAppBadge?.();
        if (res && typeof (res as Promise<void>).catch === "function") {
          (res as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Ignore unsupported badge APIs.
      }
    }

    return () => {
      if (originalTitleRef.current !== null && typeof document !== "undefined") {
        document.title = originalTitleRef.current;
      }
      try {
        const res = nav?.clearAppBadge?.();
        if (res && typeof (res as Promise<void>).catch === "function") {
          (res as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Ignore cleanup badge errors.
      }
    };
  }, [isNative, isActiveSession, isConfusionMode, examActive, quizAnswered, quizTotal, phase, lessonTitle]);

  if (isNative || !statusLabel || !targetPane) {
    return null;
  }

  const radius = 8;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clampedPct / 100) * circumference;
  const jumpActionLabel = targetPane === "right" ? "View visual" : "View tutor";

  return (
    <div
      data-testid="web-session-status-pill"
      role="status"
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed inset-x-0 top-[calc(var(--safe-top)+58px)] z-30 flex justify-center px-3 lg:hidden",
        "[@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:hidden",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onJumpToPane?.(targetPane)}
        aria-label={`${statusLabel}. ${jumpActionLabel}`}
        className={cn(
          "lg-glass-popover pointer-events-auto inline-flex min-h-[44px] max-w-[calc(100vw-max(24px,var(--safe-left)+var(--safe-right)))] cursor-pointer items-center gap-2.5 rounded-full px-3.5 py-2 text-[13px] font-medium text-[var(--ink)] shadow-[var(--glass-shadow-md)] transition-transform duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
        )}
      >
        {/* Compact SVG progress ring + pulsing status dot */}
        <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden="true">
          <svg viewBox="0 0 20 20" className="h-5 w-5 -rotate-90">
            <circle
              cx="10"
              cy="10"
              r={radius}
              fill="none"
              stroke="var(--line)"
              strokeWidth="2"
            />
            <circle
              cx="10"
              cy="10"
              r={radius}
              fill="none"
              stroke="var(--blue)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          {isConfusionMode ? (
            <Sparkles className="absolute h-2.5 w-2.5 text-[var(--blue)]" />
          ) : (
            <span
              className={cn(
                "absolute h-1.5 w-1.5 rounded-full bg-[var(--blue)]",
                busy && "animate-pulse motion-reduce:animate-none",
              )}
            />
          )}
        </span>

        <span className="min-w-0 truncate leading-snug">{statusLabel}</span>

        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-[var(--blue)]"
        >
          {targetPane === "right" ? "Open" : "View"}
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </button>
    </div>
  );
}
