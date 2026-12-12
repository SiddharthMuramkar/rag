import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, ChevronDown, ChevronUp, CircleCheck, CircleX, Lightbulb, RotateCcw, Target } from "lucide-react";
import type {
  AssessmentCardQuestion,
  AssessmentResult,
  LessonAssessmentCardProps,
  QuestionResult,
} from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
import { useLessonWidget } from "@/components/studio/WidgetInteractionBar";
import { ScoreRing, scoreAccent } from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  buttonClass,
  cn,
  finColor,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";

type Props = LessonAssessmentCardProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.LessonAssessmentCard;

/** One answer as submit_lesson_assessment takes it: an option id or a finite number, never both. */
export type AssessmentAnswerInput =
  | { questionId: string; selectedOptionId: string }
  | { questionId: string; numericValue: number };

/** The answers given so far, in question order: options picked and numbers that parse. */
export function collectAnswers(
  questions: readonly AssessmentCardQuestion[],
  values: Readonly<Record<string, string>>,
): AssessmentAnswerInput[] {
  const answers: AssessmentAnswerInput[] = [];
  for (const question of questions) {
    const value = (values[question.id] ?? "").trim();
    if (!value) continue;
    if (question.options.length > 0) {
      answers.push({ questionId: question.id, selectedOptionId: value });
    } else if (Number.isFinite(Number(value))) {
      answers.push({ questionId: question.id, numericValue: Number(value) });
    }
  }
  return answers;
}

/** The concept steps to revisit after a test: the server's list, else the steps of the missed questions. */
export function remediationSteps(
  result: AssessmentResult,
  questions: readonly AssessmentCardQuestion[],
): { stepId: string; topic: string }[] {
  const missed = result.question_results.filter((item) => !item.correct);
  const fromQuestions = missed
    .map((item) => item.remediation_step_id ?? questions.find((q) => q.id === item.question_id)?.remediationStepId ?? "")
    .filter((stepId) => stepId !== "");
  const stepIds = [...new Set(result.remediation_step_ids.length ? result.remediation_step_ids : fromQuestions)];
  return stepIds.map((stepId) => ({
    stepId,
    topic: questions.find((question) => question.remediationStepId === stepId)?.topicLabel.trim() ?? "",
  }));
}

type QuestionStatus = "open" | "answered" | "correct" | "missed";

const DRAFT_PREFIX = "diversified:assessment-draft:";

function draftKey(lessonId: string, assessmentId: string): string {
  return `${DRAFT_PREFIX}${lessonId}:${assessmentId}`;
}

function readDraftAnswers(key: string): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function writeDraftAnswers(key: string, values: Record<string, string>): void {
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(values).length === 0) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(values));
    }
  } catch {
    // Ignore storage quota / private-mode errors.
  }
}

function clearDraftAnswers(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

/**
 * The lesson's mastery exam. It holds no answer key: "Submit Lesson Test" sends the answers
 * (submit_lesson_assessment) and the lesson studio passes the graded result back through the lesson context
 * (assessmentResults), which shows the score ring, per-question rationales, "Review weak concept"
 * (remediate_concept) and, on a pass, "Continue to Next Lesson →".
 */
export function LessonAssessmentCard({
  assessmentId,
  lessonId,
  title,
  passThreshold,
  questions,
  onAction,
}: Props) {
  const idBase = useId();
  const lesson = useLessonWidget();
  const result = lesson?.assessmentResults?.[assessmentId] ?? null;
  const storageKey = draftKey(lessonId, assessmentId);
  const [values, setValues] = useState<Record<string, string>>(() =>
    result ? {} : readDraftAnswers(storageKey),
  );
  const [pendingNegative, setPendingNegative] = useState<Record<string, boolean>>({});
  const [hints, setHints] = useState<Record<string, boolean>>({});
  const [collapsedCorrect, setCollapsedCorrect] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const lastGradedPassedRef = useRef<boolean | null>(result ? result.passed : null);

  const graded = result !== null;
  const locked = submitted || graded;
  const answers = collectAnswers(questions, values);
  const complete = questions.length > 0 && answers.length === questions.length;
  const resultFor = (questionId: string): QuestionResult | undefined =>
    result?.question_results.find((item) => item.question_id === questionId);

  // A graded test shows the answers it was graded on, also after a reload.
  const shownValue = (question: AssessmentCardQuestion): string => {
    const own = values[question.id];
    if (own !== undefined) return own;
    const item = resultFor(question.id);
    if (!item) return "";
    if (item.selected_option_id !== null) return item.selected_option_id;
    return item.numeric_value === null ? "" : String(item.numeric_value);
  };

  const statusOf = (question: AssessmentCardQuestion): QuestionStatus => {
    const item = resultFor(question.id);
    if (item) return item.correct ? "correct" : "missed";
    return shownValue(question).trim() ? "answered" : "open";
  };

  const threshold = result?.pass_threshold ?? passThreshold;
  const thresholdPercent = formatNumber(threshold * 100, 0);
  const answeredCount = questions.filter((question) => statusOf(question) !== "open").length;
  const correctIds = graded ? questions.filter((q) => resultFor(q.id)?.correct).map((q) => q.id) : [];
  const allCorrectCollapsed = correctIds.length > 0 && correctIds.every((id) => collapsedCorrect[id]);

  // Persist draft answers in sessionStorage while ungraded; clear once submitted or graded.
  useEffect(() => {
    if (graded || submitted) {
      clearDraftAnswers(storageKey);
      return;
    }
    writeDraftAnswers(storageKey, values);
  }, [storageKey, values, graded, submitted]);

  // Report mastery-test progress (answered / total) to LessonWidgetContext for Dynamic Island & status pills.
  const onQuizProgressRef = useRef(lesson?.onQuizProgress);
  useEffect(() => {
    onQuizProgressRef.current = lesson?.onQuizProgress;
  }, [lesson?.onQuizProgress]);

  useEffect(() => {
    onQuizProgressRef.current?.(answeredCount, questions.length);
  }, [answeredCount, questions.length]);

  // Fire haptic celebration or review warning when a graded result arrives.
  useEffect(() => {
    if (!result) {
      lastGradedPassedRef.current = null;
      return;
    }
    if (lastGradedPassedRef.current !== result.passed) {
      lastGradedPassedRef.current = result.passed;
      triggerHaptic(result.passed ? "mastery_celebration" : "warning");
    }
  }, [result]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!complete || locked || !onAction) return;
    triggerHaptic("selection", { force: true });
    clearDraftAnswers(storageKey);
    setSubmitted(true);
    onAction("submit_lesson_assessment", { lessonId, assessmentId, answers });
  };

  const set = (questionId: string, value: string, haptic = false) => {
    if (haptic) triggerHaptic("selection");
    setValues((current) => ({ ...current, [questionId]: value }));
  };

  const handleNumericChange = (questionId: string, raw: string) => {
    const normalized = raw.replace(/\u2212/g, "-");
    if (pendingNegative[questionId] && normalized.trim() !== "" && !normalized.trim().startsWith("-")) {
      setPendingNegative((current) => ({ ...current, [questionId]: false }));
      set(questionId, `-${normalized.trim()}`);
      return;
    }
    if (normalized.trim() !== "") {
      setPendingNegative((current) => (current[questionId] ? { ...current, [questionId]: false } : current));
    }
    set(questionId, normalized);
  };

  const toggleNumericSign = (questionId: string, currentValue: string) => {
    triggerHaptic("selection", { force: true });
    const trimmed = currentValue.trim().replace(/\u2212/g, "-");
    if (trimmed === "") {
      setPendingNegative((current) => ({ ...current, [questionId]: !current[questionId] }));
      return;
    }
    setPendingNegative((current) => (current[questionId] ? { ...current, [questionId]: false } : current));
    if (trimmed.startsWith("-")) {
      set(questionId, trimmed.slice(1));
    } else {
      set(questionId, `-${trimmed}`);
    }
  };

  return (
    <WidgetCard
      name="LessonAssessmentCard"
      accent={GUIDE.accent}
      howToRead={questions.length > 0 ? GUIDE.howToRead : undefined}
      heading={
        <WidgetHeading
          title={title}
          accent={GUIDE.accent}
          subtitle={
            questions.length > 0
              ? `${questions.length} question${questions.length === 1 ? "" : "s"} · pass at ${thresholdPercent}%`
              : "No questions available"
          }
        />
      }
    >
      {questions.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">No questions are available for this check yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className={cn(
                "flex items-center gap-2",
                questions.length > 6
                  ? "studio-scroll max-w-full snap-x overflow-x-auto overscroll-x-contain pb-1"
                  : "flex-wrap",
              )}
              role="group"
              aria-label="Question progress"
            >
              {questions.map((question, index) => {
                const status = statusOf(question);
                return (
                  <button
                    key={question.id}
                    type="button"
                    data-progress={status}
                    aria-label={`Question ${index + 1}: ${STATUS_LABEL[status]}`}
                    onClick={() => {
                      triggerHaptic("selection");
                      if (collapsedCorrect[question.id]) {
                        setCollapsedCorrect((current) => ({ ...current, [question.id]: false }));
                      }
                      document.getElementById(`${idBase}-${question.id}-prompt`)?.scrollIntoView?.({ block: "nearest" });
                    }}
                    className={cn(
                      "fin-pill-glass size-11 shrink-0 snap-center justify-center border font-mono text-[13px] font-semibold tabular-nums transition-colors duration-[140ms] @md:size-7 @md:text-[12px]",
                      status === "open" &&
                        "border-[var(--line)] bg-[var(--paper)] text-[var(--muted)] [@media(hover:hover)]:hover:border-[var(--line-strong)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                      status === "answered" && ACCENT_CLASS.growth.pill,
                      status === "correct" && ACCENT_CLASS.cash.pill,
                      status === "missed" && ACCENT_CLASS.risk.pill,
                    )}
                  >
                    {index + 1}
                  </button>
                );
              })}
              <span className="ml-1 shrink-0 font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
                {answeredCount}/{questions.length} answered
              </span>
            </div>
            {graded && correctIds.length > 0 && !result?.passed ? (
              <button
                type="button"
                aria-pressed={allCorrectCollapsed}
                onClick={() => {
                  triggerHaptic("selection");
                  setCollapsedCorrect(
                    Object.fromEntries(correctIds.map((id) => [id, !allCorrectCollapsed])),
                  );
                }}
                className={buttonClass("ghost", "min-h-[44px] h-auto px-3 py-2.5 text-[12.5px]")}
              >
                {allCorrectCollapsed ? (
                  <>
                    <ChevronDown aria-hidden className="size-3.5" />
                    Show passed ({correctIds.length})
                  </>
                ) : (
                  <>
                    <ChevronUp aria-hidden className="size-3.5" />
                    Collapse passed ({correctIds.length})
                  </>
                )}
              </button>
            ) : null}
          </div>

          {result ? (
            <ResultPanel
              result={result}
              questions={questions}
              lessonId={lessonId}
              onAction={onAction}
              onContinue={lesson?.onContinue}
            />
          ) : null}

          <form className="flex flex-col gap-3.5" onSubmit={submit} aria-label={title}>
            {questions.map((question, index) => {
              const name = `${idBase}-${question.id}`;
              const value = shownValue(question);
              const item = resultFor(question.id);
              const status = statusOf(question);
              const hintText = question.hint.trim();
              const hintOpen = hints[question.id] === true;
              const hintId = `${name}-hint`;
              const isCollapsed = item?.correct === true && collapsedCorrect[question.id] === true;
              const isNegative = value.trim().startsWith("-") || pendingNegative[question.id] === true;
              return (
                <div
                  key={question.id}
                  data-question={status}
                  className="fin-metric-tile flex min-w-0 flex-col gap-3 p-3.5 @md:p-4"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <h4
                      id={`${name}-prompt`}
                      className="scroll-mt-4 min-w-0 flex-1 break-words text-[14.5px] font-semibold leading-snug text-[var(--ink)]"
                    >
                      {index + 1}. {question.prompt}
                    </h4>
                    {item?.correct ? (
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        onClick={() => {
                          triggerHaptic("selection");
                          setCollapsedCorrect((current) => ({ ...current, [question.id]: !isCollapsed }));
                        }}
                        className={buttonClass("ghost", "min-h-[44px] h-auto shrink-0 px-3 py-2.5 text-[12px]")}
                      >
                        <CircleCheck aria-hidden className={cn("size-3.5", ACCENT_CLASS.cash.text)} />
                        {isCollapsed ? "Expand" : "Collapse"}
                      </button>
                    ) : null}
                  </div>
                  {isCollapsed ? null : (
                    <>
                      <fieldset disabled={locked} className="min-w-0 border-0 p-0">
                        <legend id={`${name}-legend`} className="sr-only">
                          {index + 1}. {question.prompt}
                        </legend>
                        {question.options.length > 0 ? (
                          <div className="flex flex-col gap-2.5">
                            {question.options.map((option) => {
                              const chosen = value === option.id;
                              const isAnswer = item?.correct_option_id === option.id;
                              const showCorrect = Boolean(item && isAnswer);
                              const showWrong = Boolean(item && chosen && !isAnswer);
                              const showSelected = !item && chosen;
                              return (
                                <label
                                  key={option.id}
                                  data-option-state={
                                    item ? (isAnswer ? "answer" : chosen ? "missed" : "other") : chosen ? "chosen" : "other"
                                  }
                                  className={cn(
                                    "fin-option-card relative flex min-h-[48px] items-start gap-3 px-3.5 py-3 text-[14px] text-[var(--ink)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ink)]",
                                    showSelected && "fin-option-card-selected",
                                    showCorrect && "fin-option-card-correct",
                                    showWrong && "fin-option-card-wrong",
                                    item && !isAnswer && !chosen && "border-[var(--rule)] text-[var(--muted)]",
                                    locked && "cursor-default",
                                  )}
                                >
                                  <input
                                    type="radio"
                                    name={name}
                                    value={option.id}
                                    checked={chosen}
                                    onChange={() => set(question.id, option.id, true)}
                                    className="absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
                                  />
                                  <span
                                    aria-hidden
                                    className={cn(
                                      "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-[6px] border font-mono text-[11px] font-semibold tabular-nums",
                                      showCorrect
                                        ? ACCENT_CLASS.cash.pill
                                        : showWrong
                                          ? ACCENT_CLASS.risk.pill
                                          : showSelected
                                            ? ACCENT_CLASS.equity.pill
                                            : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]",
                                    )}
                                  >
                                    {option.label}
                                  </span>
                                  <span className="min-w-0 flex-1 break-words leading-relaxed text-[var(--ink)]">
                                    <span className="sr-only">{option.label}. </span>
                                    {option.text}
                                  </span>
                                  {showCorrect ? (
                                    <CircleCheck aria-hidden className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.cash.text)} />
                                  ) : null}
                                  {showWrong ? (
                                    <CircleX aria-hidden className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.risk.text)} />
                                  ) : null}
                                </label>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={locked}
                              aria-label={`Toggle sign for question ${index + 1}`}
                              aria-pressed={isNegative}
                              onClick={() => toggleNumericSign(question.id, value)}
                              className="lg-btn-icon inline-flex size-11 shrink-0 items-center justify-center font-mono text-[15px] font-semibold disabled:opacity-45"
                            >
                              ±
                            </button>
                            <label className="lg-glass-input inline-flex min-h-[44px] w-full flex-1 items-center gap-1.5 px-3 py-1.5 text-[14px] @sm:w-fit @sm:flex-none">
                              <span className="sr-only">Answer to question {index + 1}</span>
                              {pendingNegative[question.id] && value.trim() === "" ? (
                                <span
                                  aria-hidden
                                  data-pending-sign=""
                                  className="font-mono text-[16px] font-semibold text-fin-risk-ink"
                                >
                                  −
                                </span>
                              ) : null}
                              <input
                                type="number"
                                inputMode="decimal"
                                enterKeyHint="done"
                                step="any"
                                value={value}
                                onChange={(event) => handleNumericChange(question.id, event.target.value)}
                                className="min-h-[40px] w-full min-w-[112px] @sm:w-36 bg-transparent text-right font-mono text-[16px] font-medium tabular-nums text-[var(--ink)] [@media(hover:hover)_and_(pointer:fine)]:text-[14.5px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              />
                              {question.expectedUnit ? (
                                <span
                                  data-unit=""
                                  className="fin-pill-glass shrink-0 border border-[var(--rule)] bg-[var(--wash)] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--muted)]"
                                >
                                  {question.expectedUnit}
                                </span>
                              ) : null}
                            </label>
                          </div>
                        )}
                      </fieldset>
                      {/* Hint stays outside the disabled fieldset so learners can review hints after grading. */}
                      {hintText ? (
                        <div className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            aria-expanded={hintOpen}
                            aria-controls={hintOpen ? hintId : undefined}
                            onClick={() => {
                              triggerHaptic("selection");
                              setHints((current) => ({ ...current, [question.id]: !hintOpen }));
                            }}
                            className={buttonClass("ghost", "min-h-[44px] h-auto w-fit px-3 py-2.5 text-[12.5px]")}
                          >
                            <Lightbulb aria-hidden className="size-3.5" />
                            {hintOpen ? "Hide hint" : "Hint"}
                          </button>
                          {hintOpen ? (
                            <p
                              id={hintId}
                              className={cn(
                                "rounded-[10px] border px-3 py-2 text-[13px] leading-relaxed text-[var(--ink)]",
                                ACCENT_CLASS.debt.soft,
                              )}
                            >
                              {hintText}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      {item ? <QuestionFeedback question={question} graded={item} /> : null}
                    </>
                  )}
                </div>
              );
            })}
            {graded ? null : (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  className={buttonClass("primary", "min-h-[44px] h-auto w-full @sm:w-fit py-2.5")}
                  disabled={!complete || locked || !onAction}
                >
                  <Target aria-hidden className="size-4" />
                  {submitted ? "Submitted" : "Submit Lesson Test"}
                </button>
                <span aria-live="polite" className="text-[12.5px] text-[var(--muted)]">
                  {submitted
                    ? "Grading your answers…"
                    : complete
                      ? "All questions answered."
                      : `Answer all ${questions.length} questions to submit.`}
                </span>
              </div>
            )}
          </form>
        </>
      )}
    </WidgetCard>
  );
}

const STATUS_LABEL: Record<QuestionStatus, string> = {
  open: "not answered",
  answered: "answered",
  correct: "correct",
  missed: "missed",
};

function QuestionFeedback({ question, graded }: { question: AssessmentCardQuestion; graded: QuestionResult }) {
  const answerOption = question.options.find((option) => option.id === graded.correct_option_id);
  return (
    <div
      data-feedback={graded.correct ? "correct" : "missed"}
      className={cn(
        "flex flex-col gap-1 rounded-[8px] border px-3 py-2 text-[13px] leading-relaxed",
        graded.correct ? ACCENT_CLASS.cash.soft : ACCENT_CLASS.risk.soft,
      )}
    >
      <p
        className="flex items-center gap-1.5 font-semibold"
        style={{ color: finColor(graded.correct ? "cash" : "risk", "ink") }}
      >
        {graded.correct ? <CircleCheck aria-hidden className="size-4" /> : <CircleX aria-hidden className="size-4" />}
        {graded.correct ? "Correct" : "Not quite"}
      </p>
      {!graded.correct && answerOption ? (
        <p className="text-[var(--ink)]">
          Answer: <span className="font-semibold">{answerOption.label}.</span> {answerOption.text}
        </p>
      ) : null}
      {!graded.correct && graded.expected_numeric !== null ? (
        <p className="text-[var(--ink)]">
          Expected: <span className="font-mono font-semibold">{formatNumber(graded.expected_numeric)}</span>
          {question.expectedUnit ? ` ${question.expectedUnit}` : ""}
        </p>
      ) : null}
      {graded.explanation ? <p className="text-[var(--ink-2)]">{graded.explanation}</p> : null}
    </div>
  );
}

function ResultPanel({
  result,
  questions,
  lessonId,
  onAction,
  onContinue,
}: {
  result: AssessmentResult;
  questions: readonly AssessmentCardQuestion[];
  lessonId: string;
  onAction?: WidgetActionHandler;
  onContinue?: () => void;
}) {
  const accent = scoreAccent(result.score, result.pass_threshold);
  const steps = result.passed ? [] : remediationSteps(result, questions);
  const percent = Math.round(result.score * 100);
  const needed = formatNumber(result.pass_threshold * 100, 0);
  return (
    <section
      aria-label="Test result"
      data-result={result.passed ? "passed" : "review"}
      className={cn(
        "lg-glass-card flex flex-col gap-4 rounded-[14px] border p-4 @md:flex-row @md:items-center",
        ACCENT_CLASS[accent].soft,
      )}
    >
      <ScoreRing score={result.score} passThreshold={result.pass_threshold} />
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <p className="font-display text-[18px] font-semibold leading-snug" style={{ color: finColor(accent, "ink") }}>
          {result.passed
            ? `Mastery reached: ${result.correct_count} of ${result.total_count} right (${percent}%).`
            : `Not yet: ${result.correct_count} of ${result.total_count} right (${percent}%). You need ${needed}% to pass.`}
        </p>
        {result.remediation_summary ? (
          <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{result.remediation_summary}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {steps.map((step, index) => (
            <button
              key={step.stepId}
              type="button"
              disabled={!onAction}
              onClick={() => {
                triggerHaptic("selection");
                onAction?.("remediate_concept", { lessonId, stepId: step.stepId });
              }}
              className={buttonClass(index === 0 ? "primary" : "secondary", "min-h-[44px] h-auto py-2.5 text-left text-[12.5px]")}
            >
              <RotateCcw aria-hidden className="size-3.5 shrink-0" />
              Review weak concept{step.topic ? `: ${step.topic}` : ""}
            </button>
          ))}
          {!result.passed ? (
            <button
              type="button"
              disabled={!onAction}
              onClick={() => {
                triggerHaptic("selection");
                onAction?.("start_lesson_assessment", { lessonId });
              }}
              className={buttonClass(steps.length === 0 ? "primary" : "secondary", "min-h-[44px] h-auto py-2.5 text-[12.5px]")}
            >
              Retake test
            </button>
          ) : null}
          {result.passed && onContinue ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                onContinue();
              }}
              className={buttonClass("primary", "min-h-[44px] h-auto w-full @sm:w-fit py-2.5 text-[12.5px]")}
            >
              Continue to Next Lesson
              <ArrowRight aria-hidden className="size-3.5 shrink-0" />
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
