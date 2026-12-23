"use client";

// Loading, and everything that can stop a test from opening. Each says what happened and gives one thing to press.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SHORT_TEST as T } from "@/copy/shortTest";
import { lessonHref, LESSONS_HREF, signInHref, testHref } from "@/lib/links";
import { startTest } from "./start";
import type { ShortTest } from "./useShortTest";

/** Soft shapes where the question is about to be. The words only appear if it takes a while. */
export function Loading() {
  return (
    <main id="main-content" tabIndex={-1} className="st-main outline-none" aria-busy="true">
      <div className="st-soon" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <p className="st-calm st-late" role="status">{T.loading}</p>
    </main>
  );
}

/** Opens this lesson's test and goes to it. Says so the moment it's pressed. */
export function useStart(sessionId: string | null) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "opening" | "failed">("idle");
  const start = async () => {
    if (!sessionId || state === "opening") return;
    setState("opening");
    try {
      router.push(await startTest(sessionId));
    } catch {
      setState("failed");
    }
  };
  return { state, start };
}

export function InTheWay({ room }: { room: ShortTest }) {
  const { trouble } = room;
  const lesson = room.lesson ?? room.test?.session_id ?? null;
  const { state, start } = useStart(lesson);
  if (!trouble) return null;
  const { title, text } = T.trouble[trouble];
  return (
    <main id="main-content" tabIndex={-1} className="st-main st-stop outline-none">
      <div className="pl-in" role="alert">
        <h2 className="pl-title">{title}</h2>
        <p className="pl-text">{text}</p>
      </div>
      <div className="st-ways">
        {trouble === "unreachable" ? <button type="button" className="pl-go" data-ready="true" onClick={room.reload}>{T.tryAgain}</button> : null}
        {trouble === "signed_out" ? <a className="pl-go" data-ready="true" href={signInHref(testHref(room.id))}>{T.signIn}</a> : null}
        {trouble === "replaced" && lesson ? <button type="button" className="pl-go" data-ready="true" aria-busy={state === "opening"} disabled={state === "opening"} onClick={() => void start()}>{state === "opening" ? T.opening : T.startNew}</button> : null}
        {trouble === "missing" || (trouble === "replaced" && !lesson) ? <Link className="pl-go" data-ready="true" href={LESSONS_HREF}>{T.lessons}</Link> : <Link className="pl-chip" href={lesson ? lessonHref(lesson) : LESSONS_HREF}>{lesson ? T.back : T.lessons}</Link>}
      </div>
      {state === "failed" ? <p className="pl-note" role="alert">{T.didNotOpen}</p> : null}
    </main>
  );
}
