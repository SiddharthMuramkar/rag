"use client";

// What someone did before the course was rewritten. Read-only, and only people with something here are shown the way to it.

import "@/components/look/look.css";
import "./progress.css";
import Link from "next/link";
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { HISTORY } from "@/copy/history";
import type { LegacyHistory } from "@/generated/api";
import { bffGet, isBffError } from "@/lib/bff";
import { HISTORY_HREF, plainTitle, PROGRESS_HREF, signInHref } from "@/lib/links";
import { opened, wasHereBefore } from "./earlier";

const PAGE = 20;
const SIGN_IN = signInHref(HISTORY_HREF);
type Trouble = "lost" | "signedOut";

const troubleOf = (error: unknown): Trouble => (isBffError(error) && error.code === "auth_required" ? "signedOut" : "lost");

function useEarlier() {
  const [found, setFound] = useState<LegacyHistory | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [from, setFrom] = useState({ offset: 0, turn: 0 });

  useEffect(() => {
    const control = new AbortController();
    bffGet<LegacyHistory>(`/api/course/history?limit=${PAGE}&offset=${from.offset}`, { signal: control.signal }).then(
      (page) => {
        setTrouble(null);
        setFound((had) => (from.offset > 0 && had ? { ...page, attempts: [...had.attempts, ...page.attempts] } : page));
      },
      (error: unknown) => {
        if (!control.signal.aborted) setTrouble(troubleOf(error));
      },
    );
    return () => control.abort();
  }, [from]);

  // On a shared computer, someone may have signed out in another tab. Their results must not still be here afterwards.
  useEffect(() => {
    const check = () => void bffGet("/api/course/history?limit=1").catch((error: unknown) => { if (troubleOf(error) === "signedOut") setTrouble("signedOut"); });
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, []);

  const older = found?.next_offset ?? null;
  return {
    found: trouble === "signedOut" ? null : found,
    trouble,
    retry: useCallback(() => setFrom((f) => ({ ...f, turn: f.turn + 1 })), []),
    /** Null when everything is on the page. */
    showOlder: older === null ? null : () => setFrom((f) => ({ offset: older, turn: f.turn + 1 })),
  };
}

/** One sentence and one thing to press. Trouble is read out, because it turns up after the page does. */
function Said({ text, trouble, children }: { text: string; trouble?: Trouble; children: ReactNode }) {
  return <div className="can-list" data-signed-out={trouble === "signedOut" ? "" : undefined}><p className="pl-text" role={trouble ? "alert" : undefined}>{text}</p>{children}</div>;
}

function List({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id}><h2 id={id}>{title}</h2><ul className="past">{children}</ul></section>;
}

function Earlier() {
  const { found, trouble, retry, showOlder } = useEarlier();
  if (trouble === "signedOut") return <Said trouble="signedOut" text={HISTORY.signedOut}><a className="pl-chip" href={SIGN_IN}>{HISTORY.signIn}</a></Said>;
  if (!found && trouble) return <Said trouble="lost" text={HISTORY.lost}><button type="button" className="pl-chip" onClick={retry}>{HISTORY.tryAgain}</button></Said>;
  if (!found) return <div className="can-list" aria-busy="true"><p className="sr-only" role="status">{HISTORY.loading}</p>{[84, 68, 76].map((w) => <i key={w} className="can-blank" style={{ width: `${w}%` }} />)}</div>;
  if (!wasHereBefore(found)) return <Said text={HISTORY.empty}><Link className="pl-chip" href={PROGRESS_HREF}>{HISTORY.now}</Link></Said>;
  const lessons = found.lessons.filter(opened);
  return (
    <>
      <div className="can-list">
        {lessons.length > 0 ? (
          <List title={HISTORY.lessons}>
            {lessons.map((l) => <li key={l.lesson_id}><b data-course-content="">{plainTitle(l.title)}</b><p>{HISTORY.lesson(l)}</p></li>)}
          </List>
        ) : null}
        {found.attempts.length > 0 ? (
          <List title={HISTORY.tests}>
            {found.attempts.map((a) => <li key={a.assessment_id}><b data-course-content="">{a.title}</b><p>{HISTORY.test(a)} <time dateTime={a.submitted_at}>{HISTORY.taken(a.submitted_at)}</time></p></li>)}
          </List>
        ) : null}
        {trouble ? <p className="pl-note" role="alert">{HISTORY.lost}<button type="button" onClick={retry}>{HISTORY.tryAgain}</button></p> : showOlder ? <button type="button" className="pl-chip" onClick={showOlder}>{HISTORY.older}</button> : null}
      </div>
      <aside className="so-far"><p><Link href={PROGRESS_HREF}>{HISTORY.now}</Link></p></aside>
    </>
  );
}

export function HistoryPage() {
  const { loading, user } = useDiversifiedAuth();
  return (
    <div className="pl progress">
      <LearnerHeader returnTo={HISTORY_HREF} />
      <main id="main-content" tabIndex={-1} className="progress-main">
        <div className="progress-head">
          <h1 className="pl-title">{HISTORY.title}</h1>
          <p className="pl-text">{HISTORY.intro}</p>
        </div>
        {/* Another person signing in starts it afresh, with nothing of the last one's on screen. */}
        {loading ? null : <Earlier key={user?.id ?? "nobody"} />}
      </main>
    </div>
  );
}
