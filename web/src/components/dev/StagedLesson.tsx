"use client";

// The real lesson page, showing whatever lesson a checking script put on window.__LESSONS__ before the page loaded.

import { useEffect, useState } from "react";
import { LessonPlayer } from "@/components/player/LessonPlayer";
import type { StepLesson } from "@/generated/lesson-steps";

export function StagedLesson() {
  const [lesson, setLesson] = useState<StepLesson | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLesson(window.__LESSONS__?.[0] ?? null));
    return () => cancelAnimationFrame(frame);
  }, []);
  if (!lesson) return <p className="p-6">No lesson to show.</p>;
  return <LessonPlayer lesson={lesson} title={lesson.session_id.replace("session.", "").replace(/_/g, " ")} next={null} />;
}
