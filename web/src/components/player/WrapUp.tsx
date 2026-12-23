"use client";

// The finish line: what they can now do, one question from an earlier lesson, and one clear next step.

import { ArrowRight, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { PictureRef, StepAnswer } from "@/generated/classroom";
import type { LessonExtra, StepClip, StepLesson } from "@/generated/lesson-steps";
import { Rich } from "@/components/scene/kit";
import { lessonHref, practiceHref, testHref } from "@/lib/links";
import { startTest } from "@/components/shorttest/start";
import { PLAYER } from "@/copy/player";
import { bffPut } from "@/lib/bff";
import { ClipButton } from "./Clip";
import { Question } from "./Question";
import type { Classroom } from "./useClassroom";
import { useOtherStep } from "./useOtherStep";

export interface NextLesson { id: string; title: string }
/** A practice on a real company that belongs after this lesson. */
export interface PracticeOffer { id: string; title: string; minutes: number }

function OneFromEarlier({ pick, onSay }: { pick: PictureRef; onSay: (words: string) => void }) {
  const other = useOtherStep(pick);
  const [answer, setAnswer] = useState<StepAnswer | undefined>();
  if (!other) return null;
  const { question } = other.step;
  const onAnswer = (choice: number) => {
    setAnswer((a) => ({ choice, correct: question.choices[choice].correct ?? false, tries: (a?.tries ?? 0) + 1 }));
    void bffPut(`/api/classroom/${encodeURIComponent(pick.session_id)}/progress`, { answers: { [String(pick.step)]: choice } }).catch(() => undefined);
  };
  return (
    <div style={{ marginTop: 30 }}>
      <p className="pl-eyebrow" style={{ marginBottom: -14 }}>{PLAYER.warmup}</p>
      <Question question={question} answer={answer} onAnswer={onAnswer} onSay={onSay} />
    </div>
  );
}

/** The rest of the lecture, folded away: there for the curious, out of the way for everyone else. */
function AlsoInThisLecture({ items, onClip }: { items: readonly LessonExtra[]; onClip: (clip: StepClip) => void }) {
  if (!items.length) return null;
  return (
    <section className="pl-extras" aria-label={PLAYER.more}>
      <h3>{PLAYER.more}</h3>
      <p className="pl-eyebrow">{PLAYER.moreNote}</p>
      {items.map((x) => (
        <details key={x.title} name="also">
          <summary>{x.title}<Plus size={18} aria-hidden="true" /></summary>
          <p><Rich text={x.text} /></p>
          {x.clip ? <ClipButton clip={x.clip} onOpen={() => onClip(x.clip!)} /> : null}
        </details>
      ))}
    </section>
  );
}

export interface WrapUpProps {
  lesson: StepLesson;
  room: Classroom;
  next: NextLesson | null;
  practice?: PracticeOffer | null;
  onClip: (clip: StepClip) => void;
  onSay: (words: string) => void;
}

export function WrapUp({ lesson, room, next, practice, onClip, onSay }: WrapUpProps) {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState(false);
  // Every lesson ends with a test. Only the server can say this one doesn't.
  const hasTest = room.view?.has_test ?? true;
  useEffect(() => {
    router.prefetch(testHref("next")); // every test shares one empty page, so it can be ready before the tap
    // Back from the test finds this page as it was left, and the button has to work again.
    return () => setOpening(false);
  }, [router]);
  const openTest = async () => {
    setOpening(true);
    setError(false);
    try {
      // The test opens once step 3 is saved. A quick tap can get here before that save does.
      if (!room.finished) await bffPut(`/api/classroom/${encodeURIComponent(lesson.session_id)}/progress`, { step: 3 });
      router.push(await startTest(lesson.session_id));
    } catch {
      setError(true);
      setOpening(false);
    }
  };
  return (
    <>
      <ul className="pl-wins">
        {lesson.steps.map((s) => <li key={s.step}><span aria-hidden="true"><Check size={17} strokeWidth={2.6} /></span>{s.goal}</li>)}
      </ul>
      <div className="pl-ends">
        {hasTest ? <button type="button" className="pl-go" data-ready="true" disabled={opening} onClick={() => void openTest()}>{opening ? PLAYER.openingTest : PLAYER.takeTest}</button> : null}
        {next ? <Link className="pl-go" data-ready={!hasTest} href={lessonHref(next.id)}>{PLAYER.nextLesson}<ArrowRight size={18} aria-hidden="true" /></Link> : null}
        {!next && !hasTest ? <p className="pl-text">{PLAYER.allDone}</p> : null}
      </div>
      {hasTest ? <p className="pl-eyebrow" style={{ marginTop: 13 }}>{PLAYER.testNote}</p> : null}
      {error ? <p className="pl-note" role="alert">{PLAYER.testError}</p> : null}
      {practice ? <p className="pl-offer">{PLAYER.practice(practice.minutes)} <Link href={practiceHref(practice.id)}>{practice.title}</Link></p> : null}
      {room.warmup ? <OneFromEarlier pick={room.warmup} onSay={onSay} /> : null}
      <AlsoInThisLecture items={lesson.more} onClip={onClip} />
    </>
  );
}
