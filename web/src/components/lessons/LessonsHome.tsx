"use client";

// Data + states for the Lessons home: loads GET /api/curriculum through the
// BFF, refetches when the account menu's "Unlock all lessons" changes, and
// shows a skeleton, a sign-in prompt, or a plain error with "Try again".

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CurriculumOverviewResponse } from "@/generated/api";
import { SIGN_IN_HREF } from "@/components/chrome/AppHeader";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { LESSONS_PAGE } from "@/copy/lessons";
import { ERRORS, NAV } from "@/copy/strings";
import { bffErrorMessage, bffGet, isBffError } from "@/lib/bff";
import { ClassSection } from "./ClassSection";
import { LessonsSkeleton } from "./LessonsSkeleton";
import { ResumeCard } from "./ResumeCard";
import { buildLessonsModel, type LessonsModel } from "./lessonsModel";

export const CURRICULUM_PATH = "/api/curriculum";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: CurriculumOverviewResponse }
  | { kind: "error"; error: unknown };

function SignInPrompt() {
  return (
    <div data-testid="lessons-sign-in" className="space-y-4 rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-6">
      <p className="text-[16px] text-[var(--ink)]">{ERRORS.signInRequired}</p>
      {/* Native <a>: a Next.js Link prefetch must never start the sign-in flow early. */}
      <a href={SIGN_IN_HREF} className="lg-btn-primary h-11 px-6 text-[16px] font-semibold">
        {NAV.signIn}
      </a>
    </div>
  );
}

function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div
      data-testid="lessons-error"
      role="alert"
      className="space-y-4 rounded-2xl border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-6"
    >
      <p className="text-[16px] text-[var(--fin-risk-ink)]">{bffErrorMessage(error)}</p>
      <button type="button" onClick={onRetry} className="lg-btn-glass h-11 px-6 text-[16px] font-medium text-[var(--ink)]">
        {LESSONS_PAGE.tryAgain}
      </button>
    </div>
  );
}

function LessonsList({ model }: { model: LessonsModel }) {
  // Only user clicks are stored; everything else follows the resume lesson's class.
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});
  const isOpen = (trackId: string) => toggled[trackId] ?? trackId === model.openTrackId;
  const toggle = (trackId: string) =>
    setToggled((previous) => ({
      ...previous,
      [trackId]: !(previous[trackId] ?? trackId === model.openTrackId),
    }));

  return (
    <div className="space-y-10">
      {model.resume ? <ResumeCard resume={model.resume} /> : null}
      <section aria-labelledby="lessons-classes-heading" className="space-y-3">
        <h2 id="lessons-classes-heading" className="text-[17px] font-semibold text-[var(--ink)]">
          {LESSONS_PAGE.classesHeading}
        </h2>
        <ul className="m-0 list-none space-y-3 p-0">
          {model.classes.map((item) => (
            <li key={item.trackId}>
              <ClassSection item={item} open={isOpen(item.trackId)} onToggle={() => toggle(item.trackId)} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function LessonsHome() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [requestKey, setRequestKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    bffGet<CurriculumOverviewResponse>(CURRICULUM_PATH, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setState({ kind: "ready", data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", error });
      },
    );
    return () => controller.abort();
  }, [requestKey]);

  // "Unlock all lessons" changed in the account menu: reload, keeping the list on screen.
  useEffect(() => onPreferencesChanged(() => setRequestKey((key) => key + 1)), []);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setRequestKey((key) => key + 1);
  }, []);

  const model = useMemo(
    () => (state.kind === "ready" ? buildLessonsModel(state.data) : null),
    [state],
  );

  if (state.kind === "error") {
    if (isBffError(state.error) && state.error.code === "auth_required") return <SignInPrompt />;
    return <LoadError error={state.error} onRetry={retry} />;
  }
  if (model === null) return <LessonsSkeleton />;
  return <LessonsList model={model} />;
}
