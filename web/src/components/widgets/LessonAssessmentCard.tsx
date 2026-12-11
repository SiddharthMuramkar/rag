import { useId, useState, type FormEvent } from "react";
import { ArrowRight, CircleCheck, CircleX, Lightbulb, RotateCcw, Target } from "lucide-react";
import type {
  AssessmentCardQuestion,
  AssessmentResult,
  LessonAssessmentCardProps,
  QuestionResult,
} from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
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
  const [values, setValues] = useState<Record<string, string>>({});
  const [hints, setHints] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);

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

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!complete || locked || !onAction) return;
    setSubmitted(true);
    onAction("submit_lesson_assessment", { lessonId, assessmentId, answers });
  };

  const set = (questionId: string, value: string) =>
    setValues((current) => ({ ...current, [questionId]: value }));

  const threshold = result?.pass_threshold ?? passThreshold;
  const thresholdPercent = formatNumber(threshold * 100, 0);
  const answeredCount = questions.filter((question) => statusOf(question) !== "open").length;

  return (
    <WidgetCard
      name="LessonAssessmentCard"
      accent={GUIDE.accent}
      howToRead={questions.length > 0 ? GUIDE.howToRead : undefined}
      heading={
        <WidgetHeading
          title={title}
          subtitle={
            questions.length > 0
              ? `${questions.length} question${questions.length === 1 ? "" : "s"} · pass at ${thresholdPercent}%`
              : "No questions available"
          }
        />
      }
      className="flex flex-col gap-4"
    >
      {questions.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">No questions are available for this check yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Question progress">
            {questions.map((question, index) => {
              const status = statusOf(question);
              return (
                <button
                  key={question.id}
                  type="button"
                  data-progress={status}
                  aria-label={`Question ${index + 1}: ${STATUS_LABEL[status]}`}
                  onClick={() =>
                    document.getElementById(`${idBase}-${question.id}-prompt`)?.scrollIntoView?.({ block: "nearest" })
                  }
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-full border font-mono text-[12px] font-semibold tabular-nums transition-colors duration-[140ms]",
                    status === "open" && "border-[var(--line)] bg-[var(--paper)] text-[var(--muted)]",
                    status === "answered" && ACCENT_CLASS.growth.pill,
                    status === "correct" && ACCENT_CLASS.cash.pill,
                    status === "missed" && ACCENT_CLASS.risk.pill,
                  )}
                >
                  {index + 1}
                </button>
              );
            })}
            <span className="ml-1 font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
              {answeredCount}/{questions.length} answered
            </span>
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

          <form className="flex flex-col gap-4" onSubmit={submit} aria-label={title}>
            {questions.map((question, index) => {
              const name = `${idBase}-${question.id}`;
              const value = shownValue(question);
              const item = resultFor(question.id);
              const hintText = question.hint.trim();
              const hintOpen = hints[question.id] === true;
              const hintId = `${name}-hint`;
              return (
                <fieldset
                  key={question.id}
                  disabled={locked}
                  data-question={statusOf(question)}
                  className="min-w-0 rounded-[10px] border border-[var(--rule)] p-3.5"
                >
                  <legend id={`${name}-legend`} className="sr-only">
                    {index + 1}. {question.prompt}
                  </legend>
                  <div className="flex min-w-0 flex-col gap-2.5">
                    <h4
                      id={`${name}-prompt`}
                      className="min-w-0 break-words text-[14.5px] font-semibold leading-snug text-[var(--ink)]"
                    >
                      {index + 1}. {question.prompt}
                    </h4>
                    {question.options.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        {question.options.map((option) => {
                          const chosen = value === option.id;
                          const isAnswer = item?.correct_option_id === option.id;
                          return (
                            <label
                              key={option.id}
                              data-option-state={
                                item ? (isAnswer ? "answer" : chosen ? "missed" : "other") : chosen ? "chosen" : "other"
                              }
                              className={cn(
                                "flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-[14px] transition-colors duration-[140ms] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--ink)]",
                                !item && !chosen && "border-[var(--line)] bg-[var(--paper)] hover:border-[var(--ink)]",
                                !item && chosen && ACCENT_CLASS.growth.pill,
                                item && isAnswer && ACCENT_CLASS.cash.pill,
                                item && chosen && !isAnswer && ACCENT_CLASS.risk.pill,
                                item && !isAnswer && !chosen && "border-[var(--rule)] text-[var(--muted)]",
                                locked && "cursor-default",
                              )}
                            >
                              <input
                                type="radio"
                                name={name}
                                value={option.id}
                                checked={chosen}
                                onChange={() => set(question.id, option.id)}
                                className="mt-1 shrink-0"
                                style={{ accentColor: finColor("growth") }}
                              />
                              <span className="min-w-0 break-words">
                                <span className="font-mono text-[12px] font-semibold">{option.label}.</span>{" "}
                                {option.text}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <label className="flex flex-wrap items-center gap-2 text-[14px]">
                        <span className="sr-only">Answer to question {index + 1}</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          value={value}
                          onChange={(event) => set(question.id, event.target.value)}
                          className="w-40 rounded-[8px] border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5 text-right font-mono tabular-nums"
                        />
                        {question.expectedUnit ? (
                          <span
                            data-unit=""
                            className={cn(
                              "rounded-full border px-2 py-0.5 font-mono text-[11.5px] font-semibold",
                              ACCENT_CLASS.growth.pill,
                            )}
                          >
                            {question.expectedUnit}
                          </span>
                        ) : null}
                      </label>
                    )}
                    {hintText ? (
                      <div className="flex flex-col gap-1.5">
                        <button
                          type="button"
                          aria-expanded={hintOpen}
                          aria-controls={hintOpen ? hintId : undefined}
                          onClick={() => setHints((current) => ({ ...current, [question.id]: !hintOpen }))}
                          className={buttonClass("secondary", "h-7 w-fit py-0.5 text-[12px]")}
                        >
                          <Lightbulb aria-hidden className="size-3.5" />
                          {hintOpen ? "Hide hint" : "Hint"}
                        </button>
                        {hintOpen ? (
                          <p
                            id={hintId}
                            className={cn(
                              "rounded-[10px] border px-3 py-2 text-[13px] leading-relaxed",
                              ACCENT_CLASS.debt.pill,
                            )}
                          >
                            {hintText}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {item ? <QuestionFeedback question={question} graded={item} /> : null}
                  </div>
                </fieldset>
              );
            })}
            {graded ? null : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className={buttonClass("primary")}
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
      className={cn("flex flex-col gap-3 rounded-[10px] border p-4 @md:flex-row @md:items-center", ACCENT_CLASS[accent].soft)}
    >
      <ScoreRing score={result.score} passThreshold={result.pass_threshold} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="font-display text-[18px] font-semibold leading-snug" style={{ color: finColor(accent, "ink") }}>
          {result.passed
            ? `Mastery reached: ${result.correct_count} of ${result.total_count} right (${percent}%).`
            : `Not yet: ${result.correct_count} of ${result.total_count} right (${percent}%). You need ${needed}% to pass.`}
        </p>
        {result.remediation_summary ? (
          <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{result.remediation_summary}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {steps.map((step) => (
            <button
              key={step.stepId}
              type="button"
              disabled={!onAction}
              onClick={() => onAction?.("remediate_concept", { lessonId, stepId: step.stepId })}
              className={buttonClass("secondary", "h-8 py-1 text-[12.5px]")}
            >
              <RotateCcw aria-hidden className="size-3.5" />
              Review weak concept{step.topic ? `: ${step.topic}` : ""}
            </button>
          ))}
          {!result.passed ? (
            <button
              type="button"
              disabled={!onAction}
              onClick={() => onAction?.("start_lesson_assessment", { lessonId })}
              className={buttonClass("secondary", "h-8 py-1 text-[12.5px]")}
            >
              Retake test
            </button>
          ) : null}
          {result.passed && onContinue ? (
            <button type="button" onClick={onContinue} className={buttonClass("primary", "h-8 py-1 text-[12.5px]")}>
              Continue to Next Lesson
              <ArrowRight aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
