"use client";

// The real lesson page, showing whatever lesson a checking script put on window.__LESSONS__ before the page loaded.

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { LessonPlayer } from "@/components/player/LessonPlayer";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type { StepLesson } from "@/generated/lesson-steps";

export function StagedLesson() {
  const [lesson, setLesson] = useState<StepLesson | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLesson(window.__LESSONS__?.[0] ?? null));
    return () => cancelAnimationFrame(frame);
  }, []);
  if (!lesson) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--canvas)] text-[var(--ink)]">
        <header className="lg-glass-bar sticky top-0 z-40 min-h-[56px] w-full">
          <div className="mx-auto flex min-h-[56px] w-full max-w-[1160px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-2">
            <div className="flex items-center gap-3">
              <Link href="/" className="inline-flex items-center">
                <DiversifiedLogo compact />
              </Link>
              <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-2)]">
                /dev/lesson
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="lg-btn-glass px-3 py-1 text-[12px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                Curriculum
              </Link>
              <Link
                href="/dev/pictures"
                className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                /dev/pictures
              </Link>
              <Link
                href="/dev/retrieval"
                className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                /dev/retrieval
              </Link>
              <Link
                href="/dev/traces"
                className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                /dev/traces
              </Link>
              <ThemeToggle />
              <AuthNavControl variant="header" />
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center px-5 py-12 outline-none"
        >
          <section className="lg-glass-card space-y-4 p-6 sm:p-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
              Maintainer preview
            </p>
            <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
              No lesson to show.
            </h1>
            <p className="text-[14px] leading-[1.6] text-[var(--ink-2)]">
              This route renders a staged lesson injected on{" "}
              <code className="rounded border border-[var(--rule)] bg-[var(--pane)] px-1.5 py-0.5 font-mono text-[12.5px] text-[var(--ink)]">
                window.__LESSONS__
              </code>{" "}
              before load so maintainers can inspect unpublished drafts inside the real lesson player.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href="/dev/pictures"
                className="lg-btn-primary px-4 py-2 text-[13px] font-semibold"
              >
                Open /dev/pictures
              </Link>
              <Link
                href="/dev/retrieval"
                className="lg-btn-glass px-4 py-2 font-mono text-[12px] text-[var(--ink)]"
              >
                /dev/retrieval
              </Link>
              <Link
                href="/dev/traces"
                className="lg-btn-glass px-4 py-2 font-mono text-[12px] text-[var(--ink)]"
              >
                /dev/traces
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }
  return <LessonPlayer lesson={lesson} title={lesson.session_id.replace("session.", "").replace(/_/g, " ")} next={null} />;
}
