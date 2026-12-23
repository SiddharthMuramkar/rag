"use client";

// A step of a real lesson that anyone can do: its picture, its clip and its question, as in the lesson itself. Nothing is saved.

import { useRef, useState, type ReactNode } from "react";
import { ClipButton, ClipFrame } from "@/components/player/Clip";
import { Question } from "@/components/player/Question";
import { bringIntoView } from "@/components/player/useRoomPage";
import { SceneView } from "@/components/scene/SceneView";
import type { StepAnswer } from "@/generated/classroom";
import type { Scene, StepClip, StepQuestion } from "@/generated/lesson-steps";
import type { Positions } from "@/lib/scene/state";

interface TryStepProps {
  scene: Scene;
  question: StepQuestion;
  clip: StepClip | null;
  /** The step's opening, which needs no script. */
  children: ReactNode;
}

export function TryStep({ scene, question, clip, children }: TryStepProps) {
  const [positions, setPositions] = useState<Positions>({});
  const [answer, setAnswer] = useState<StepAnswer>();
  const [playing, setPlaying] = useState(false);
  const [spoken, say] = useState("");
  const picture = useRef<HTMLDivElement>(null);
  const play = () => {
    setPlaying(true);
    // The clip takes the picture's place, which on a phone is further up the page than the button.
    bringIntoView(picture.current, "nearest");
  };
  const onAnswer = (choice: number) =>
    setAnswer((last) => ({ choice, correct: question.choices[choice].correct, tries: (last?.tries ?? 0) + 1 }));
  return (
    <>
      <div ref={picture} className="home-picture">
        {playing && clip ? <ClipFrame clip={clip} onClose={() => setPlaying(false)} /> : <SceneView scene={scene} positions={positions} onPositions={setPositions} />}
      </div>
      <div>
        {children}
        {clip ? <div className="home-clip"><ClipButton clip={clip} onOpen={play} /></div> : null}
        <Question question={question} answer={answer} onAnswer={onAnswer} onSay={say} />
        <p className="sr-only" role="status">{spoken}</p>
      </div>
    </>
  );
}
