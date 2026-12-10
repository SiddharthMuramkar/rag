import { useId, useState, type FormEvent } from "react";
import type { LessonAssessmentCardProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { buttonClass, Chip, SourceChunkChips, WidgetCard, type WidgetActionHandler } from "./shared";
import { WidgetHeading } from "./ChartTable";

type Props = LessonAssessmentCardProps & { onAction?: WidgetActionHandler };

type Answer = { questionId: string; selectedOptionId: string } | { questionId: string; numericValue: number };

/**
 * The lesson's mastery test. It holds no answer key: submitting sends the answers to the server, which grades
 * them (submit_lesson_assessment). The full exam UI with its score ring comes in M6.
 */
export function LessonAssessmentCard({
  assessmentId,
  lessonId,
  title,
  passThreshold,
  questions,
  sourceChunkIds,
  onAction,
}: Props) {
  const idBase = useId();
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const answers: Answer[] = [];
  for (const question of questions) {
    const value = (values[question.id] ?? "").trim();
    if (question.options.length > 0) {
      if (value) answers.push({ questionId: question.id, selectedOptionId: value });
    } else if (value && Number.isFinite(Number(value))) {
      answers.push({ questionId: question.id, numericValue: Number(value) });
    }
  }
  const complete = questions.length > 0 && answers.length === questions.length;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!complete || submitted || !onAction) return;
    setSubmitted(true);
    onAction("submit_lesson_assessment", { lessonId, assessmentId, answers });
  };

  const set = (questionId: string, value: string) =>
    setValues((current) => ({ ...current, [questionId]: value }));

  return (
    <WidgetCard name="LessonAssessmentCard" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="accent" className="font-medium">
          Mastery test
        </Chip>
        <Chip title="Pass mark">Pass at {formatNumber(passThreshold * 100, 0)}%</Chip>
      </div>
      <WidgetHeading title={title} subtitle={`${questions.length} questions`} />
      <form className="flex flex-col gap-4" onSubmit={submit} aria-label={title}>
        {questions.map((question, index) => {
          const name = `${idBase}-${question.id}`;
          return (
            <fieldset key={question.id} className="flex flex-col gap-2" disabled={submitted}>
              <legend className="text-[14.5px] font-semibold text-[var(--ink)]">
                {index + 1}. {question.prompt}
              </legend>
              {question.options.length > 0 ? (
                question.options.map((option) => (
                  <label key={option.id} className="flex items-start gap-2 text-[14px]">
                    <input
                      type="radio"
                      name={name}
                      value={option.id}
                      checked={values[question.id] === option.id}
                      onChange={() => set(question.id, option.id)}
                    />
                    <span>
                      <span className="font-mono text-[12px] text-[var(--muted)]">{option.label}.</span>{" "}
                      {option.text}
                    </span>
                  </label>
                ))
              ) : (
                <label className="flex items-center gap-2 text-[14px]">
                  <span className="sr-only">Answer to question {index + 1}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={values[question.id] ?? ""}
                    onChange={(event) => set(question.id, event.target.value)}
                    className="w-40 rounded-[6px] border border-[var(--line)] bg-[var(--paper)] px-2 py-1 font-mono"
                  />
                  {question.expectedUnit ? <span>{question.expectedUnit}</span> : null}
                </label>
              )}
              {question.hint ? (
                <p className="text-[12.5px] text-[var(--muted)]">Hint: {question.hint}</p>
              ) : null}
            </fieldset>
          );
        })}
        <button
          type="submit"
          className={buttonClass("primary", "self-start")}
          disabled={!complete || submitted || !onAction}
        >
          {submitted ? "Submitted" : "Submit test"}
        </button>
      </form>
      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
