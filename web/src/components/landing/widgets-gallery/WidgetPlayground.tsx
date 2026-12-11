"use client";

import Link from "next/link";
import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Focus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  CapitalStructureCurveChart,
  CashFlowTimelineChart,
  CompoundGrowthVisualizer,
  ConceptBreakdownMap,
  ConceptQuizCard,
  CorporateLifeCycleMap,
  DistributionChart,
  ExcerptComparisonPanel,
  FinancialComparisonTable,
  FinancialStatementBridge,
  FormulaBreakdownCard,
  LectureVideoCard,
  LessonAssessmentCard,
  SensitivityMatrix,
  SlideDeckViewer,
  SourceCitationCard,
  ValuationCalculator,
  type WidgetActionHandler,
} from "@/components/widgets";
import {
  LessonWidgetProvider,
  type LessonWidgetContextValue,
} from "@/components/studio/WidgetInteractionBar";
import { cn } from "@/components/workspace/cn";
import type {
  ActionName,
  AssessmentResult,
  CalculatorPreset,
  WidgetName,
} from "@/lib/a2ui/schemas";
import {
  CALCULATOR_PRESET_LIST,
  CALCULATOR_PRESET_SAMPLES,
  WIDGET_FAMILIES,
  WIDGET_GALLERY_BY_NAME,
  WIDGET_GALLERY_ITEMS,
  WIDGET_SAMPLE_PROPS,
  getFamilyWidgets,
  gradeSampleAssessment,
  type SubmittedAssessmentAnswer,
  type WidgetFamilyId,
  type WidgetGalleryItem,
} from "./widgetSamples";

type FamilyFilter = "all" | WidgetFamilyId;
type AssessmentScope = "workbench" | "gallery";

const FAMILY_FILTER_OPTIONS: readonly FamilyFilter[] = [
  "all",
  ...WIDGET_FAMILIES.map((family) => family.id),
];

function getNextTabIndex(
  key: string,
  currentIndex: number,
  count: number,
): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowRight":
      return (currentIndex + 1) % count;
    case "ArrowLeft":
      return (currentIndex - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

interface TelemetryChip {
  label: string;
  value: string;
}

interface TelemetryEntry {
  id: number;
  actionName: ActionName | "continue_next_lesson";
  widgetLabel: string;
  summary: string;
  chips: readonly TelemetryChip[];
  tutorReaction: string;
  timestamp: string;
}

const FAMILY_META_BY_ID = Object.fromEntries(
  WIDGET_FAMILIES.map((family) => [family.id, family]),
) as Record<WidgetFamilyId, (typeof WIDGET_FAMILIES)[number]>;

const FAMILY_ACCENT_VAR: Record<WidgetFamilyId, string> = {
  beginner: "var(--fin-growth)",
  calculators: "var(--fin-equity)",
  charts: "var(--fin-cash)",
  study: "var(--fin-debt)",
  evidence: "var(--fin-structure)",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatScalar(value: unknown): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "—";
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") {
    return value.length > 44 ? `${value.slice(0, 43)}…` : value;
  }
  return "—";
}

function extractPayloadChips(
  context: Record<string, unknown>,
): readonly TelemetryChip[] {
  const chips: TelemetryChip[] = [];
  const seen = new Set<string>();

  const pushChip = (label: string, val: unknown): boolean => {
    if (val === null || val === undefined || val === "") return false;
    const normalized = label.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized);
    chips.push({ label, value: formatScalar(val) });
    return true;
  };

  if (isRecord(context.inputs)) {
    let addedInputs = 0;
    for (const [key, val] of Object.entries(context.inputs)) {
      if (addedInputs >= 3) break;
      if (pushChip(key, val)) addedInputs += 1;
    }
  }
  if (isRecord(context.outputs)) {
    let addedOutputs = 0;
    for (const [key, val] of Object.entries(context.outputs)) {
      if (addedOutputs >= 3) break;
      if (pushChip(key, val)) addedOutputs += 1;
    }
  }

  if (chips.length === 0) {
    for (const [key, val] of Object.entries(context)) {
      if (chips.length >= 4) break;
      if (
        key === "answers" ||
        key === "summary" ||
        val === null ||
        val === undefined ||
        typeof val === "object"
      ) {
        continue;
      }
      pushChip(key, val);
    }
  }

  return chips.slice(0, 6);
}

function parseSubmittedAnswers(raw: unknown): SubmittedAssessmentAnswer[] {
  if (!Array.isArray(raw)) return [];
  const parsed: SubmittedAssessmentAnswer[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.questionId !== "string") continue;
    const selectedOptionId =
      typeof item.selectedOptionId === "string"
        ? item.selectedOptionId
        : undefined;
    const numericValue =
      typeof item.numericValue === "number" && Number.isFinite(item.numericValue)
        ? item.numericValue
        : undefined;
    parsed.push({
      questionId: item.questionId,
      selectedOptionId,
      numericValue,
    });
  }
  return parsed;
}

function buildMockTutorReaction(
  actionName: ActionName,
  context: Record<string, unknown>,
  gradedResult?: AssessmentResult,
): { widgetLabel: string; summary: string; tutorReaction: string } {
  const widgetName =
    typeof context.widget === "string" ? context.widget : undefined;

  if (actionName === "report_widget_interaction") {
    const summary =
      typeof context.summary === "string" && context.summary.trim()
        ? context.summary.trim()
        : `Learner interacted with ${widgetName ?? "widget"}.`;

    switch (widgetName) {
      case "ValuationCalculator":
        return {
          widgetLabel: "ValuationCalculator",
          summary,
          tutorReaction:
            "Good experiment — notice how the deterministic engine recomputed the hurdle rate and valuation outputs instantly. In Lesson Studio, the tutor compares your new outputs against the course baseline and explains the exact economic trade-off driving the delta.",
        };
      case "ConceptBreakdownMap":
        return {
          widgetLabel: "ConceptBreakdownMap",
          summary,
          tutorReaction:
            "You zeroed in on a core building block of the concept map. When a learner explores a driver or pitfall node in Studio, the tutor anchors its next explanation around that exact relationship before moving to formulas.",
        };
      case "DistributionChart":
        return {
          widgetLabel: "DistributionChart",
          summary,
          tutorReaction:
            "Notice how changing spread or negative skewness shifts probability mass into the rose tail-risk zone faster than a normal bell curve predicts. In STAT-102, the tutor links this directly to why standard deviation understates crash risk.",
        };
      case "CompoundGrowthVisualizer":
        return {
          widgetLabel: "CompoundGrowthVisualizer",
          summary,
          tutorReaction:
            "Compounding accelerates exponentially in the later decades — trimming just a few years off your doubling time transforms ending wealth. In FIN-103, the tutor contrasts this with discounting to show both sides of time value of money.",
        };
      case "SensitivityMatrix":
        return {
          widgetLabel: "SensitivityMatrix",
          summary,
          tutorReaction:
            "By testing an off-base WACC and terminal growth cell, you exposed DCF convexity: lowering the spread (WACC minus g) moves enterprise value far more violently than symmetric upside tweaks.",
        };
      case "CashFlowTimelineChart":
        return {
          widgetLabel: "CashFlowTimelineChart",
          summary,
          tutorReaction:
            "Watch how distant cash flows and the terminal value absorb almost the entire valuation hit when the discount rate rises. Studio ties this directly to duration risk in high-growth firms.",
        };
      case "CapitalStructureCurveChart":
        return {
          widgetLabel: "CapitalStructureCurveChart",
          summary,
          tutorReaction:
            "You moved along Damodaran's cost-of-capital curve: cheaper after-tax debt lowers WACC until the credit rating drops off the investment-grade cliff and distress spreads reverse the benefit.",
        };
      case "FinancialStatementBridge":
        return {
          widgetLabel: "FinancialStatementBridge",
          summary,
          tutorReaction:
            "Inspecting this waterfall line shows exactly why accrual operating income diverges from cash flow. In ACC-101 and VAL-301, the tutor verifies whether reinvestment is buying returns above WACC.",
        };
      case "CorporateLifeCycleMap":
        return {
          widgetLabel: "CorporateLifeCycleMap",
          summary,
          tutorReaction:
            "Each stage of the corporate life cycle demands its own financing mix and valuation lens. In CLC-501, the tutor checks whether a firm's debt, dividends, and growth narrative match its actual stage.",
        };
      case "FormulaBreakdownCard":
        return {
          widgetLabel: "FormulaBreakdownCard",
          summary,
          tutorReaction:
            "Isolating one variable at a time prevents formula memorization without intuition. Studio walks through where this input comes from in real filings and how an error here propagates through valuation.",
        };
      case "ConceptQuizCard": {
        const resultText =
          isRecord(context.outputs) && context.outputs.result === "right"
            ? "Spot-on reasoning — you defended the market-value principle correctly. In Lesson Studio, the tutor reinforces why book values lag economic reality and checks if you're ready for the Mastery Test."
            : "Good catch testing that option — book values record historical accounting rather than today's claim value. In Studio, the tutor diagnoses the misconception and offers a simpler ConceptBreakdownMap if needed.";
        return {
          widgetLabel: "ConceptQuizCard",
          summary,
          tutorReaction: resultText,
        };
      }
      default:
        return {
          widgetLabel: widgetName ?? "Studio Widget",
          summary,
          tutorReaction:
            "Captured live widget state into the tutor's structured turn context so the next grounded explanation reacts directly to your numbers.",
        };
    }
  }

  if (actionName === "ask_scenario_followup") {
    const preset =
      typeof context.preset === "string" ? context.preset.replace(/_/g, " ") : "model";
    const title =
      typeof context.title === "string" ? context.title : "ValuationCalculator";
    return {
      widgetLabel: "ValuationCalculator",
      summary: `Asked tutor to evaluate live ${preset.toUpperCase()} scenario in "${title}".`,
      tutorReaction:
        "In Lesson Studio, Pydantic AI receives your exact slider values and computed outputs as structured data — never re-deriving math in prose — and interprets whether your scenario is economically plausible against Damodaran's benchmarks.",
    };
  }

  if (actionName === "submit_lesson_assessment" && gradedResult) {
    const pct = Math.round(gradedResult.score * 100);
    return {
      widgetLabel: "LessonAssessmentCard",
      summary: `Mastery Test graded client-side: ${gradedResult.correct_count}/${gradedResult.total_count} correct (${pct}%) — ${gradedResult.passed ? "PASSED" : "NEEDS REVIEW"}.`,
      tutorReaction: gradedResult.passed
        ? `Mastery confirmed at ${pct}% (above the 75% threshold). In Lesson Studio, your WorkOS + Postgres progress updates immediately and unlocks the next sequential lesson.`
        : `Scored ${pct}% (below the 75% pass threshold). Studio links every missed item directly back to its concept step so you can review only the weak mechanics and retake.`,
    };
  }

  if (actionName === "start_lesson_assessment") {
    return {
      widgetLabel: "LessonAssessmentCard",
      summary: "Reset Mastery Test for a fresh retake attempt.",
      tutorReaction:
        "Fresh attempt mounted — answer all 3 questions again to verify mastery and trigger the animated ScoreRing.",
    };
  }

  if (actionName === "remediate_concept") {
    const stepId =
      typeof context.stepId === "string" ? context.stepId : "concept step";
    return {
      widgetLabel: "LessonAssessmentCard",
      summary: `Requested targeted remediation for step ${stepId}.`,
      tutorReaction:
        "In Lesson Studio, clicking a remediation pill jumps you directly back to that exact step and primes AdaptiveConfusionCapability with a simpler visual walkthrough.",
    };
  }

  if (actionName === "explain_quiz_item") {
    const topic =
      typeof context.topicLabel === "string" ? context.topicLabel : "this question";
    return {
      widgetLabel: "ConceptQuizCard",
      summary: `Requested deeper explanation on "${topic}".`,
      tutorReaction:
        "Studio retrieves the cited Damodaran lecture slide and walks through why every distractor fails — keeping answer prose clean while mounting citations in the dedicated sources surface.",
    };
  }

  if (actionName === "inspect_chunk") {
    const chunkId =
      typeof context.chunkId === "string" ? context.chunkId : "source chunk";
    return {
      widgetLabel: "SourceCitationCard",
      summary: `Inspected grounded corpus chunk ${chunkId}.`,
      tutorReaction:
        "In Lesson Studio, Inspect scrolls straight to this chunk inside the grounded sources-surface drawer and flashes the exact retrieved passage from Damodaran's 10,503-chunk archive.",
    };
  }

  return {
    widgetLabel: widgetName ?? "A2UI Action",
    summary: `Dispatched ${actionName} with ${Object.keys(context).length} structured fields.`,
    tutorReaction:
      "Action captured on the A2UI v1.0 wire contract and routed to the tutor orchestrator.",
  };
}

function nowTimeLabel(): string {
  const now = new Date();
  return now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function LiveWidgetRenderer({
  name,
  onAction,
  calculatorPreset,
  assessmentId,
  assessmentNonce,
  instanceKey,
}: {
  name: WidgetName;
  onAction: WidgetActionHandler;
  calculatorPreset?: CalculatorPreset;
  assessmentId?: string;
  assessmentNonce: number;
  instanceKey: string;
}) {
  switch (name) {
    case "ConceptBreakdownMap":
      return (
        <ConceptBreakdownMap
          {...WIDGET_SAMPLE_PROPS.ConceptBreakdownMap}
          onAction={onAction}
        />
      );
    case "DistributionChart":
      return (
        <DistributionChart
          {...WIDGET_SAMPLE_PROPS.DistributionChart}
          onAction={onAction}
        />
      );
    case "CompoundGrowthVisualizer":
      return (
        <CompoundGrowthVisualizer
          {...WIDGET_SAMPLE_PROPS.CompoundGrowthVisualizer}
          onAction={onAction}
        />
      );
    case "ValuationCalculator": {
      const preset = calculatorPreset ?? "wacc";
      return (
        <ValuationCalculator
          key={`${instanceKey}-${preset}`}
          {...CALCULATOR_PRESET_SAMPLES[preset].props}
          onAction={onAction}
        />
      );
    }
    case "SensitivityMatrix":
      return (
        <SensitivityMatrix
          {...WIDGET_SAMPLE_PROPS.SensitivityMatrix}
          onAction={onAction}
        />
      );
    case "FinancialComparisonTable":
      return (
        <FinancialComparisonTable
          {...WIDGET_SAMPLE_PROPS.FinancialComparisonTable}
          onAction={onAction}
        />
      );
    case "CashFlowTimelineChart":
      return (
        <CashFlowTimelineChart
          {...WIDGET_SAMPLE_PROPS.CashFlowTimelineChart}
          onAction={onAction}
        />
      );
    case "CapitalStructureCurveChart":
      return (
        <CapitalStructureCurveChart
          {...WIDGET_SAMPLE_PROPS.CapitalStructureCurveChart}
          onAction={onAction}
        />
      );
    case "FinancialStatementBridge":
      return (
        <FinancialStatementBridge
          {...WIDGET_SAMPLE_PROPS.FinancialStatementBridge}
          onAction={onAction}
        />
      );
    case "CorporateLifeCycleMap":
      return (
        <CorporateLifeCycleMap
          {...WIDGET_SAMPLE_PROPS.CorporateLifeCycleMap}
          onAction={onAction}
        />
      );
    case "FormulaBreakdownCard":
      return (
        <FormulaBreakdownCard
          {...WIDGET_SAMPLE_PROPS.FormulaBreakdownCard}
          onAction={onAction}
        />
      );
    case "ConceptQuizCard":
      return (
        <ConceptQuizCard
          {...WIDGET_SAMPLE_PROPS.ConceptQuizCard}
          onAction={onAction}
        />
      );
    case "LessonAssessmentCard":
      return (
        <LessonAssessmentCard
          key={`${instanceKey}-${assessmentNonce}`}
          {...WIDGET_SAMPLE_PROPS.LessonAssessmentCard}
          assessmentId={
            assessmentId ?? WIDGET_SAMPLE_PROPS.LessonAssessmentCard.assessmentId
          }
          onAction={onAction}
        />
      );
    case "SourceCitationCard":
      return (
        <SourceCitationCard
          {...WIDGET_SAMPLE_PROPS.SourceCitationCard}
          onAction={onAction}
        />
      );
    case "SlideDeckViewer":
      return (
        <SlideDeckViewer
          {...WIDGET_SAMPLE_PROPS.SlideDeckViewer}
          onAction={onAction}
        />
      );
    case "LectureVideoCard":
      return (
        <LectureVideoCard
          {...WIDGET_SAMPLE_PROPS.LectureVideoCard}
          onAction={onAction}
        />
      );
    case "ExcerptComparisonPanel":
      return (
        <ExcerptComparisonPanel
          {...WIDGET_SAMPLE_PROPS.ExcerptComparisonPanel}
          onAction={onAction}
        />
      );
  }
}

function GalleryWidgetCard({
  item,
  isFocused,
  galleryAssessmentId,
  galleryAssessmentResult,
  galleryAssessmentNonce,
  onAction,
  onContinue,
  onFocusInWorkbench,
  onResetGalleryAssessment,
}: {
  item: WidgetGalleryItem;
  isFocused: boolean;
  galleryAssessmentId: string;
  galleryAssessmentResult?: AssessmentResult;
  galleryAssessmentNonce: number;
  onAction: WidgetActionHandler;
  onContinue: () => void;
  onFocusInWorkbench: (name: WidgetName) => void;
  onResetGalleryAssessment: () => void;
}) {
  const familyMeta = FAMILY_META_BY_ID[item.family];
  const isAssessment = item.name === "LessonAssessmentCard";
  const hasGalleryGradedAssessment =
    isAssessment && galleryAssessmentResult !== undefined;

  const cardWidgetContext = useMemo<LessonWidgetContextValue>(
    () => ({
      lessonId: item.sampleLessonId,
      stepId: item.sampleStepId,
      assessmentResults:
        isAssessment && galleryAssessmentResult
          ? { [galleryAssessmentId]: galleryAssessmentResult }
          : undefined,
      onContinue,
    }),
    [
      galleryAssessmentId,
      galleryAssessmentResult,
      isAssessment,
      item.sampleLessonId,
      item.sampleStepId,
      onContinue,
    ],
  );

  return (
    <article
      data-testid={`widget-card-${item.name}`}
      data-family={item.family}
      className={cn(
        "@container flex min-w-0 flex-col gap-4 rounded-[14px] border bg-[var(--paper)] p-5 transition-colors",
        isFocused
          ? "border-[var(--ink)] ring-1 ring-[var(--ink)]/15"
          : "border-[var(--rule)] hover:border-[var(--line)]",
      )}
    >
      {/* Card Metadata Header */}
      <div className="flex flex-col gap-2.5 border-b border-[var(--rule)] pb-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <code className="rounded-[6px] border border-[var(--rule)] bg-[var(--fill-soft)] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--ink)]">
              {item.name}
            </code>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--muted)]">
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: FAMILY_ACCENT_VAR[item.family] }}
                aria-hidden="true"
              />
              {familyMeta.shortLabel}
            </span>
            <span className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-[var(--muted)]">
              {item.usageLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {hasGalleryGradedAssessment ? (
              <button
                type="button"
                onClick={onResetGalleryAssessment}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 font-mono text-[11px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--fill-soft-hover)]"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Reset test
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onFocusInWorkbench(item.name)}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 font-mono text-[11px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)]"
            >
              <Focus className="size-3" aria-hidden="true" />
              Focus in Workbench
            </button>
            <Link
              href={item.sampleLessonHref}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 font-mono text-[11px] font-medium text-[var(--ink-2)] transition-colors hover:border-[var(--line)] hover:text-[var(--ink)]"
            >
              Try in lesson →
            </Link>
          </div>
        </div>

        <div>
          <h3 className="font-display text-[18px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]">
            {item.displayName}
          </h3>
          <p className="mt-0.5 text-[13.5px] leading-relaxed text-[var(--muted)]">
            {item.tagline}
          </p>
        </div>
      </div>

      {/* Real Live Widget Instance */}
      <LessonWidgetProvider value={cardWidgetContext}>
        <div className="@container min-w-0 flex-1">
          <LiveWidgetRenderer
            name={item.name}
            onAction={onAction}
            calculatorPreset="wacc"
            assessmentId={isAssessment ? galleryAssessmentId : undefined}
            assessmentNonce={galleryAssessmentNonce}
            instanceKey={`gallery-${item.name}`}
          />
        </div>
      </LessonWidgetProvider>
    </article>
  );
}

export function WidgetPlayground() {
  const idBase = useId();
  const workbenchRef = useRef<HTMLElement>(null);
  const presetTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const familyTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [focusedWidget, setFocusedWidget] = useState<WidgetName>("ValuationCalculator");
  const [activePreset, setActivePreset] = useState<CalculatorPreset>("wacc");
  const [activeFamily, setActiveFamily] = useState<FamilyFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [telemetryState, setTelemetryState] = useState<{
    nextId: number;
    entries: readonly TelemetryEntry[];
  }>({ nextId: 1, entries: [] });
  const [assessmentResults, setAssessmentResults] = useState<
    Record<string, AssessmentResult>
  >({});
  const [assessmentNonces, setAssessmentNonces] = useState<
    Record<AssessmentScope, number>
  >({ workbench: 0, gallery: 0 });

  const telemetryLog = telemetryState.entries;
  const focusedItem = WIDGET_GALLERY_BY_NAME[focusedWidget];
  const focusedFamily = FAMILY_META_BY_ID[focusedItem.family];
  const baseAssessmentId = WIDGET_SAMPLE_PROPS.LessonAssessmentCard.assessmentId;
  const workbenchAssessmentId = `${baseAssessmentId}::workbench`;
  const galleryAssessmentId = `${baseAssessmentId}::gallery`;
  const workbenchAssessmentResult = assessmentResults[workbenchAssessmentId];
  const galleryAssessmentResult = assessmentResults[galleryAssessmentId];
  const hasWorkbenchGradedAssessment = workbenchAssessmentResult !== undefined;
  const presetPanelId = `${idBase}-preset-panel`;
  const familyPanelId = `${idBase}-family-panel`;

  const appendTelemetry = useCallback((entry: Omit<TelemetryEntry, "id" | "timestamp">) => {
    const timestamp = nowTimeLabel();
    setTelemetryState((prev) => ({
      nextId: prev.nextId + 1,
      entries: [
        { ...entry, id: prev.nextId, timestamp },
        ...prev.entries,
      ].slice(0, 8),
    }));
  }, []);

  const resetAssessment = useCallback(
    (scope: AssessmentScope) => {
      const targetId =
        scope === "workbench" ? workbenchAssessmentId : galleryAssessmentId;
      setAssessmentResults((prev) => {
        if (!(targetId in prev)) return prev;
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      setAssessmentNonces((prev) => ({
        ...prev,
        [scope]: prev[scope] + 1,
      }));
    },
    [galleryAssessmentId, workbenchAssessmentId],
  );

  const resetWorkbenchAssessment = useCallback(() => {
    resetAssessment("workbench");
  }, [resetAssessment]);

  const resetGalleryAssessment = useCallback(() => {
    resetAssessment("gallery");
  }, [resetAssessment]);

  const handleScopedWidgetAction = useCallback(
    (
      scope: AssessmentScope,
      name: ActionName,
      context: Record<string, unknown>,
    ) => {
      if (name === "submit_lesson_assessment") {
        const submittedAnswers = parseSubmittedAnswers(context.answers);
        const targetId =
          typeof context.assessmentId === "string"
            ? context.assessmentId
            : scope === "workbench"
              ? workbenchAssessmentId
              : galleryAssessmentId;
        const graded: AssessmentResult = {
          ...gradeSampleAssessment(submittedAnswers),
          assessment_id: targetId,
        };
        setAssessmentResults((prev) => ({ ...prev, [targetId]: graded }));
        const formatted = buildMockTutorReaction(name, context, graded);
        appendTelemetry({
          actionName: name,
          widgetLabel: formatted.widgetLabel,
          summary: formatted.summary,
          chips: [
            { label: "score", value: `${Math.round(graded.score * 100)}%` },
            {
              label: "correct",
              value: `${graded.correct_count}/${graded.total_count}`,
            },
            { label: "status", value: graded.passed ? "passed" : "review" },
          ],
          tutorReaction: formatted.tutorReaction,
        });
        return;
      }

      if (name === "start_lesson_assessment") {
        resetAssessment(scope);
        const formatted = buildMockTutorReaction(name, context);
        appendTelemetry({
          actionName: name,
          widgetLabel: formatted.widgetLabel,
          summary: formatted.summary,
          chips: extractPayloadChips(context),
          tutorReaction: formatted.tutorReaction,
        });
        return;
      }

      const formatted = buildMockTutorReaction(name, context);
      appendTelemetry({
        actionName: name,
        widgetLabel: formatted.widgetLabel,
        summary: formatted.summary,
        chips: extractPayloadChips(context),
        tutorReaction: formatted.tutorReaction,
      });
    },
    [appendTelemetry, galleryAssessmentId, resetAssessment, workbenchAssessmentId],
  );

  const handleWorkbenchAction = useCallback<WidgetActionHandler>(
    (name, context) => handleScopedWidgetAction("workbench", name, context),
    [handleScopedWidgetAction],
  );

  const handleGalleryAction = useCallback<WidgetActionHandler>(
    (name, context) => handleScopedWidgetAction("gallery", name, context),
    [handleScopedWidgetAction],
  );

  const handleContinueNextLesson = useCallback(() => {
    appendTelemetry({
      actionName: "continue_next_lesson",
      widgetLabel: "LessonAssessmentCard",
      summary: "Triggered Continue to Next Lesson after passing Mastery Test.",
      chips: [
        { label: "lessonId", value: WIDGET_SAMPLE_PROPS.LessonAssessmentCard.lessonId },
        { label: "unlock", value: "next_lesson" },
      ],
      tutorReaction:
        "In Lesson Studio, passing unlocks the next lesson sequentially and updates your WorkOS + Postgres journey bar automatically.",
    });
  }, [appendTelemetry]);

  const workbenchWidgetContext = useMemo<LessonWidgetContextValue>(
    () => ({
      lessonId: focusedItem.sampleLessonId,
      stepId: focusedItem.sampleStepId,
      assessmentResults: workbenchAssessmentResult
        ? { [workbenchAssessmentId]: workbenchAssessmentResult }
        : undefined,
      onContinue: handleContinueNextLesson,
    }),
    [
      focusedItem.sampleLessonId,
      focusedItem.sampleStepId,
      handleContinueNextLesson,
      workbenchAssessmentId,
      workbenchAssessmentResult,
    ],
  );

  const filteredItems = useMemo<readonly WidgetGalleryItem[]>(() => {
    const query = searchQuery.trim().toLowerCase();
    return WIDGET_GALLERY_ITEMS.filter((item) => {
      if (activeFamily !== "all" && item.family !== activeFamily) return false;
      if (!query) return true;
      const familyMeta = FAMILY_META_BY_ID[item.family];
      const searchable = [
        item.name,
        item.displayName,
        item.tagline,
        item.whatYouLearn,
        item.sampleCourseCode,
        item.sampleLessonTitle,
        familyMeta.label,
        ...item.keywords,
      ]
        .join(" ")
        .toLowerCase();
      return searchable.includes(query);
    });
  }, [activeFamily, searchQuery]);

  const focusInWorkbench = useCallback((name: WidgetName) => {
    setFocusedWidget(name);
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    workbenchRef.current?.scrollIntoView?.({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  }, []);

  const handlePresetTabKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      const nextIndex = getNextTabIndex(
        event.key,
        currentIndex,
        CALCULATOR_PRESET_LIST.length,
      );
      if (nextIndex === null) return;
      event.preventDefault();
      const nextPreset = CALCULATOR_PRESET_LIST[nextIndex];
      if (!nextPreset) return;
      setActivePreset(nextPreset.preset);
      presetTabRefs.current[nextIndex]?.focus();
    },
    [],
  );

  const handleFamilyTabKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      const nextIndex = getNextTabIndex(
        event.key,
        currentIndex,
        FAMILY_FILTER_OPTIONS.length,
      );
      if (nextIndex === null) return;
      event.preventDefault();
      const nextFamily = FAMILY_FILTER_OPTIONS[nextIndex];
      if (!nextFamily) return;
      setActiveFamily(nextFamily);
      familyTabRefs.current[nextIndex]?.focus();
    },
    [],
  );

  const latestEvent = telemetryLog[0] ?? null;

  return (
    <>
      {/* ── PANE 1: INTERACTIVE FEATURED WORKBENCH ─────────────────────── */}
      <section
        ref={workbenchRef}
        aria-label="Featured widget workbench"
        data-testid="widget-workbench"
        className="rex-pane scroll-mt-[72px] px-[var(--pane-inset)] py-[clamp(2rem,4vw,3.5rem)]"
      >
        <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6">
          {/* Workbench Top Header */}
          <div className="flex flex-col justify-between gap-4 border-b border-[var(--rule)] pb-5 lg:flex-row lg:items-end">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--ink-2)]">
                  <Sparkles className="size-3" aria-hidden="true" />
                  Interactive Workbench
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 font-mono text-[11px] text-[var(--muted)]">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: FAMILY_ACCENT_VAR[focusedItem.family] }}
                    aria-hidden="true"
                  />
                  {focusedFamily.label}
                </span>
                <span className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  {focusedItem.usageLabel}
                </span>
              </div>
              <h2 className="mt-3 font-display text-[clamp(1.65rem,3vw,2.35rem)] font-semibold leading-[1.1] tracking-[-0.03em] text-[var(--ink)]">
                {focusedItem.displayName}
              </h2>
              <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--ink-2)]">
                {focusedItem.tagline}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {focusedWidget === "LessonAssessmentCard" &&
              hasWorkbenchGradedAssessment ? (
                <button
                  type="button"
                  onClick={resetWorkbenchAssessment}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper)] px-3.5 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--fill-soft-hover)]"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Reset test
                </button>
              ) : null}
              <Link
                href={focusedItem.sampleLessonHref}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--fill)] px-4 text-[13px] font-medium text-[var(--on-fill)] transition-colors hover:bg-[var(--fill-hover)]"
              >
                Open in Lesson Studio
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Grouped 17-Widget Selector Rail */}
          <div
            aria-label="Select a widget to inspect"
            className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5"
          >
            {WIDGET_FAMILIES.map((family) => {
              const members = getFamilyWidgets(family.id);
              return (
                <div
                  key={family.id}
                  className="flex flex-col gap-1.5 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: FAMILY_ACCENT_VAR[family.id] }}
                        aria-hidden="true"
                      />
                      {family.shortLabel}
                    </span>
                    <span className="font-mono text-[10.5px] tabular-nums text-[var(--muted)]">
                      {members.length}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {members.map((member) => {
                      const active = member.name === focusedWidget;
                      return (
                        <button
                          key={member.name}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setFocusedWidget(member.name)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12.5px] leading-snug transition-colors",
                            active
                              ? "bg-[var(--fill)] font-semibold text-[var(--on-fill)]"
                              : "text-[var(--ink-2)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
                          )}
                        >
                          <span className="min-w-0 truncate">{member.displayName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 9-Preset Switcher when ValuationCalculator is focused */}
          {focusedWidget === "ValuationCalculator" ? (
            <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                    {CALCULATOR_PRESET_LIST.length} Live Calculator Presets
                  </span>
                  <span className="font-mono text-[11px] text-[var(--ink-2)]">
                    · {CALCULATOR_PRESET_SAMPLES[activePreset].courseCode}
                  </span>
                </div>
                <p className="text-[12.5px] text-[var(--muted)]">
                  {CALCULATOR_PRESET_SAMPLES[activePreset].tagline}
                </p>
              </div>
              <div
                role="tablist"
                aria-label="Calculator presets"
                className="flex flex-wrap gap-1.5"
              >
                {CALCULATOR_PRESET_LIST.map((presetMeta, index) => {
                  const selected = presetMeta.preset === activePreset;
                  return (
                    <button
                      key={presetMeta.preset}
                      ref={(node) => {
                        presetTabRefs.current[index] = node;
                      }}
                      id={`${idBase}-preset-tab-${presetMeta.preset}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls={presetPanelId}
                      tabIndex={selected ? 0 : -1}
                      data-testid={`preset-tab-${presetMeta.preset}`}
                      onClick={() => setActivePreset(presetMeta.preset)}
                      onKeyDown={(event) => handlePresetTabKeyDown(event, index)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[12px] font-medium transition-colors",
                        selected
                          ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                          : "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--ink-2)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
                      )}
                    >
                      <span>{presetMeta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Full-Stage Live Widget Container (@container enables @md/@lg widget breakpoints) */}
          <div
            id={focusedWidget === "ValuationCalculator" ? presetPanelId : undefined}
            role={focusedWidget === "ValuationCalculator" ? "tabpanel" : undefined}
            aria-labelledby={
              focusedWidget === "ValuationCalculator"
                ? `${idBase}-preset-tab-${activePreset}`
                : undefined
            }
            className="@container rounded-[14px] border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-6 shadow-[0_2px_12px_-4px_rgba(24,29,22,0.08)]"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-[6px] border border-[var(--rule)] bg-[var(--fill-soft)] px-2 py-0.5 font-mono text-[12px] font-medium text-[var(--ink)]">
                  {focusedItem.name}
                </code>
                <span className="font-mono text-[11.5px] text-[var(--muted)]">
                  {focusedItem.sampleCourseCode} · {focusedItem.sampleLessonTitle}
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--positive)]">
                <span
                  className="size-1.5 rounded-full bg-[var(--positive)]"
                  aria-hidden="true"
                />
                Live client-side component
              </span>
            </div>

            <LessonWidgetProvider value={workbenchWidgetContext}>
              <LiveWidgetRenderer
                name={focusedWidget}
                onAction={handleWorkbenchAction}
                calculatorPreset={activePreset}
                assessmentId={
                  focusedWidget === "LessonAssessmentCard"
                    ? workbenchAssessmentId
                    : undefined
                }
                assessmentNonce={assessmentNonces.workbench}
                instanceKey="workbench"
              />
            </LessonWidgetProvider>

            {/* Pedagogical context strip */}
            <dl className="mt-5 grid grid-cols-1 gap-3 border-t border-[var(--rule)] pt-4 md:grid-cols-2">
              <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5">
                <dt className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                  What you learn
                </dt>
                <dd className="mt-1 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
                  {focusedItem.whatYouLearn}
                </dd>
              </div>
              <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5">
                <dt className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                  When the tutor mounts it
                </dt>
                <dd className="mt-1 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
                  {focusedItem.whenTutorMountsIt}
                </dd>
              </div>
            </dl>
          </div>

          {/* Live Mock Tutor Telemetry Strip */}
          <aside
            aria-label="Live tutor telemetry strip"
            data-testid="mock-tutor-telemetry"
            className="flex flex-col gap-3 rounded-[14px] border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--ink)]">
                  <Activity className="size-3.5 text-[var(--blue)]" aria-hidden="true" />
                  Live Tutor Telemetry Strip
                </span>
                <span className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  {telemetryLog.length} event{telemetryLog.length === 1 ? "" : "s"} captured
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={telemetryLog.length === 0}
                  onClick={() =>
                    setTelemetryState((prev) => ({ ...prev, entries: [] }))
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-3 font-mono text-[11.5px] font-medium text-[var(--ink-2)] transition-colors hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Trash2 className="size-3" aria-hidden="true" />
                  Clear log
                </button>
                <Link
                  href={focusedItem.sampleLessonHref}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 font-mono text-[11.5px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)]"
                >
                  Open in Lesson Studio →
                </Link>
              </div>
            </div>

            {latestEvent ? (
              <div aria-live="polite" className="flex flex-col gap-3">
                {/* Latest event spotlight */}
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                  <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--rule)] bg-[var(--pane)] p-3.5 lg:col-span-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded-[5px] border border-[var(--blue)]/30 bg-[var(--blue-wash)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--blue)]">
                        {latestEvent.actionName}
                      </code>
                      <span className="font-mono text-[11.5px] font-medium text-[var(--ink)]">
                        {latestEvent.widgetLabel}
                      </span>
                      <span className="ml-auto font-mono text-[11px] tabular-nums text-[var(--muted)]">
                        #{latestEvent.id} · {latestEvent.timestamp}
                      </span>
                    </div>
                    <p
                      data-testid="mock-tutor-summary"
                      className="text-[13.5px] font-medium leading-snug text-[var(--ink)]"
                    >
                      {latestEvent.summary}
                    </p>
                    {latestEvent.chips.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {latestEvent.chips.map((chip, idx) => (
                          <span
                            key={`${idx}-${chip.label}-${chip.value}`}
                            data-testid="telemetry-chip"
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-2)]"
                          >
                            <span className="text-[var(--muted)]">{chip.label}:</span>
                            <span className="font-semibold tabular-nums text-[var(--ink)]">
                              {chip.value}
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {/* Mock Studio Tutor Reaction Bubble */}
                  <div
                    data-testid="mock-tutor-reaction"
                    className="flex flex-col justify-between gap-2 rounded-[10px] border border-fin-cash-border bg-fin-cash-bg/60 p-3.5 lg:col-span-6"
                  >
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fin-cash-ink">
                        <Sparkles className="size-3" aria-hidden="true" />
                        Mock Studio Tutor Reaction
                      </span>
                    </div>
                    <p className="text-[13.5px] leading-relaxed text-[var(--ink)]">
                      {latestEvent.tutorReaction}
                    </p>
                    <p className="font-mono text-[10.5px] text-[var(--muted)]">
                      Wired via LessonWidgetProvider · zero backend calls on /widgets
                    </p>
                  </div>
                </div>

                {/* Prior captured events */}
                {telemetryLog.length > 1 ? (
                  <ol
                    aria-label="Previous captured widget actions"
                    className="flex flex-col divide-y divide-[var(--rule)] rounded-[10px] border border-[var(--rule)] bg-[var(--pane)] px-3.5"
                  >
                    {telemetryLog.slice(1, 5).map((entry) => (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[12.5px]"
                      >
                        <code className="font-mono text-[11px] text-[var(--blue)]">
                          {entry.actionName}
                        </code>
                        <span className="font-mono text-[11px] text-[var(--muted)]">
                          {entry.widgetLabel}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[var(--ink-2)]">
                          {entry.summary}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            ) : (
              <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
                Drag any slider, click a concept node, test a quiz option, inspect a source chunk,
                or submit the Mastery Test below — every A2UI action streams here with its
                structured payload and a live mock tutor reaction.
              </p>
            )}
          </aside>
        </div>
      </section>

      {/* ── PANE 2: ALL-17 LIVE FILTERABLE GALLERY GRID ────────────────── */}
      <section
        aria-label={`All ${WIDGET_GALLERY_ITEMS.length} live widgets`}
        data-testid="widget-gallery"
        className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,4rem)]"
      >
        <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6">
          {/* Header + Filter Controls */}
          <div className="flex flex-col gap-5 border-b border-[var(--rule)] pb-6">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                  Complete A2UI v1.0 Catalog
                </p>
                <h2 className="mt-1.5 font-display text-[clamp(1.65rem,3vw,2.4rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)]">
                  All {WIDGET_GALLERY_ITEMS.length} live widgets, interactive right here.
                </h2>
              </div>
              <p
                aria-live="polite"
                className="font-mono text-[12px] tabular-nums text-[var(--muted)]"
              >
                Showing{" "}
                <span className="font-semibold text-[var(--ink)]">
                  {filteredItems.length}
                </span>{" "}
                of {WIDGET_GALLERY_ITEMS.length} widgets
              </p>
            </div>

            {/* Family Filter Tabs + Search Input */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="Filter widgets by family"
                className="flex flex-wrap gap-1.5"
              >
                <button
                  ref={(node) => {
                    familyTabRefs.current[0] = node;
                  }}
                  id={`${idBase}-family-tab-all`}
                  type="button"
                  role="tab"
                  aria-selected={activeFamily === "all"}
                  aria-controls={familyPanelId}
                  tabIndex={activeFamily === "all" ? 0 : -1}
                  onClick={() => setActiveFamily("all")}
                  onKeyDown={(event) => handleFamilyTabKeyDown(event, 0)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                    activeFamily === "all"
                      ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                      : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
                  )}
                >
                  All {WIDGET_GALLERY_ITEMS.length}
                </button>
                {WIDGET_FAMILIES.map((family, familyIdx) => {
                  const tabIdx = familyIdx + 1;
                  const count = getFamilyWidgets(family.id).length;
                  const selected = activeFamily === family.id;
                  return (
                    <button
                      key={family.id}
                      ref={(node) => {
                        familyTabRefs.current[tabIdx] = node;
                      }}
                      id={`${idBase}-family-tab-${family.id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls={familyPanelId}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveFamily(family.id)}
                      onKeyDown={(event) => handleFamilyTabKeyDown(event, tabIdx)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                        selected
                          ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                          : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
                      )}
                    >
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: selected
                            ? "currentColor"
                            : FAMILY_ACCENT_VAR[family.id],
                        }}
                        aria-hidden="true"
                      />
                      <span>
                        {family.label} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full lg:w-72">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--muted)]"
                  aria-hidden="true"
                />
                <input
                  id={`${idBase}-widget-search`}
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  aria-label="Filter widgets"
                  placeholder="Search WACC, SlideDeck, beta…"
                  className="h-9 w-full rounded-full border border-[var(--line)] bg-[var(--paper)] pl-9 pr-8 text-[13.5px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--ink)] focus-visible:ring-2 focus-visible:ring-[var(--ink)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--paper)]"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear widget search"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Live Widget Cards Grid */}
          <div
            id={familyPanelId}
            role="tabpanel"
            aria-labelledby={`${idBase}-family-tab-${activeFamily}`}
          >
            {filteredItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-[14px] border border-dashed border-[var(--line)] bg-[var(--paper)] px-6 py-12 text-center">
                <p className="font-display text-[18px] font-semibold text-[var(--ink)]">
                  No widgets match &ldquo;{searchQuery}&rdquo;
                </p>
                <p className="text-[14px] text-[var(--muted)]">
                  Try searching for WACC, SlideDeck, Mastery Test, Life Cycle, or reset your
                  filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveFamily("all");
                    setSearchQuery("");
                  }}
                  className="inline-flex h-9 items-center rounded-full bg-[var(--fill)] px-4 text-[13px] font-medium text-[var(--on-fill)] transition-colors hover:bg-[var(--fill-hover)]"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {filteredItems.map((item) => (
                  <GalleryWidgetCard
                    key={item.name}
                    item={item}
                    isFocused={item.name === focusedWidget}
                    galleryAssessmentId={galleryAssessmentId}
                    galleryAssessmentResult={
                      item.name === "LessonAssessmentCard"
                        ? galleryAssessmentResult
                        : undefined
                    }
                    galleryAssessmentNonce={assessmentNonces.gallery}
                    onAction={handleGalleryAction}
                    onContinue={handleContinueNextLesson}
                    onFocusInWorkbench={focusInWorkbench}
                    onResetGalleryAssessment={resetGalleryAssessment}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── PANE 3: HONEST ARCHITECTURE & BOUNDARIES STRIP ─────────────── */}
      <section
        aria-label="How A2UI widgets stay grounded and honest"
        className="rex-pane px-[var(--pane-inset)] py-[clamp(2rem,4vw,3.5rem)]"
      >
        <div className="mx-auto grid w-full max-w-[1240px] grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-6">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--positive)]">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              What these {WIDGET_GALLERY_ITEMS.length} labs actually are
            </div>
            <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em] text-[var(--ink)]">
              Deterministic finance models wired to a grounded 7-class curriculum.
            </h2>
            <ul className="flex flex-col gap-2 text-[14px] leading-relaxed text-[var(--ink-2)]">
              <li>
                Every formula runs in pure TypeScript and pure SVG — zero LLM mental math, zero
                third-party chart bloat, and full WCAG AA contrast in light and dark themes.
              </li>
              <li>
                Powered in Lesson Studio by Pydantic AI 2.80 with GroundingGuardrailCapability
                (keeping citations in the dedicated sources surface), AdaptiveConfusionCapability
                (swapping dense labs for beginner visual maps when you signal confusion), and
                PedagogyHooksCapability (tailoring lesson-step instructions and safe Logfire
                telemetry spans).
              </li>
              <li>
                Backed by 10,503 grounded Damodaran chunks, 2,772 indexed slide PNGs, 559 real
                post-class exam items, and WorkOS + Postgres progress sync (with Unlock All when
                you want to jump ahead).
              </li>
            </ul>
          </div>

          <div className="flex flex-col gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-6">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
              <XCircle className="size-4" aria-hidden="true" />
              What Diversified is intentionally not
            </div>
            <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em] text-[var(--ink)]">
              Built for durable financial intuition — never black-box shortcuts.
            </h2>
            <ul className="flex flex-col gap-2 text-[14px] leading-relaxed text-[var(--ink-2)]">
              <li>
                Not investment advice or stock picks — every scenario teaches valuation first
                principles rather than telling you what ticker to buy.
              </li>
              <li>
                Not a hallucinating generic chatbot — every tutor claim traces to Prof. Damodaran&apos;s
                public archive across 7 sequential classes from Accounting (ACC-101) to The
                Corporate Life Cycle (CLC-501).
              </li>
              <li>
                Not a passive video dump or disconnected formula lookup — every widget feeds your
                live manipulations straight back into the tutor conversation and graded Mastery
                Tests.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
