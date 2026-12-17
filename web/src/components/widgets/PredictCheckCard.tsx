"use client";

import { useId, useState } from "react";
import { Check, CircleCheck, CircleX, Eye, HandHelping, HelpCircle } from "lucide-react";
import type { PredictCheckCardProps, PredictOption } from "@/lib/a2ui/schemas";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  buttonClass,
  Chip,
  cn,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";

type Props = PredictCheckCardProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.PredictCheckCard;

/**
 * Unified active-check widget supporting three pedagogical modes:
 * - `predict`: commit to a guess or calculation before seeing the explanation (plus "Show me the answer")
 * - `warmup`: 2–3 quick recall items from earlier lessons at the start of Lesson 2+
 * - `diagnostic`: 1-click pinpointing when a learner clicks "I don't understand"
 */
export function PredictCheckCard({
  mode = "predict",
  title,
  prompt,
  scenario,
  inputKind,
  options = [],
  correctOptionId,
  expectedNumeric,
  tolerancePct = 2,
  expectedUnit = "",
  hint,
  revealExplanation,
  questions = [],
  sourceChunkId,
  onAction,
}: Props) {
  const idBase = useId();
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [numericDraft, setNumericDraft] = useState("");
  const [numericOutcome, setNumericOutcome] = useState<"correct" | "wrong" | null>(null);
  const [warmupAnswers, setWarmupAnswers] = useState<Record<string, string>>({});
  const [warmupSubmitted, setWarmupSubmitted] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [lastReport, setLastReport] = useState<InteractionReport | null>(null);

  const interaction = useWidgetInteraction(lastReport, onAction);

  const isNumeric = mode === "predict" && (inputKind === "numeric" || expectedNumeric !== undefined && expectedNumeric !== null);
  const parsedNumeric = Number(numericDraft.trim());
  const numericValid = numericDraft.trim() !== "" && Number.isFinite(parsedNumeric);

  const numericCorrect =
    isNumeric &&
    expectedNumeric !== null &&
    expectedNumeric !== undefined &&
    numericValid &&
    Math.abs(parsedNumeric - expectedNumeric) <=
      Math.max(0.5, Math.abs(expectedNumeric) * (tolerancePct / 100));

  const choiceLocked = mode === "predict" && !isNumeric && selectedOption !== null;
  const choiceCorrect =
    choiceLocked && correctOptionId !== null && correctOptionId !== undefined && selectedOption === correctOptionId;

  function pickPredictOption(opt: PredictOption) {
    if (mode === "diagnostic") {
      setSelectedOption(opt.id);
      const report: InteractionReport = {
        widget: "PredictCheckCard",
        interactionType: "confusion_diagnosis",
        summary: opt.text,
        inputs: {
          gap_kind: opt.gapKind ?? "example_gap",
          selected_option_id: opt.id,
          ...(opt.targetTerm ? { target_term: opt.targetTerm } : {}),
          ...(opt.targetPrereqStepId ? { target_prereq_step_id: opt.targetPrereqStepId } : {}),
        },
        outputs: { diagnosed: 1 },
      };
      setLastReport(report);
      interaction.share(report);
      return;
    }

    if (choiceLocked || revealed) return;
    setSelectedOption(opt.id);
    const isHit = correctOptionId ? opt.id === correctOptionId : true;
    const report: InteractionReport = {
      widget: "PredictCheckCard",
      interactionType: "predict_answer",
      summary: isHit
        ? `Guessed "${opt.text}" for "${title}" and got it right.`
        : `Guessed "${opt.text}" for "${title}" (not quite).`,
      inputs: {
        selected_option_id: opt.id,
        ...(opt.misconceptionTag && !isHit ? { misconception_tag: opt.misconceptionTag } : {}),
      },
      outputs: { is_correct: isHit ? 1 : 0 },
    };
    setLastReport(report);
    interaction.share(report);
  }

  function submitNumericPrediction() {
    if (!numericValid || expectedNumeric === null || expectedNumeric === undefined) return;
    setSelectedOption("numeric_submitted");
    setNumericOutcome(numericCorrect ? "correct" : "wrong");
    const report: InteractionReport = {
      widget: "PredictCheckCard",
      interactionType: "predict_answer",
      summary: numericCorrect
        ? `Predicted ${parsedNumeric}${expectedUnit} for "${title}" accurately.`
        : `Predicted ${parsedNumeric}${expectedUnit} for "${title}" (expected ${expectedNumeric}${expectedUnit}).`,
      inputs: { numeric_value: parsedNumeric },
      outputs: { is_correct: numericCorrect ? 1 : 0 },
    };
    setLastReport(report);
    interaction.share(report);
  }

  function handleWarmupSubmit() {
    if (questions.length === 0) return;
    setWarmupSubmitted(true);
    let hits = 0;
    const weakIds: string[] = [];
    for (const q of questions) {
      if (warmupAnswers[q.id] === q.correctOptionId) hits += 1;
      else weakIds.push(q.conceptId);
    }
    const report: InteractionReport = {
      widget: "PredictCheckCard",
      interactionType: "warmup_submit",
      summary: `Completed Lesson warm-up recall (${hits}/${questions.length} right).`,
      inputs: {
        answered_count: questions.length,
        ...(weakIds.length > 0 ? { weak_concept_ids: weakIds.join(",") } : {}),
      },
      outputs: { score: hits / questions.length, passed: 1 },
    };
    setLastReport(report);
    interaction.share(report);
  }

  function handleRevealAnswer() {
    setRevealed(true);
    if (isNumeric && expectedNumeric !== null && expectedNumeric !== undefined) {
      setNumericDraft(String(expectedNumeric));
      setNumericOutcome("correct");
      setSelectedOption("revealed");
    } else if (correctOptionId) {
      setSelectedOption(correctOptionId);
    }
    const report: InteractionReport = {
      widget: "PredictCheckCard",
      interactionType: "reveal_answer",
      summary: `Asked to see the answer for "${title}".`,
      inputs: { concept_id: questions[0]?.conceptId ?? title },
      outputs: { revealed: 1 },
    };
    setLastReport(report);
    interaction.share(report);
  }

  const hintId = `${idBase}-hint`;
  const numericId = `${idBase}-numeric`;
  const allWarmupPicked =
    questions.length > 0 && questions.every((q) => Boolean(warmupAnswers[q.id]));

  const eyebrowLabel =
    mode === "warmup"
      ? "Quick Warm-Up Recall"
      : mode === "diagnostic"
        ? "Find What Feels Fuzzy"
        : "Guess First";

  return (
    <WidgetCard
      name="PredictCheckCard"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={mode === "predict" ? GUIDE.experimentPrompt : undefined}
      chunkId={sourceChunkId}
      heading={
        <WidgetHeading
          id={`${idBase}-prompt`}
          title={title}
          subtitle={prompt}
          accent={GUIDE.accent}
          compact
          eyebrow={
            <Chip tone="accent" className="font-medium">
              {eyebrowLabel}
            </Chip>
          }
        />
      }
    >
      {scenario ? (
        <p className="rounded-[12px] border border-[var(--rule)] bg-[var(--wash)] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink)]">
          {scenario}
        </p>
      ) : null}

      {mode === "warmup" ? (
        <div className="flex flex-col gap-3">
          {questions.map((q) => {
            const picked = warmupAnswers[q.id];
            const isHit = warmupSubmitted && picked === q.correctOptionId;
            return (
              <div
                key={q.id}
                className="flex flex-col gap-2 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <Chip tone="neutral" className="font-medium">
                    {/^from\s+/i.test(q.sourceLessonLabel) ? q.sourceLessonLabel : `From ${q.sourceLessonLabel}`}
                  </Chip>
                </div>
                <p className="text-[13.5px] font-medium text-[var(--ink)]">{q.prompt}</p>
                <div role="group" aria-label={q.prompt} className="flex flex-col gap-1.5">
                  {q.options.map((opt) => {
                    const selected = picked === opt.id;
                    const showRight = warmupSubmitted && opt.id === q.correctOptionId;
                    const showWrong = warmupSubmitted && selected && opt.id !== q.correctOptionId;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={warmupSubmitted}
                        aria-pressed={selected}
                        onClick={() => setWarmupAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                        className={cn(
                          "fin-option-card flex items-start gap-2.5 px-3 py-2 text-left text-[13px]",
                          showRight && ACCENT_CLASS.cash.soft,
                          showWrong && ACCENT_CLASS.risk.soft,
                        )}
                      >
                        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-[6px] border border-[var(--line)] bg-[var(--paper)] font-mono text-[11px] font-semibold">
                          {opt.label}
                        </span>
                        <span className="min-w-0 flex-1 leading-relaxed text-[var(--ink)]">
                          {opt.text}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {warmupSubmitted ? (
                  <p
                    className={cn(
                      "rounded-[10px] border px-3 py-2 text-[12.5px] leading-relaxed text-[var(--ink)]",
                      isHit ? ACCENT_CLASS.cash.soft : ACCENT_CLASS.debt.soft,
                    )}
                  >
                    {q.explanation}
                  </p>
                ) : null}
              </div>
            );
          })}
          {!warmupSubmitted && questions.length > 0 ? (
            <div>
              <button
                type="button"
                disabled={!allWarmupPicked}
                onClick={handleWarmupSubmit}
                className={buttonClass("primary", "h-8 px-3 text-[12.5px]")}
              >
                <Check aria-hidden="true" className="size-3.5" />
                Submit warm-up & start lesson
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {mode === "diagnostic" ? (
        <div role="group" aria-labelledby={`${idBase}-prompt`} className="flex flex-col gap-2">
          {options.map((opt) => {
            const picked = selectedOption === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={picked}
                onClick={() => pickPredictOption(opt)}
                className={cn(
                  "fin-option-card flex items-start gap-3 px-3.5 py-2.5 text-left text-[13.5px] text-[var(--ink)]",
                  picked && ACCENT_CLASS.equity.soft,
                )}
              >
                <HelpCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--blue)]" />
                <span className="min-w-0 flex-1 leading-relaxed">{opt.text}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {mode === "predict" && !isNumeric && options.length > 0 ? (
        <div role="group" aria-labelledby={`${idBase}-prompt`} className="flex flex-col gap-2">
          {options.map((opt) => {
            const picked = selectedOption === opt.id;
            const showRight = (choiceLocked || revealed) && opt.id === correctOptionId;
            const showWrong = choiceLocked && picked && opt.id !== correctOptionId;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={choiceLocked || revealed}
                aria-pressed={picked}
                onClick={() => pickPredictOption(opt)}
                className={cn(
                  "fin-option-card flex items-start gap-3 px-3.5 py-2.5 text-left text-[13.5px] text-[var(--ink)]",
                  showRight && ACCENT_CLASS.cash.soft,
                  showWrong && ACCENT_CLASS.risk.soft,
                )}
              >
                <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-[6px] border border-[var(--line)] bg-[var(--paper)] font-mono text-[11px] font-semibold">
                  {opt.label}
                </span>
                <span className="min-w-0 flex-1 leading-relaxed text-[var(--ink)]">{opt.text}</span>
                {showRight ? (
                  <CircleCheck aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.cash.text)} />
                ) : showWrong ? (
                  <CircleX aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.risk.text)} />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {mode === "predict" && isNumeric ? (
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor={numericId} className="text-[12.5px] font-medium text-[var(--ink-2)]">
              Your prediction {expectedUnit ? `(${expectedUnit})` : ""}
            </label>
            <input
              id={numericId}
              type="number"
              step="any"
              value={numericDraft}
              onChange={(e) => {
                setNumericDraft(e.target.value);
                if (numericOutcome === "wrong") {
                  setNumericOutcome(null);
                }
              }}
              placeholder="Enter a number"
              className="w-40 rounded-[10px] border border-[var(--line)] bg-[var(--paper)] px-3 py-1.5 font-mono text-[14px] tabular-nums text-[var(--ink)]"
            />
          </div>
          <button
            type="button"
            disabled={!numericValid || revealed}
            onClick={submitNumericPrediction}
            className={buttonClass("primary", "h-9 px-3.5 text-[13px]")}
          >
            <Check aria-hidden="true" className="size-3.5" />
            Check prediction
          </button>
        </div>
      ) : null}

      {mode === "predict" && (selectedOption !== null || revealed) ? (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "rounded-[12px] border px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink)]",
            choiceCorrect || numericOutcome === "correct"
              ? ACCENT_CLASS.cash.soft
              : ACCENT_CLASS.equity.soft,
          )}
        >
          {numericOutcome === "wrong" && !revealed
            ? "Not quite yet — try another estimate, check the hint, or click Show me the answer."
            : revealExplanation ||
              (choiceCorrect || numericOutcome === "correct"
                ? "Nice work — your prediction matches."
                : "Compare your prediction with the explanation above.")}
        </div>
      ) : null}

      {mode === "predict" &&
      !revealed &&
      (isNumeric ? numericOutcome !== "correct" : selectedOption === null) ? (
        <div className="flex flex-wrap items-center gap-2">
          {hint ? (
            <button
              type="button"
              aria-expanded={hintOpen}
              aria-controls={hintOpen ? hintId : undefined}
              onClick={() => setHintOpen((o) => !o)}
              className={buttonClass("ghost", "h-8 px-2.5 text-[12.5px]")}
            >
              <HandHelping aria-hidden="true" className="size-3.5" />
              {hintOpen ? "Hide hint" : "Hint"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleRevealAnswer}
            className={buttonClass("secondary", "h-8 px-2.5 text-[12.5px]")}
          >
            <Eye aria-hidden="true" className="size-3.5" />
            Show me the answer
          </button>
        </div>
      ) : null}

      {hintOpen && hint ? (
        <p
          id={hintId}
          className={cn(
            "rounded-[12px] border px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink)]",
            ACCENT_CLASS.debt.soft,
          )}
        >
          {hint}
        </p>
      ) : null}

      <WidgetInteractionBar interaction={interaction} accent={GUIDE.accent} />
    </WidgetCard>
  );
}
