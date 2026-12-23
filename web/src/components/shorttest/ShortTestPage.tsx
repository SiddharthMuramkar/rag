"use client";

// The short test: the header, then whichever of its four faces fits. Loading, something in the way, taking it, or after.

import "@/components/look/look.css";
import "./shorttest.css";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { SHORT_TEST as T } from "@/copy/shortTest";
import { InTheWay, Loading } from "./InTheWay";
import { lessonHref, LESSONS_HREF, testHref } from "@/lib/links";
import { Results } from "./Results";
import { Taking } from "./Taking";
import { useShortTest, type ShortTest } from "./useShortTest";

function Dots({ room }: { room: ShortTest }) {
  const { test, picks, at, go } = room;
  if (!test) return null;
  return (
    <nav className="st-dots" aria-label={T.dots}>
      {test.items.map((item, n) => {
        const answered = item.item_id in picks;
        return <button key={item.item_id} type="button" aria-label={T.dot(n + 1, answered)} aria-current={n === at ? "step" : undefined} data-done={answered} onClick={() => go(n)}><i aria-hidden="true" /></button>;
      })}
    </nav>
  );
}

export function Frame({ lesson, title, returnTo, dots, children }: { lesson: string | null; title: string; returnTo?: string; dots?: ReactNode; children: ReactNode }) {
  return (
    <div className="pl st-page">
      <header className="pl-head">
        <Link href={lesson ? lessonHref(lesson) : LESSONS_HREF} className="pl-back" aria-label={lesson ? T.back : T.lessons}><ArrowLeft size={18} aria-hidden="true" /><span>{lesson ? T.backShort : T.lessons}</span></Link>
        <div className="pl-name"><h1 data-course-content=""><b>{title}</b></h1>{dots}</div>
        <div className="pl-tools"><AuthOrThemeSlot variant="studio" returnTo={returnTo} /></div>
      </header>
      {children}
    </div>
  );
}

function OneTest({ id }: { id: string }) {
  const room = useShortTest(id);
  const { test, result, trouble, lesson } = room;
  const about = result ?? test;
  return (
    <Frame lesson={about?.session_id ?? lesson} title={about?.session_title ?? T.title} returnTo={testHref(id)} dots={test && !result && !trouble ? <Dots room={room} /> : null}>
      {trouble ? <InTheWay room={room} /> : result ? <Results result={result} /> : test ? <Taking room={room} test={test} /> : <Loading />}
    </Frame>
  );
}

export function ShortTestPage() {
  const params = useParams<{ assessmentId: string }>();
  const id = decodeURIComponent(params.assessmentId);
  return <OneTest key={id} id={id} />;
}

/** What shows for the instant before the address is known. */
export const ShortTestSoon = () => <Frame lesson={null} title={T.title}><Loading /></Frame>;
