"use client";

// A step of a real lesson that anyone can try inside the hero glass showcase (or standalone):
// its interactive SceneView widget and instant-feedback check.
// Nothing is saved or sent to any server.

import { useState, type ReactNode } from "react";
import { Question } from "@/components/player/Question";
import { SceneView } from "@/components/scene/SceneView";
import type { StepAnswer } from "@/generated/classroom";
import type { Scene, StepQuestion } from "@/generated/lesson-steps";
import type { Positions } from "@/lib/scene/state";

export interface TryStepProps {
  scene: Scene;
  question: StepQuestion;
  /** Optional header or opening content rendered above the check card. */
  children?: ReactNode;
}

export function TryStep({ scene, question, children }: TryStepProps) {
  const [positions, setPositions] = useState<Positions>({});
  const [answer, setAnswer] = useState<StepAnswer>();
  const [spoken, say] = useState("");

  const onAnswer = (choice: number) =>
    setAnswer((last) => ({
      choice,
      correct: question.choices[choice].correct,
      tries: (last?.tries ?? 0) + 1,
    }));

  return (
    <>
      <div className="home-picture min-w-0 scroll-mt-[76px] min-[640px]:[&_.scene]:h-auto! min-[640px]:[&_.scene-canvas]:flex-none! min-[640px]:[&_.scene-canvas]:h-[300px]!">
        <SceneView scene={scene} positions={positions} onPositions={setPositions} />
      </div>

      <div className="flex min-w-0 flex-col [&_.pl-q]:border-t-0! [&_.pl-q]:p-4!">
        {children}
        <Question question={question} answer={answer} onAnswer={onAnswer} onSay={say} />
        <p className="sr-only" role="status">
          {spoken}
        </p>
      </div>
    </>
  );
}
