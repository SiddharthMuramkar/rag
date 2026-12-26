"use client";

// A step of a real lesson that anyone can try inside the hero glass showcase (or standalone):
// its interactive SceneView picture, optional Prof. Damodaran clip, and instant-feedback check.
// Nothing is saved or sent to any server.

import { useRef, useState, type ReactNode } from "react";
import { ClipButton, ClipFrame } from "@/components/player/Clip";
import { Question } from "@/components/player/Question";
import { bringIntoView } from "@/components/player/useRoomPage";
import { SceneView } from "@/components/scene/SceneView";
import type { StepAnswer } from "@/generated/classroom";
import type { Scene, StepClip, StepQuestion } from "@/generated/lesson-steps";
import type { Positions } from "@/lib/scene/state";

export interface TryStepProps {
  scene: Scene;
  question: StepQuestion;
  clip?: StepClip | null;
  /** Optional header or opening content rendered above the clip and check card. */
  children?: ReactNode;
}

export function TryStep({ scene, question, clip, children }: TryStepProps) {
  const [positions, setPositions] = useState<Positions>({});
  const [answer, setAnswer] = useState<StepAnswer>();
  const [playing, setPlaying] = useState(false);
  const [spoken, say] = useState("");
  const picture = useRef<HTMLDivElement>(null);

  const play = () => {
    setPlaying(true);
    // The clip replaces the picture, which on phones sits above the clip button.
    bringIntoView(picture.current, "nearest");
  };

  const onAnswer = (choice: number) =>
    setAnswer((last) => ({
      choice,
      correct: question.choices[choice].correct,
      tries: (last?.tries ?? 0) + 1,
    }));

  return (
    <>
      <div
        ref={picture}
        className="home-picture min-w-0 scroll-mt-[76px] min-[640px]:[&_.scene]:h-auto! min-[640px]:[&_.scene-canvas]:flex-none! min-[640px]:[&_.scene-canvas]:h-[300px]! [&_.pl-video]:h-auto! [&_.pl-video]:aspect-[16/11]!"
      >
        {playing && clip ? (
          <ClipFrame clip={clip} onClose={() => setPlaying(false)} />
        ) : (
          <SceneView scene={scene} positions={positions} onPositions={setPositions} />
        )}
      </div>

      <div className="flex min-w-0 flex-col [&_.pl-q]:border-t-0! [&_.pl-q]:p-4!">
        {children}
        {clip ? (
          <div className="home-clip mt-3 [&>button]:mt-0">
            <ClipButton clip={clip} onOpen={play} />
          </div>
        ) : null}
        <Question question={question} answer={answer} onAnswer={onAnswer} onSay={say} />
        <p className="sr-only" role="status">
          {spoken}
        </p>
      </div>
    </>
  );
}
