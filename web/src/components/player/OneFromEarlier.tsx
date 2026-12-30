"use client";

// One question from an earlier lesson shown on Step 4 Wrap-up when the server picks a warmup.
// Kept in a separate chunk so useOtherStep (and its 163-lesson chunk map) never enters the initial lesson bundle.

import { useState } from "react";
import { PLAYER } from "@/copy/player";
import type { PictureRef, StepAnswer } from "@/generated/classroom";
import { bffPut } from "@/lib/bff";
import { classroomPath } from "@/lib/finishLesson";
import { Question } from "./Question";
import { useOtherStep } from "./useOtherStep";

export function OneFromEarlier({
  pick,
  onSay,
}: {
  pick: PictureRef;
  onSay: (words: string) => void;
}) {
  const other = useOtherStep(pick);
  const [answer, setAnswer] = useState<StepAnswer>();
  if (!other) return null;
  const { question } = other.step;
  const onAnswer = (choice: number) => {
    setAnswer((a) => ({
      choice,
      correct: question.choices[choice].correct ?? false,
      tries: (a?.tries ?? 0) + 1,
    }));
    void bffPut(`${classroomPath(pick.session_id)}/progress`, {
      answers: { [String(pick.step)]: choice },
    }).catch(() => undefined);
  };
  return (
    <div className="mt-6 space-y-2">
      <p className="text-[12.5px] font-medium text-[var(--muted)]">{PLAYER.warmup}</p>
      <Question question={question} answer={answer} onAnswer={onAnswer} onSay={onSay} />
    </div>
  );
}
