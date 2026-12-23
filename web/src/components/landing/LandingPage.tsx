// The home page. It answers "is this for someone like me?" by letting them do a real step before anything else.

import "./home.css";
import Link from "next/link";
import { Fragment } from "react";
import { Rich } from "@/components/scene/kit";
import { SceneView } from "@/components/scene/SceneView";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { HOME, lessonCount } from "@/copy/landing";
import { PLAYER } from "@/copy/player";
import type { StepLesson } from "@/generated/lesson-steps";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { CURRICULUM_HREF } from "@/lib/links";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import { StartButton } from "./StartButton";
import { TryStep } from "./TryStep";

const PROFESSOR_SITE = "https://pages.stern.nyu.edu/~adamodar/";

/** A title that only breaks where a person would pause. */
const Lines = ({ of }: { of: readonly string[] }) => of.map((line, i) => <Fragment key={line}>{i ? " " : null}<span>{line}</span></Fragment>);

const Story = ({ of }: { of: readonly string[] }) => of.length ? <div className="pl-text">{of.map((p) => <p key={p}><Rich text={p} /></p>)}</div> : null;

/** `tried` is the lesson whose first step visitors can do; `first` is the one the button opens. */
export function LandingPage({ tried, first }: { tried: StepLesson; first: StepLesson }) {
  const [step, , last] = tried.steps;
  // As in a lesson: the story first, then the picture, then what to look for in it.
  const cut = Math.max(1, step.opening.length - 1);
  return (
    <div className="pl site">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="home outline-none">
        <section className="home-row home-hero">
          <h1 className="home-lines"><Lines of={HOME.title} /></h1>
          <div>
            <p className="home-lead">{HOME.lead}</p>
            <StartButton aside={HOME.tryFirst} />
          </div>
        </section>

        <section className="home-row home-step" aria-labelledby="step-title">
          <div>
            <p className="home-stage">{HOME.stage}</p>
            <h2 id="step-title" className="pl-title">{step.title}</h2>
            <Story of={step.opening.slice(0, cut)} />
          </div>
          <TryStep scene={step.scene} question={step.question} clip={step.clip}>
            <Story of={step.opening.slice(cut)} />
          </TryStep>
        </section>

        <section id="how-it-works" className="home-section" aria-labelledby="inside-title">
          <div className="home-row home-step">
            <div>
              <h2 id="inside-title" className="pl-title home-lines"><Lines of={HOME.insideTitle} /></h2>
              <ol className="home-steps">{tried.steps.map((s) => <li key={s.step}>{s.title}</li>)}</ol>
              <p className="pl-text">{HOME.insideLast}</p>
            </div>
            <div className="home-picture"><SceneView scene={last.scene} /></div>
            <p className="pl-text">{HOME.insideTest}</p>
          </div>
          <div className="home-row home-stuck">
            <div>
              <h2 className="pl-title">{HOME.stuckTitle}</h2>
              <p className="pl-text">{HOME.stuckNote}</p>
            </div>
            <div className="home-talk">
              <p className="pl-mine">{PLAYER.simpler}</p>
              <div className="pl-tutor"><p><Rich text={step.simpler} /></p></div>
            </div>
          </div>
        </section>

        <section className="home-section" aria-labelledby="courses-title">
          <h2 id="courses-title" className="pl-title">{HOME.coursesTitle}</h2>
          <ol className="home-list home-courses">
            {COURSE_CATALOG.map((c) => (
              <li key={c.slug}>
                <Link href={`${CURRICULUM_HREF}#${c.slug}`} className="home-row">
                  <b data-course-content="">{COURSE_QUESTIONS[c.slug]}</b>{" "}
                  <span>{c.title}{" "}<i>{lessonCount(c.lessonCount)}</i></span>
                </Link>
              </li>
            ))}
          </ol>
          <Link href={CURRICULUM_HREF} className="home-more">{HOME.allLessons(COURSE_STATS.lessons)}</Link>
        </section>

        <div className="home-section home-row">
          <section aria-labelledby="source-title">
            <h2 id="source-title" className="pl-title">{HOME.sourceTitle}</h2>
            <div className="pl-text">
              <p>{HOME.source}</p>
              <p>{HOME.sourceLinkBefore}<a href={PROFESSOR_SITE} target="_blank" rel="noreferrer">{HOME.sourceLink}</a>.</p>
            </div>
          </section>
          <section aria-labelledby="limits-title">
            <h2 id="limits-title" className="pl-title">{HOME.limitsTitle}</h2>
            <div className="pl-text"><p>{HOME.limits}</p></div>
          </section>
        </div>

        <section className="home-section" aria-labelledby="asked-title">
          <h2 id="asked-title" className="pl-title">{HOME.askedTitle}</h2>
          <dl className="home-list">
            {HOME.asked.map((q) => <div key={q.question} className="home-row"><dt>{q.question}</dt><dd>{q.answer}</dd></div>)}
          </dl>
        </section>

        <section className="home-section home-row home-last" aria-labelledby="last-title">
          <h2 id="last-title" className="home-lines"><Lines of={first.steps[0].title.split(/(?<=[.?!]) /)} /></h2>
          <div>
            <p className="home-lead">{HOME.lastNote}</p>
            <StartButton />
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
