// A made-up learner, and what the backend answers about them. Every lesson of the real course is in the answer.

import { vi } from "vitest";
import type { CurriculumOverviewResponse, LabMilestoneOverview, SessionOverview } from "@/generated/api";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { PRACTICE_LABS } from "@/lib/curriculum/practiceLabs";
import { LESSON_ORDER } from "@/lib/progress";

export interface Learner {
  /** Finished lessons, oldest first. All of them long ago, except the last when justNow is set. */
  finished?: string[];
  justNow?: boolean;
  labsDone?: string[];
  /** Lessons begun and not finished, with the furthest step. */
  begun?: Record<string, 1 | 2 | 3>;
  openAll?: boolean;
  /** Short tests handed in, and whether they went well. */
  tests?: Record<string, boolean>;
  halfTest?: { lesson: string; test: string };
  /** Lessons whose ideas are due for another look. */
  due?: string[];
  /** What they decided in a practice, oldest first. A skipped one leaves a blank entry behind. */
  decided?: Array<{ lab: string; ticker: string; first: string; second?: string; changeMind?: string; skipped?: boolean }>;
  /** Has results from before the course was rewritten. */
  wasHereBefore?: boolean;
}

/** The nth lesson of the whole course, counting from 0. */
export const lessonAt = (n: number): string => LESSON_ORDER[n];
export const firstLessons = (n: number): string[] => LESSON_ORDER.slice(0, n);
const FINISHED_FROM = Date.UTC(2026, 0, 1);

export function answerFor({ finished = [], justNow = false, labsDone = [], begun = {}, openAll = false, tests = {}, halfTest }: Learner): CurriculumOverviewResponse {
  const isDone = (id: string) => finished.includes(id) || labsDone.includes(id);
  const opens = (id: string, at: number) => openAll || at === 0 || isDone(id) || id in begun || isDone(LESSON_ORDER[at - 1]);
  const session = (id: string, name: string, title: string, trackId: string, order: number): SessionOverview => {
    const when = finished.indexOf(id);
    return {
      session: { session_id: id, module_id: `module.${trackId}`, track_id: trackId, order, name, title, summary: "", lesson_id: `lesson.${id}`, objective_ids: [], has_test: true },
      locked_reason: null, unlocked: opens(id, LESSON_ORDER.indexOf(id)), completed: when >= 0, completed_at: when >= 0 ? new Date(justNow && when === finished.length - 1 ? Date.now() : FINISHED_FROM + when * 60_000).toISOString() : null,
      started: when >= 0 || id in begun, current_beat_id: id in begun ? `beat.${id.replace("session.", "")}.rung_${begun[id]}` : null,
      assessment_passed: tests[id] ?? null, in_progress_assessment_id: halfTest?.lesson === id ? halfTest.test : null,
    };
  };
  const last = finished.at(-1);
  return {
    tracks: COURSE_CATALOG.map((c, n) => ({
      track: { track_id: c.trackId, number: (n + 1) as 1, title: c.title, purpose: "", module_ids: [] },
      modules: [{ module: { module_id: `module.${c.trackId}`, track_id: c.trackId, order: 1, title: c.title, summary: "", session_ids: c.lessons.map((l) => l.id) }, sessions: c.lessons.map((l, i) => session(l.id, l.name, l.title, c.trackId, i + 1)) }],
      labs: PRACTICE_LABS.filter((p) => c.lessons.some((l) => l.id === p.after)).map((p): LabMilestoneOverview => ({
        lab_id: p.id, track_id: c.trackId, class_number: 1, after_session_id: p.after, title: "", summary: "", enabled: true,
        unlocked: openAll || isDone(p.after), completed: labsDone.includes(p.id), locked_reason: null,
      })),
      completed_count: c.lessons.filter((l) => isDone(l.id)).length, total_count: c.lessons.length, unlocked: true,
    })),
    unlock_all: openAll,
    resume_session_id: Object.keys(begun).at(-1) ?? (last ? LESSON_ORDER.find((id, at) => at > LESSON_ORDER.indexOf(last) && !isDone(id) && opens(id, at)) ?? last : LESSON_ORDER[0]),
  };
}

export interface FakeBackend {
  learner: Learner;
  /** up, down (every call fails), silent (nothing ever comes back) or signedOut. */
  state: "up" | "down" | "silent" | "signedOut";
  /** "PUT /api/curriculum/preferences", in order. */
  calls: string[];
}

/** Stands in for the backend and remembers what it was asked. Undo it with vi.unstubAllGlobals(). */
export function fakeBackend(learner: Learner = {}, state: FakeBackend["state"] = "up"): FakeBackend {
  const b: FakeBackend = { learner, state, calls: [] };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace("/api/bff", "");
    const method = init?.method ?? "GET";
    b.calls.push(`${method} ${path}`);
    if (b.state === "silent") return new Promise<Response>((_, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("", "AbortError"))));
    if (b.state === "down") return Response.json({ message: "down" }, { status: 502 });
    if (b.state === "signedOut") return Response.json({ detail: "sign in" }, { status: 401 });
    if (path === "/api/curriculum") return Response.json(answerFor(b.learner));
    if (path === "/api/curriculum/preferences") {
      const { unlock_all } = JSON.parse(String(init?.body)) as { unlock_all: boolean };
      b.learner = { ...b.learner, openAll: unlock_all };
      return Response.json({ unlock_all });
    }
    if (path === "/api/mastery") return Response.json({ due_for_refresh: (b.learner.due ?? []).map((id) => ({ introduced_in_session_id: id })) });
    if (path === "/api/labs/briefs") {
      const briefs = (b.learner.decided ?? []).map((d) => ({ brief_id: `${d.lab}.${d.ticker}`, lab_id: d.lab, ticker: d.ticker, verdict: { primary_call: d.first, secondary_call: d.second ?? null, is_baseline_snapshot: d.skipped ?? false }, falsifier: d.changeMind ?? "" }));
      return Response.json({ briefs });
    }
    if (path.startsWith("/api/course/history")) return Response.json({ lessons: [{ lesson_id: "acc-01", started: false }, { lesson_id: "acc-02", started: b.learner.wasHereBefore ?? false }], attempts: [], next_offset: null });
    const finished = path.match(/^\/api\/classroom\/(.+)\/finish$/)?.[1];
    if (finished) b.learner = { ...b.learner, finished: [...(b.learner.finished ?? []), decodeURIComponent(finished)] };
    return Response.json({ learner: "me" });
  }));
  return b;
}
