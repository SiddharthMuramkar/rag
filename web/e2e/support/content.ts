/**
 * Reads the authored curriculum straight from content/ on disk so specs never hardcode lesson ids.
 * Order mirrors core/progression.py `ordered_catalog_sessions`: track number, then session order.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { StepLesson, TestQuestion } from "@/generated/lesson-steps";

export const CONTENT_DIR = path.resolve(__dirname, "../../../content");

export interface ContentLesson {
  sessionId: string;
  trackId: string;
  trackNumber: number;
  order: number;
  title: string;
  hasTest: boolean;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function field<T>(
  record: JsonRecord,
  key: string,
  guard: (value: unknown) => value is T,
  where: string,
): T {
  const value = record[key];
  if (!guard(value)) throw new Error(`Unexpected content shape: ${where}.${key} = ${JSON.stringify(value)}`);
  return value;
}

const isString = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);

function readJson(file: string): JsonRecord {
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!isRecord(parsed)) throw new Error(`Expected a JSON object in ${file}`);
  return parsed;
}

/** One lesson as it was written: its three steps and its short test. */
export function lessonFile(sessionId: string): StepLesson {
  const file = path.join(CONTENT_DIR, "lessons", `${sessionId.replace(/^session\./, "")}.json`);
  const lesson = readJson(file);
  if (field(lesson, "steps", isArray, file).length !== 3) throw new Error(`${file} should hold three steps.`);
  return lesson as unknown as StepLesson;
}

/** The questions of a lesson's short test. */
export function ownQuestions(sessionId: string): TestQuestion[] {
  return lessonFile(sessionId).test;
}

function trackNumbers(): Map<string, number> {
  const file = path.join(CONTENT_DIR, "curriculum", "tracks.json");
  const tracks = field(readJson(file), "tracks", isArray, file);
  const numbers = new Map<string, number>();
  for (const track of tracks) {
    if (!isRecord(track)) throw new Error(`Unexpected track entry in ${file}`);
    numbers.set(field(track, "track_id", isString, file), field(track, "number", isNumber, file));
  }
  return numbers;
}

/** Every authored lesson (session) in canonical learner order, Track 1 first. */
export function orderedLessons(): ContentLesson[] {
  const numbers = trackNumbers();
  const sessionsDir = path.join(CONTENT_DIR, "sessions");
  const lessons: ContentLesson[] = [];
  for (const name of readdirSync(sessionsDir).filter((entry) => entry.endsWith(".json")).sort()) {
    const file = path.join(sessionsDir, name);
    for (const moduleEntry of field(readJson(file), "modules", isArray, file)) {
      if (!isRecord(moduleEntry)) throw new Error(`Unexpected module entry in ${file}`);
      for (const bundle of field(moduleEntry, "sessions", isArray, file)) {
        if (!isRecord(bundle)) throw new Error(`Unexpected session bundle in ${file}`);
        const session = field(bundle, "session", isRecord, file);
        const trackId = field(session, "track_id", isString, file);
        const trackNumber = numbers.get(trackId);
        if (trackNumber === undefined) throw new Error(`Unknown track ${trackId} in ${file}`);
        const sessionId = field(session, "session_id", isString, file);
        lessons.push({
          sessionId,
          trackId,
          trackNumber,
          order: field(session, "order", isNumber, file),
          title: field(session, "title", isString, file),
          hasTest: ownQuestions(sessionId).length > 0,
        });
      }
    }
  }
  if (lessons.length === 0) throw new Error(`No lessons found under ${sessionsDir}`);
  return lessons.sort((a, b) => a.trackNumber - b.trackNumber || a.order - b.order);
}

/** The first `count` lesson ids in learner order (e.g. ["session.1_00_preview", ...]). */
export function firstLessonIds(count = 1): string[] {
  const ids = orderedLessons()
    .slice(0, count)
    .map((lesson) => lesson.sessionId);
  if (ids.length < count) throw new Error(`Asked for ${count} lessons, content has ${ids.length}.`);
  return ids;
}

/** App route for one lesson. */
export function lessonPath(sessionId: string): string {
  return `/learn/${encodeURIComponent(sessionId)}`;
}
