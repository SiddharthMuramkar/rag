"use client";

// After the test: what it showed they can do, where to go next, then every question explained. Missed ones come first and open.

import { ArrowRight, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import type { AssessmentResultView, QuestionResultView } from "@/generated/api";
import { Rich } from "@/components/scene/kit";
import { SHORT_TEST as T } from "@/copy/shortTest";
import { asExplanation, mainStep, shown, whereMissed } from "./afterwards";
import { useStart } from "./useStart";
import { lessonHref, stepHref } from "@/lib/links";
import { useOffline } from "@/lib/useOffline";

/** One answer with what the lesson says about it, in the lesson's own amber and green. */
function Answer({ q, option, label, reply }: { q: QuestionResultView; option: string; label: string; reply: string }) {
  const right = option === q.right_option_id;
  return (
    <div className="st-said" data-right={right}>
      <p>{label}</p>
      <div data-course-content="">
        <b>{q.answers.find((a) => a.option_id === option)?.label}{right ? <Check size={19} strokeWidth={2.4} aria-hidden="true" /> : null}</b>
        <p><Rich text={reply} /></p>
      </div>
    </div>
  );
}

const Onward = ({ href, children }: { href: string; children: string }) => (
  <Link className="st-step" href={href}><ArrowRight size={17} aria-hidden="true" /><span>{children}</span></Link>
);
const BackToStep = ({ q }: { q: QuestionResultView }) => <Onward href={stepHref(q.session_id, q.step)}>{T.stepLink(q.step, q.step_title)}</Onward>;

function Missed({ q }: { q: QuestionResultView }) {
  return (
    <article className="st-missed">
      <h3 data-course-content="">{q.prompt}</h3>
      {q.his_own ? <p className="st-calm">{T.hisOwn}</p> : null}
      {q.picked_option_id && q.reply_to_pick ? <Answer q={q} option={q.picked_option_id} label={T.picked} reply={q.reply_to_pick} /> : <p className="st-calm">{T.leftBlank}</p>}
      <Answer q={q} option={q.right_option_id} label={T.answer} reply={asExplanation(q.reply_to_right)} />
      <BackToStep q={q} />
    </article>
  );
}

function GotIt({ q }: { q: QuestionResultView }) {
  return (
    <details>
      <summary><i aria-hidden="true"><Check size={15} strokeWidth={2.8} /></i><span data-course-content="">{q.prompt}</span><Plus size={18} aria-hidden="true" /></summary>
      <Answer q={q} option={q.right_option_id} label={T.picked} reply={q.reply_to_right} />
      <BackToStep q={q} />
    </details>
  );
}

function Summary({ result }: { result: AssessmentResultView }) {
  const { questions, passed, next_session_id: next, next_lab_milestone: lab } = result;
  const main = mainStep(result);
  const again = useStart(result.session_id);
  const { offline, onNavigate } = useOffline();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, []);
  const label = { step: T.goBack(main.to === "step" ? main.step : 1), lesson: T.nextLesson, lessons: T.lessons }[main.to];
  const goals = shown(questions);
  return (
    <div className="st-sum">
      <h2 ref={title} tabIndex={-1} className="pl-title">{T.headline(questions.filter((q) => q.correct).length, questions.length, passed)}</h2>
      {goals.length ? <ul className="pl-wins" data-course-content="">{goals.map((goal) => <li key={goal}><span aria-hidden="true"><Check size={17} strokeWidth={2.6} /></span>{goal}</li>)}</ul> : null}
      <p className="pl-text">{T.where(whereMissed(questions))}{main.to === "lesson" && main.title ? ` ${T.nextUp(main.title)}` : null}</p>
      <div className="st-next">
        <div className="st-row">
          <Link className="pl-go" data-ready="true" href={main.href} onNavigate={onNavigate}>{label}<ArrowRight size={18} aria-hidden="true" /></Link>
          <button type="button" className="pl-chip" aria-busy={again.state === "opening"} disabled={again.state === "opening"} onClick={() => void again.start()}>{again.state === "opening" ? T.opening : T.again}</button>
        </div>
        {again.state === "failed" ? <p className="pl-note" role="alert">{T.didNotOpen}</p> : null}
        {offline ? <p className="pl-note" role="alert">{T.offlineNow}</p> : null}
      </div>
      {!passed && next ? <Onward href={lessonHref(next)}>{T.onward}</Onward> : null}
      {lab ? (
        <aside className="st-lab">
          <h3>{T.lab.title}</h3>
          <p data-course-content="">{lab.summary}</p>
          <Onward href={lab.href}>{T.lab.open}</Onward>
        </aside>
      ) : null}
    </div>
  );
}

export function Results({ result }: { result: AssessmentResultView }) {
  const missed = result.questions.filter((q) => !q.correct);
  const got = result.questions.filter((q) => q.correct);
  return (
    <main id="main-content" tabIndex={-1} className="st-after outline-none" data-testid="test-result">
      <Summary result={result} />
      <div className="st-all">
        {missed.length ? <section aria-label={T.toLookAt(missed.length)}><h2>{T.toLookAt(missed.length)}</h2>{missed.map((q) => <Missed key={q.item_id} q={q} />)}</section> : null}
        {got.length ? <section aria-label={T.gotRight} className="st-got"><h2>{T.gotRight}</h2>{got.map((q) => <GotIt key={q.item_id} q={q} />)}</section> : null}
      </div>
    </main>
  );
}
