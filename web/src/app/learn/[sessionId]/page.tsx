// One lesson. The words, picture and question are part of the page, so opening it never waits for our backend.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonPlayer } from "@/components/player/LessonPlayer";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { PRACTICE_LABS } from "@/lib/curriculum/practiceLabs";
import { LESSON_SLUGS, loadLesson } from "@/lib/lessons";

/** Everything here is known at build time. Request-time work would bring back the wait we removed. */
export const ensureStatic = "navigation";

interface Props {
  params: Promise<{ sessionId: string }>;
}

const ORDER = COURSE_CATALOG.flatMap((c) => c.lessons);

export function generateStaticParams(): Array<{ sessionId: string }> {
  return LESSON_SLUGS.map((slug) => ({ sessionId: `session.${slug}` }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = decodeURIComponent((await params).sessionId);
  const entry = ORDER.find((l) => l.id === id);
  return { title: `${entry?.name ?? "Lesson"} · Diversified`, robots: { index: false, follow: false } };
}

export default async function LessonPage({ params }: Props) {
  const id = decodeURIComponent((await params).sessionId);
  const at = ORDER.findIndex((l) => l.id === id);
  const lesson = await loadLesson(id);
  if (!lesson) notFound();
  const course = COURSE_CATALOG.find((c) => c.lessons.some((l) => l.id === id));
  const following = at >= 0 ? ORDER[at + 1] : undefined;
  const practice = PRACTICE_LABS.find((lab) => lab.after === id);
  return (
    <LessonPlayer
      key={id}
      lesson={lesson}
      title={ORDER[at]?.name ?? lesson.steps[0].title}
      courseTitle={course?.title}
      trackId={course?.trackId}
      next={following ? { id: following.id, title: following.name } : null}
      practice={practice ? { id: practice.id, title: practice.title, minutes: practice.minutes } : null}
    />
  );
}
