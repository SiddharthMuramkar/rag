"use client";

import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type AdaptiveMode,
  type CoffeeConceptNode,
  computeHeroWacc,
  type FollowUpChipId,
  type HeroTabId,
  type LifeCycleStageId,
  type QuizOption,
  WACC_DEFAULTS,
  type WaccField,
} from "./heroScenarios";

export type AutopilotMode = "playing" | "user" | "paused" | "reduced";

type RawAutopilotMode = "auto" | "playing" | "user" | "paused";

export type CursorTargetKey =
  | "idle"
  | "debt-slider"
  | "split-divider"
  | "tab-adaptive"
  | "confusion-btn"
  | "concept-node-2"
  | "tab-lifecycle"
  | "stage-high-growth"
  | "stage-mature-growth"
  | "tab-quiz"
  | "quiz-correct-option"
  | "tab-wacc";

export type CursorState = {
  x: number;
  y: number;
  visible: boolean;
  clicking: boolean;
  dragging: boolean;
  clickSeq: number;
  caption: string;
  target: CursorTargetKey;
  flipCaption: boolean;
};

export const MIN_SPLIT_PERCENT = 34;
export const MAX_SPLIT_PERCENT = 66;
export const DEFAULT_SPLIT_PERCENT = 48;

const INITIAL_CURSOR: CursorState = {
  x: 680,
  y: 340,
  visible: false,
  clicking: false,
  dragging: false,
  clickSeq: 0,
  caption: "",
  target: "idle",
  flipCaption: true,
};

const FALLBACK_COORDS: Record<CursorTargetKey, { x: number; y: number }> = {
  idle: { x: 680, y: 340 },
  "debt-slider": { x: 730, y: 390 },
  "split-divider": { x: 540, y: 290 },
  "tab-adaptive": { x: 340, y: 66 },
  "confusion-btn": { x: 250, y: 405 },
  "concept-node-2": { x: 745, y: 245 },
  "tab-lifecycle": { x: 540, y: 66 },
  "stage-high-growth": { x: 760, y: 270 },
  "stage-mature-growth": { x: 870, y: 270 },
  "tab-quiz": { x: 740, y: 66 },
  "quiz-correct-option": { x: 780, y: 268 },
  "tab-wacc": { x: 140, y: 66 },
};

const AUTOPILOT_WACC_STREAM_CHUNKS = [
  "Higher leverage adds a debt tax shield",
  "Higher leverage adds a debt tax shield (after-tax Kd = 4.05%),",
  "Higher leverage adds a debt tax shield (after-tax Kd = 4.05%), pulling WACC down 87 bps to 7.04%",
  "Higher leverage adds a debt tax shield (after-tax Kd = 4.05%), pulling WACC down 87 bps to 7.04% and lifting implied Enterprise Value by +$428M.",
] as const;

const AUTOPILOT_ADAPTIVE_STREAM_CHUNKS = [
  "Swapped formula for a coffee-shop map:",
  "Swapped formula for a coffee-shop map: $100k put into espresso gear earns $20k operating profit,",
  "Swapped formula for a coffee-shop map: $100k put into espresso gear earns $20k operating profit, keeps $15k after 25% taxes -> 15.0% ROIC.",
] as const;

const CHIP_SIMPLER_STREAM_CHUNKS = [
  "Activated AdaptiveConfusionCapability ->",
  "Activated AdaptiveConfusionCapability -> switched to the Coffee Shop Concept Breakdown Map. Click any node on the right to inspect how it maps to ROIC.",
] as const;

function buildTest45DebtStreamChunks({
  ke,
  kd,
  prevDebtWeight,
  taxRate,
}: {
  ke: number;
  kd: number;
  prevDebtWeight: number;
  taxRate: number;
}): readonly string[] {
  const nextDebtWeight = 45;
  const next = computeHeroWacc({
    ke,
    kd,
    debtWeight: nextDebtWeight,
    taxRate,
    fcff: WACC_DEFAULTS.fcff,
    g: WACC_DEFAULTS.g,
  });
  const prev = computeHeroWacc({
    ke,
    kd,
    debtWeight: prevDebtWeight,
    taxRate,
    fcff: WACC_DEFAULTS.fcff,
    g: WACC_DEFAULTS.g,
  });

  const lead = "Tested 45% debt weight:";
  const deltaPoints = nextDebtWeight - prevDebtWeight;
  const keStr = `${ke.toFixed(1)}%`;
  const afterTaxKdStr = `${next.afterTaxKd.toFixed(2)}%`;

  const shiftPhrase =
    deltaPoints > 0
      ? `shifting ${deltaPoints} points from ${keStr} equity into ${afterTaxKdStr} after-tax debt`
      : deltaPoints < 0
        ? `shifting ${Math.abs(deltaPoints)} points from ${afterTaxKdStr} after-tax debt back into ${keStr} equity`
        : `holding at 45% debt (${keStr} equity vs. ${afterTaxKdStr} after-tax debt)`;

  if (next.isUndefined) {
    return [
      lead,
      `${lead} ${shiftPhrase}`,
      `${lead} ${shiftPhrase} puts WACC at ${next.waccDisplay}% (<= g = ${WACC_DEFAULTS.g.toFixed(1)}%), leaving implied Enterprise Value Undefined (WACC <= g).`,
    ];
  }

  const waccDelta = next.wacc - prev.wacc;
  let outcomePhrase: string;
  if (deltaPoints === 0 || Math.abs(waccDelta) <= 1e-9) {
    outcomePhrase = `keeps WACC at ${next.waccDisplay}% with implied Enterprise Value at ${next.impliedEvDisplay} (before distress costs).`;
  } else if (prev.isUndefined) {
    outcomePhrase = `moves WACC above g to ${next.waccDisplay}%, giving an implied Enterprise Value of ${next.impliedEvDisplay} (before distress costs).`;
  } else if (waccDelta < 0) {
    outcomePhrase = `lowers WACC to ${next.waccDisplay}% and lifts implied Enterprise Value to ${next.impliedEvDisplay} (before distress costs).`;
  } else {
    outcomePhrase = `raises WACC to ${next.waccDisplay}% and trims implied Enterprise Value to ${next.impliedEvDisplay} (before distress costs).`;
  }

  return [lead, `${lead} ${shiftPhrase}`, `${lead} ${shiftPhrase} ${outcomePhrase}`];
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  mql.addEventListener?.("change", onStoreChange);
  return () => {
    mql.removeEventListener?.("change", onStoreChange);
  };
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

function clampSplit(value: number): number {
  return Math.round(Math.min(MAX_SPLIT_PERCENT, Math.max(MIN_SPLIT_PERCENT, value)));
}

function resolveTargetCoords(
  windowRef: RefObject<HTMLDivElement | null>,
  target: CursorTargetKey,
  sliderRatio?: number,
): { x: number; y: number; flipCaption: boolean } {
  const winEl = windowRef.current;
  if (winEl) {
    const winRect = winEl.getBoundingClientRect();
    const targetEl = winEl.querySelector<HTMLElement>(`[data-autopilot-target="${target}"]`);
    if (targetEl && winRect.width > 0 && winRect.height > 0) {
      const rect = targetEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const xFraction =
          target === "debt-slider" && typeof sliderRatio === "number"
            ? Math.min(0.95, Math.max(0.05, sliderRatio))
            : 0.5;
        const x = Math.round(rect.left - winRect.left + rect.width * xFraction);
        const y = Math.round(rect.top - winRect.top + rect.height * 0.5);
        return {
          x,
          y,
          flipCaption: x > winRect.width * 0.6,
        };
      }
    }
  }
  const fallback = FALLBACK_COORDS[target];
  if (target === "debt-slider" && typeof sliderRatio === "number") {
    const x = Math.round(fallback.x - 45 + sliderRatio * 140);
    return {
      x,
      y: fallback.y,
      flipCaption: x > 580,
    };
  }
  return {
    x: fallback.x,
    y: fallback.y,
    flipCaption: fallback.x > 580,
  };
}

function isSplitDividerVisible(windowRef: RefObject<HTMLDivElement | null>): boolean {
  const winEl = windowRef.current;
  if (!winEl) return true;
  const winRect = winEl.getBoundingClientRect();
  // In jsdom (zero-sized layout boxes), keep exercising divider choreography in unit tests
  if (winRect.width === 0) return true;
  const dividerEl = winEl.querySelector<HTMLElement>('[data-autopilot-target="split-divider"]');
  if (!dividerEl) return false;
  const divRect = dividerEl.getBoundingClientRect();
  return divRect.width > 0 && divRect.height > 0;
}

export type UseHeroAutopilotOptions = {
  sectionRef: RefObject<HTMLElement | null>;
  windowRef: RefObject<HTMLDivElement | null>;
  onAutoScroll?: () => void;
};

export function useHeroAutopilot({
  sectionRef,
  windowRef,
  onAutoScroll,
}: UseHeroAutopilotOptions) {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    prefersReducedMotion,
    getReducedMotionServerSnapshot,
  );

  // Core studio preview state — initialized to settled defaults at t = 0ms
  const [rawMode, setRawMode] = useState<RawAutopilotMode>("auto");
  const [activeTab, setActiveTab] = useState<HeroTabId>("wacc");
  const [splitPercent, setSplitPercent] = useState<number>(DEFAULT_SPLIT_PERCENT);
  const [dividerPulsing, setDividerPulsing] = useState(false);

  // Scenario 1: WACC calculator state
  const [ke, setKe] = useState<number>(WACC_DEFAULTS.ke);
  const [kd, setKd] = useState<number>(WACC_DEFAULTS.kd);
  const [debtWeight, setDebtWeight] = useState<number>(WACC_DEFAULTS.debtWeight);
  const [taxRate, setTaxRate] = useState<number>(WACC_DEFAULTS.taxRate);
  const [lastChangedField, setLastChangedField] = useState<WaccField | null>(null);

  // Scenario 2: Adaptive confusion-breaker state
  const [adaptiveMode, setAdaptiveMode] = useState<AdaptiveMode>("dense");
  const [selectedConceptNodeId, setSelectedConceptNodeId] = useState<
    CoffeeConceptNode["id"] | null
  >(null);

  // Scenario 3: 6-stage Corporate Life Cycle state
  const [stageId, setStageId] = useState<LifeCycleStageId>("startup");

  // Scenario 4: Mastery Quiz state
  const [selectedQuizOption, setSelectedQuizOption] = useState<QuizOption["id"] | null>(null);

  // Streaming & virtual cursor state
  const [streamedNote, setStreamedNote] = useState<string | null>(null);
  const [isAutopilotStreaming, setIsAutopilotStreaming] = useState(false);
  const [isLocalStreaming, setIsLocalStreaming] = useState(false);
  const [cursor, setCursor] = useState<CursorState>(INITIAL_CURSOR);
  const [cycleCount, setCycleCount] = useState(0);

  // Visibility & lifecycle guards
  const [isVisible, setIsVisible] = useState(true);
  const [isDocumentVisible, setIsDocumentVisible] = useState<boolean>(() =>
    typeof document === "undefined" ? true : document.visibilityState !== "hidden",
  );
  const [playNonce, setPlayNonce] = useState(0);

  // Derived effective autopilot mode (zero setState inside effects!)
  const mode: AutopilotMode =
    rawMode === "auto" ? (reducedMotion ? "reduced" : "playing") : rawMode;
  const isChoreographyActive = mode === "playing" && isVisible && isDocumentVisible;
  const isStreaming = (isChoreographyActive && isAutopilotStreaming) || isLocalStreaming;

  const effectiveCursor = useMemo<CursorState>(
    () =>
      isChoreographyActive
        ? cursor
        : { ...cursor, visible: false, clicking: false, dragging: false },
    [isChoreographyActive, cursor],
  );
  const effectiveDividerPulsing = isChoreographyActive && dividerPulsing;

  // Cancellation & lifecycle refs for zero leaks & StrictMode safety
  const autopilotTimersRef = useRef<Set<number>>(new Set());
  const localTimersRef = useRef<Set<number>>(new Set());
  const rafIdsRef = useRef<Set<number>>(new Set());
  const runIdRef = useRef(0);
  const localStreamIdRef = useRef(0);
  const autopilotStreamingRef = useRef(false);
  const hasMutatedRef = useRef(false);
  const wasInactiveRef = useRef(false);
  const onAutoScrollRef = useRef(onAutoScroll);

  useEffect(() => {
    onAutoScrollRef.current = onAutoScroll;
  }, [onAutoScroll]);

  const clearAutopilotTimers = useCallback(() => {
    runIdRef.current += 1;
    for (const id of autopilotTimersRef.current) {
      window.clearTimeout(id);
    }
    autopilotTimersRef.current.clear();
    for (const id of rafIdsRef.current) {
      if (typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(id);
      }
    }
    rafIdsRef.current.clear();
  }, []);

  const clearLocalTimers = useCallback(() => {
    localStreamIdRef.current += 1;
    for (const id of localTimersRef.current) {
      window.clearTimeout(id);
    }
    localTimersRef.current.clear();
  }, []);

  const hideCursor = useCallback(() => {
    setCursor((prev) =>
      prev.visible || prev.clicking || prev.dragging
        ? { ...prev, visible: false, clicking: false, dragging: false }
        : prev,
    );
  }, []);

  // IntersectionObserver (guarded when absent in jsdom -> stays visible)
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      return;
    }
    const target = sectionRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const latest = entries[entries.length - 1];
        if (latest) {
          setIsVisible(latest.isIntersecting);
          if (!latest.isIntersecting && autopilotStreamingRef.current) {
            autopilotStreamingRef.current = false;
            setIsAutopilotStreaming(false);
            setStreamedNote(null);
          }
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [sectionRef]);

  // Page visibility pause/resume
  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleVisibility = () => {
      const visible = document.visibilityState !== "hidden";
      setIsDocumentVisible(visible);
      if (!visible && autopilotStreamingRef.current) {
        autopilotStreamingRef.current = false;
        setIsAutopilotStreaming(false);
        setStreamedNote(null);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  // Cleanup all timers on unmount
  useEffect(() => {
    return () => {
      clearAutopilotTimers();
      clearLocalTimers();
    };
  }, [clearAutopilotTimers, clearLocalTimers]);

  // Instant human takeover helper
  const takeUserControl = useCallback(() => {
    clearAutopilotTimers();
    hideCursor();
    setDividerPulsing(false);
    if (autopilotStreamingRef.current) {
      autopilotStreamingRef.current = false;
      setStreamedNote(null);
    }
    setIsAutopilotStreaming(false);
    setRawMode((current) => (current === "user" ? current : "user"));
  }, [clearAutopilotTimers, hideCursor]);

  // Local progressive streaming helper for interactive follow-up chips
  const runLocalStream = useCallback(
    (chunks: readonly string[]) => {
      clearLocalTimers();
      autopilotStreamingRef.current = false;
      setIsAutopilotStreaming(false);
      if (chunks.length === 0) {
        setIsLocalStreaming(false);
        return;
      }
      if (prefersReducedMotion() || chunks.length === 1) {
        setStreamedNote(chunks[chunks.length - 1]);
        setIsLocalStreaming(false);
        onAutoScrollRef.current?.();
        return;
      }
      const token = localStreamIdRef.current;
      setIsLocalStreaming(true);
      setStreamedNote(chunks[0]);
      onAutoScrollRef.current?.();

      chunks.slice(1).forEach((chunk, index) => {
        const isLast = index === chunks.length - 2;
        const id = window.setTimeout(() => {
          localTimersRef.current.delete(id);
          if (localStreamIdRef.current !== token) return;
          setStreamedNote(chunk);
          if (isLast) {
            setIsLocalStreaming(false);
          }
          onAutoScrollRef.current?.();
        }, (index + 1) * 90);
        localTimersRef.current.add(id);
      });
    },
    [clearLocalTimers],
  );

  // Main autopilot choreography loop (zero synchronous setState calls!)
  useEffect(() => {
    if (!isChoreographyActive) {
      clearAutopilotTimers();
      wasInactiveRef.current = true;
      if (autopilotStreamingRef.current) {
        autopilotStreamingRef.current = false;
        const cleanupToken = runIdRef.current;
        const cleanupId = window.setTimeout(() => {
          autopilotTimersRef.current.delete(cleanupId);
          if (runIdRef.current !== cleanupToken) return;
          setIsAutopilotStreaming(false);
          setStreamedNote(null);
        }, 0);
        autopilotTimersRef.current.add(cleanupId);
      }
      return;
    }

    clearAutopilotTimers();
    const token = runIdRef.current;

    const schedule = (delayMs: number, fn: () => void) => {
      const id = window.setTimeout(() => {
        autopilotTimersRef.current.delete(id);
        if (runIdRef.current !== token) return;
        fn();
      }, delayMs);
      autopilotTimersRef.current.add(id);
    };

    const moveCursor = (
      target: CursorTargetKey,
      caption: string,
      opts?: { dragging?: boolean; sliderRatio?: number },
    ) => {
      const { x, y, flipCaption } = resolveTargetCoords(windowRef, target, opts?.sliderRatio);
      setCursor((prev) => ({
        ...prev,
        x,
        y,
        flipCaption,
        visible: true,
        clicking: false,
        dragging: opts?.dragging ?? false,
        caption,
        target,
      }));
    };

    const clickCursor = (target: CursorTargetKey, caption: string) => {
      const { x, y, flipCaption } = resolveTargetCoords(windowRef, target);
      setCursor((prev) => ({
        ...prev,
        x,
        y,
        flipCaption,
        visible: true,
        clicking: true,
        dragging: false,
        clickSeq: prev.clickSeq + 1,
        caption,
        target,
      }));
      schedule(420, () => {
        setCursor((prev) => (prev.clicking ? { ...prev, clicking: false } : prev));
      });
    };

    // If resuming after pausing mid-tour or off-screen, reset scene state via a 0ms tick
    // so WACC defaults are committed & settled before t = 900ms and the dock sweep restarts cleanly.
    if (hasMutatedRef.current || wasInactiveRef.current) {
      schedule(0, () => {
        hasMutatedRef.current = false;
        wasInactiveRef.current = false;
        autopilotStreamingRef.current = false;
        setActiveTab("wacc");
        setKe(WACC_DEFAULTS.ke);
        setKd(WACC_DEFAULTS.kd);
        setDebtWeight(WACC_DEFAULTS.debtWeight);
        setTaxRate(WACC_DEFAULTS.taxRate);
        setLastChangedField(null);
        setSplitPercent(DEFAULT_SPLIT_PERCENT);
        setDividerPulsing(false);
        setAdaptiveMode("dense");
        setSelectedConceptNodeId(null);
        setStageId("startup");
        setSelectedQuizOption(null);
        setStreamedNote(null);
        setIsAutopilotStreaming(false);
        setCursor(INITIAL_CURSOR);
        setCycleCount((c) => c + 1);
      });
    }

    const runCycle = () => {
      // Step 1 (wacc): starts gently at t = 900ms while initial defaults stay settled at t = 0ms
      schedule(900, () => {
        hasMutatedRef.current = true;
        setActiveTab("wacc");
        moveCursor("debt-slider", "Dragging Debt Weight to 42%", {
          sliderRatio: WACC_DEFAULTS.debtWeight / 70,
        });
      });

      const startDebt = WACC_DEFAULTS.debtWeight; // 25
      const endDebt = 42;
      const steps = endDebt - startDebt; // 17 ticks
      const tickMs = 60;
      const dragStartMs = 1350;

      for (let step = 1; step <= steps; step += 1) {
        const nextDebt = startDebt + step;
        schedule(dragStartMs + (step - 1) * tickMs, () => {
          hasMutatedRef.current = true;
          setDebtWeight(nextDebt);
          setLastChangedField("debtWeight");
          moveCursor("debt-slider", `Dragging Debt Weight to ${nextDebt}%`, {
            dragging: true,
            sliderRatio: nextDebt / 70,
          });
        });
      }

      // Stream live tutor explanation + smooth auto-scroll
      const streamStartMs = dragStartMs + steps * tickMs + 80; // 2450ms
      AUTOPILOT_WACC_STREAM_CHUNKS.forEach((chunk, index) => {
        const isLast = index === AUTOPILOT_WACC_STREAM_CHUNKS.length - 1;
        schedule(streamStartMs + index * 95, () => {
          if (index === 0) {
            setCursor((prev) => ({ ...prev, dragging: false }));
          }
          autopilotStreamingRef.current = !isLast;
          setIsAutopilotStreaming(!isLast);
          setStreamedNote(chunk);
          onAutoScrollRef.current?.();
        });
      });

      // Brief split-pane divider pulse & nudge: 48 -> 52 -> 48 (desktop >= 1024px only)
      let didNudgeDivider = false;
      schedule(3250, () => {
        if (!isSplitDividerVisible(windowRef)) return;
        didNudgeDivider = true;
        setDividerPulsing(true);
        moveCursor("split-divider", "Resizing studio panes");
      });
      schedule(3700, () => {
        if (!didNudgeDivider || !isSplitDividerVisible(windowRef)) return;
        setSplitPercent(52);
      });
      schedule(4450, () => {
        if (!didNudgeDivider) return;
        setSplitPercent(DEFAULT_SPLIT_PERCENT);
      });
      schedule(4850, () => {
        if (!didNudgeDivider) return;
        setDividerPulsing(false);
      });

      // Step 2 (adaptive): ACC-101 Confusion-Breaker
      schedule(5300, () => {
        moveCursor("tab-adaptive", "Opening ACC-101 Confusion-Breaker");
      });
      schedule(5900, () => {
        clickCursor("tab-adaptive", "Opening ACC-101 Confusion-Breaker");
        autopilotStreamingRef.current = false;
        setActiveTab("adaptive");
        setAdaptiveMode("dense");
        setSelectedConceptNodeId(null);
        setStreamedNote(null);
        setIsAutopilotStreaming(false);
      });
      schedule(6850, () => {
        moveCursor("confusion-btn", "Clicking 'I don't understand'");
      });
      schedule(7450, () => {
        clickCursor("confusion-btn", "Clicking 'I don't understand'");
        setAdaptiveMode("adapted");
      });
      AUTOPILOT_ADAPTIVE_STREAM_CHUNKS.forEach((chunk, index) => {
        const isLast = index === AUTOPILOT_ADAPTIVE_STREAM_CHUNKS.length - 1;
        schedule(7550 + index * 110, () => {
          autopilotStreamingRef.current = !isLast;
          setIsAutopilotStreaming(!isLast);
          setStreamedNote(chunk);
          onAutoScrollRef.current?.();
        });
      });
      schedule(8750, () => {
        moveCursor("concept-node-2", "Inspecting Concept Breakdown Map");
      });
      schedule(9350, () => {
        clickCursor("concept-node-2", "Inspecting Daily Profit");
        setSelectedConceptNodeId("daily-profit");
        onAutoScrollRef.current?.();
      });

      // Step 3 (lifecycle): CLC-501 6-stage Corporate Life Cycle
      schedule(10900, () => {
        moveCursor("tab-lifecycle", "Opening CLC-501 Life Cycle");
      });
      schedule(11500, () => {
        clickCursor("tab-lifecycle", "Opening CLC-501 Life Cycle");
        autopilotStreamingRef.current = false;
        setActiveTab("lifecycle");
        setStageId("startup");
        setStreamedNote(null);
        setIsAutopilotStreaming(false);
      });
      schedule(12450, () => {
        moveCursor("stage-high-growth", "Inspecting High Growth");
      });
      schedule(13050, () => {
        clickCursor("stage-high-growth", "Inspecting High Growth");
        setStageId("high-growth");
        onAutoScrollRef.current?.();
      });
      schedule(14250, () => {
        moveCursor("stage-mature-growth", "Inspecting Mature Growth");
      });
      schedule(14850, () => {
        clickCursor("stage-mature-growth", "Inspecting Mature Growth");
        setStageId("mature-growth");
        onAutoScrollRef.current?.();
      });

      // Step 4 (quiz): CF-201 Mastery Quiz
      schedule(16400, () => {
        moveCursor("tab-quiz", "Opening CF-201 Mastery Quiz");
      });
      schedule(17000, () => {
        clickCursor("tab-quiz", "Opening CF-201 Mastery Quiz");
        autopilotStreamingRef.current = false;
        setActiveTab("quiz");
        setSelectedQuizOption(null);
        setStreamedNote(null);
        setIsAutopilotStreaming(false);
      });
      schedule(18000, () => {
        moveCursor("quiz-correct-option", "Answering Mastery Quiz");
      });
      schedule(18650, () => {
        clickCursor("quiz-correct-option", "Grading Mastery Quiz");
        setSelectedQuizOption("b");
        onAutoScrollRef.current?.();
      });

      // Clean loop back to WACC
      schedule(21200, () => {
        moveCursor("tab-wacc", "Restarting live tour");
      });
      schedule(21800, () => {
        clickCursor("tab-wacc", "Restarting live tour");
        hasMutatedRef.current = false;
        autopilotStreamingRef.current = false;
        setActiveTab("wacc");
        setKe(WACC_DEFAULTS.ke);
        setKd(WACC_DEFAULTS.kd);
        setDebtWeight(WACC_DEFAULTS.debtWeight);
        setTaxRate(WACC_DEFAULTS.taxRate);
        setLastChangedField(null);
        setSplitPercent(DEFAULT_SPLIT_PERCENT);
        setAdaptiveMode("dense");
        setSelectedConceptNodeId(null);
        setStageId("startup");
        setSelectedQuizOption(null);
        setStreamedNote(null);
        setIsAutopilotStreaming(false);
        setCycleCount((c) => c + 1);
        runCycle();
      });
    };

    runCycle();

    return () => {
      clearAutopilotTimers();
    };
  }, [isChoreographyActive, playNonce, windowRef, clearAutopilotTimers]);

  // Play / Pause / Resume toggle in window chrome
  const toggleTour = useCallback(() => {
    clearLocalTimers();
    setIsLocalStreaming(false);
    if (mode === "playing") {
      clearAutopilotTimers();
      hideCursor();
      setDividerPulsing(false);
      if (autopilotStreamingRef.current) {
        autopilotStreamingRef.current = false;
        setStreamedNote(null);
      }
      setIsAutopilotStreaming(false);
      setRawMode("paused");
      return;
    }

    autopilotStreamingRef.current = false;
    hasMutatedRef.current = false;
    wasInactiveRef.current = false;
    setActiveTab("wacc");
    setKe(WACC_DEFAULTS.ke);
    setKd(WACC_DEFAULTS.kd);
    setDebtWeight(WACC_DEFAULTS.debtWeight);
    setTaxRate(WACC_DEFAULTS.taxRate);
    setLastChangedField(null);
    setSplitPercent(DEFAULT_SPLIT_PERCENT);
    setDividerPulsing(false);
    setAdaptiveMode("dense");
    setSelectedConceptNodeId(null);
    setStageId("startup");
    setSelectedQuizOption(null);
    setStreamedNote(null);
    setIsAutopilotStreaming(false);
    setCursor(INITIAL_CURSOR);
    setCycleCount((c) => c + 1);
    setPlayNonce((n) => n + 1);
    setRawMode("playing");
  }, [mode, clearAutopilotTimers, clearLocalTimers, hideCursor]);

  // Human interaction handlers (all immediately hand control to the human)
  const selectTab = useCallback(
    (tabId: HeroTabId) => {
      takeUserControl();
      clearLocalTimers();
      setIsLocalStreaming(false);
      setStreamedNote(null);
      setActiveTab(tabId);
    },
    [takeUserControl, clearLocalTimers],
  );

  const updateWaccField = useCallback(
    (field: WaccField, value: number) => {
      takeUserControl();
      clearLocalTimers();
      setIsLocalStreaming(false);
      setStreamedNote(null);
      setLastChangedField(field);
      if (field === "ke") setKe(value);
      else if (field === "kd") setKd(value);
      else if (field === "debtWeight") setDebtWeight(value);
      else if (field === "taxRate") setTaxRate(value);
    },
    [takeUserControl, clearLocalTimers],
  );

  const resetWacc = useCallback(() => {
    takeUserControl();
    clearLocalTimers();
    setKe(WACC_DEFAULTS.ke);
    setKd(WACC_DEFAULTS.kd);
    setDebtWeight(WACC_DEFAULTS.debtWeight);
    setTaxRate(WACC_DEFAULTS.taxRate);
    setLastChangedField(null);
    setStreamedNote(null);
    setIsLocalStreaming(false);
  }, [takeUserControl, clearLocalTimers]);

  const updateSplitPercent = useCallback(
    (next: number | ((current: number) => number)) => {
      takeUserControl();
      setSplitPercent((current) =>
        clampSplit(typeof next === "function" ? next(current) : next),
      );
    },
    [takeUserControl],
  );

  const updateAdaptiveMode = useCallback(
    (next: AdaptiveMode) => {
      takeUserControl();
      clearLocalTimers();
      setIsLocalStreaming(false);
      setAdaptiveMode(next);
      if (next === "dense") {
        setSelectedConceptNodeId(null);
        setStreamedNote(null);
      } else {
        runLocalStream(CHIP_SIMPLER_STREAM_CHUNKS);
      }
    },
    [takeUserControl, clearLocalTimers, runLocalStream],
  );

  const selectConceptNode = useCallback(
    (nodeId: CoffeeConceptNode["id"]) => {
      takeUserControl();
      setSelectedConceptNodeId((current) => (current === nodeId ? null : nodeId));
    },
    [takeUserControl],
  );

  const selectStage = useCallback(
    (nextStageId: LifeCycleStageId) => {
      takeUserControl();
      setStageId(nextStageId);
    },
    [takeUserControl],
  );

  const selectQuizOption = useCallback(
    (optionId: QuizOption["id"]) => {
      takeUserControl();
      setSelectedQuizOption((current) => (current === null ? optionId : current));
    },
    [takeUserControl],
  );

  const resetQuiz = useCallback(() => {
    takeUserControl();
    setSelectedQuizOption(null);
  }, [takeUserControl]);

  const triggerFollowUpChip = useCallback(
    (chipId: FollowUpChipId) => {
      takeUserControl();
      if (chipId === "test-45-debt") {
        const chunks = buildTest45DebtStreamChunks({
          ke,
          kd,
          prevDebtWeight: debtWeight,
          taxRate,
        });
        setActiveTab("wacc");
        setDebtWeight(45);
        setLastChangedField("debtWeight");
        runLocalStream(chunks);
        return;
      }
      if (chipId === "explain-simpler") {
        setActiveTab("adaptive");
        setAdaptiveMode("adapted");
        setSelectedConceptNodeId("cash-put-in");
        runLocalStream(CHIP_SIMPLER_STREAM_CHUNKS);
        return;
      }
      clearLocalTimers();
      setIsLocalStreaming(false);
      setStreamedNote(null);
      setActiveTab("quiz");
      setSelectedQuizOption(null);
    },
    [ke, kd, debtWeight, taxRate, takeUserControl, runLocalStream, clearLocalTimers],
  );

  return {
    mode,
    activeTab,
    splitPercent,
    dividerPulsing: effectiveDividerPulsing,
    ke,
    kd,
    debtWeight,
    taxRate,
    lastChangedField,
    adaptiveMode,
    selectedConceptNodeId,
    stageId,
    selectedQuizOption,
    streamedNote,
    isStreaming,
    cursor: effectiveCursor,
    cycleCount,
    takeUserControl,
    toggleTour,
    selectTab,
    updateWaccField,
    resetWacc,
    updateSplitPercent,
    updateAdaptiveMode,
    selectConceptNode,
    selectStage,
    selectQuizOption,
    resetQuiz,
    triggerFollowUpChip,
  };
}
