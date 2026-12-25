"use client";

// The last page of a practice. They decide, hear what speaks for and against it, and say what would change their mind.

import { ArrowRight, ArrowUp, Check, ExternalLink, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { LearnerBubble, Thread } from "@/components/player/Thread";
import { bringIntoView } from "@/components/player/useRoomPage";
import type { NextLesson } from "@/components/player/WrapUp";
import { Rich } from "@/components/scene/kit";
import { PROGRESS_COPY } from "@/copy/glass/progress";
import { LABS } from "@/copy/labs";
import { PROGRESS } from "@/copy/progress";
import type { Practice } from "@/generated/labs";
import type { StepClip } from "@/generated/lesson-steps";
import { labHref } from "@/lib/curriculum/practiceLabs";
import { lessonHref } from "@/lib/links";
import { safeHref } from "@/lib/safeHref";
import { spokenText } from "@/lib/spokenText";
import type { PracticeRoom } from "./usePractice";

const words = (text: string): string => text.replace(/\s+/g, " ").trim();
const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(" ");

const PRIMARY_CTA =
  "lg-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-semibold motion-reduce:transition-none";
const SECONDARY_CTA =
  "lg-btn-glass inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-medium text-[var(--ink)] motion-reduce:transition-none";

interface Option { value: string; text: string; reply: string }

/** Something to choose where nothing is right or wrong. The reply opens under the choice, and it can be changed. */
function Choose({
  kicker,
  prompt,
  coursePrompt = false,
  options,
  picked,
  onPick,
  onSay,
}: {
  kicker?: string;
  prompt: string;
  coursePrompt?: boolean;
  options: readonly Option[];
  picked: string | undefined;
  onPick: (value: string) => void;
  onSay: (words: string) => void;
}) {
  const headingId = useId();
  const box = useRef<HTMLElement>(null);
  const before = useRef(picked);
  useEffect(() => {
    // A reply that opens below the fold is a reply nobody reads. Saved ones are there from the start and move nothing.
    if (before.current !== picked && box.current?.contains(document.activeElement)) bringIntoView(box.current, "nearest");
    before.current = picked;
  }, [picked]);

  return (
    <section
      ref={box}
      data-testid="decision-card"
      className="pl-q lg-glass-card mt-5 space-y-3.5 rounded-[20px] border-t-0! p-4 pt-4! sm:p-5 sm:pt-5!"
      aria-labelledby={headingId}
    >
      {kicker ? (
        <p className="text-[12.5px] font-semibold tracking-[-0.005em] text-[var(--blue)]">
          {kicker}
        </p>
      ) : null}
      <h3
        id={headingId}
        data-course-content={coursePrompt ? "" : undefined}
        className="text-[17px] font-semibold leading-[1.4] tracking-[-0.014em] text-[var(--ink)]"
      >
        {prompt}
      </h3>
      <div className="pl-choices mt-0! grid gap-2.5">
        {options.map(({ value, text, reply }) => {
          const isPicked = picked === value;
          return (
            <button
              key={value}
              type="button"
              data-state={isPicked ? "mine" : "open"}
              aria-pressed={isPicked}
              onClick={() => { onPick(value); onSay(spokenText(reply)); }}
              className={cx(
                "pl-choice fin-option-card block min-h-[44px] w-full rounded-[14px]! px-4 py-3.5 text-left text-[15.5px] leading-[1.45] motion-reduce:transition-none",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] focus-visible:ring-4 focus-visible:ring-[var(--blue)]/20",
                "[--pl-card:var(--paper)] [--pl-line:var(--line)]",
                isPicked
                  ? "fin-option-card-selected border-[var(--fin-equity)]! bg-[var(--fin-equity-bg)]! hover:border-[var(--fin-equity)]! hover:bg-[var(--fin-equity-bg)]! [--pl-blue:var(--fin-equity)] [--pl-card:var(--fin-equity-bg)] [--pl-link:var(--fin-equity-ink)]"
                  : "hover:border-[var(--blue)]",
              )}
            >
              <span className="flex items-start justify-between gap-3 font-medium text-[var(--ink)]">
                <span
                  data-course-content=""
                  className={cx(
                    "min-w-0 flex-1 break-words",
                    isPicked && "font-semibold text-[var(--fin-equity-ink)]",
                  )}
                >
                  {text}
                </span>
                <span
                  aria-hidden="true"
                  className={cx(
                    "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors motion-reduce:transition-none",
                    isPicked
                      ? "border-[var(--fin-equity)] bg-[var(--fin-equity)] text-[var(--on-blue)]"
                      : "border-[var(--line-strong)] bg-transparent text-transparent",
                  )}
                >
                  <Check size={12} strokeWidth={2.8} />
                </span>
              </span>
              {isPicked ? (
                <span
                  className="pl-reply mt-2.5 block border-t border-[var(--fin-equity-border)]/70 pt-2.5 text-[14.5px] leading-[1.54] text-[var(--ink-2)]"
                  data-course-content=""
                  style={{ display: "block" }}
                >
                  <Rich text={reply} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** What would change their mind, in their own words, and the talk with the tutor about it. */
function OwnWords({ room, before, onClip, onSay }: { room: PracticeRoom; before: string | null; onClip: (clip: StepClip) => void; onSay: (words: string) => void }) {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const busy = room.talk.asking !== null;
  const empty = text.trim() === "";
  const canSend = !empty && !busy;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (text && el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
    } else {
      el.style.height = "";
    }
  }, [text]);

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    setText("");
    void room.say(text.trim());
  };
  const onEnter = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      send(e as unknown as FormEvent);
    }
  };
  const talking = room.talk.turns.length > 0;

  return (
    <div className="own-words mt-4 grid gap-3" data-testid="falsifier-section">
      {before ? <LearnerBubble>{before}</LearnerBubble> : null}
      <Thread room={room.talk} step={3} own={null} onClip={onClip} onSay={onSay} />
      <form
        aria-busy={busy || undefined}
        onSubmit={send}
        className="flex items-end gap-2.5"
      >
        <textarea
          ref={textareaRef}
          rows={2}
          value={text}
          maxLength={500}
          placeholder={talking ? LABS.askMore : LABS.ownWords}
          aria-label={talking ? LABS.askMore : LABS.ownWordsLabel}
          style={{ unicodeBidi: "plaintext" }}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onEnter}
          className="lg-glass-input studio-scroll max-h-36 min-h-[48px] min-w-0 flex-1 resize-none rounded-[18px] px-4 py-3 text-[16px] leading-[1.45] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none sm:text-[15px]"
        />
        <button
          type="submit"
          aria-label={LABS.send}
          aria-disabled={!canSend}
          className="lg-btn-primary mb-0.5 inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full p-0 motion-reduce:transition-none"
        >
          <ArrowUp size={18} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

export interface DecidingProps {
  practice: Practice;
  room: PracticeRoom;
  next: NextLesson | null;
  onClip: (clip: StepClip) => void;
  onSay: (words: string) => void;
}

export function Deciding({ practice, room, next, onClip, onSay }: DecidingProps) {
  const { company, year, can_do: canDo, decision: { questions, ideas } } = practice;
  const { calls, changeMind, talk } = room;
  const decided = calls.length === questions.length;
  const ownWords = changeMind !== "" && !ideas.some((idea) => idea.text === changeMind);
  // Once the tutor has it, what they wrote is part of the conversation. Older decisions never had one.
  const shown = [...talk.turns, talk.asking, talk.trouble].some((t) => t && words(t.question) === words(changeMind));
  const reportHref = safeHref(practice.report_url);

  const actions = (
    <div className="flex flex-wrap items-center gap-2.5">
      {next ? (
        <Link
          className={decided ? PRIMARY_CTA : SECONDARY_CTA}
          data-ready={decided}
          href={lessonHref(next.id)}
        >
          <span>{LABS.nextLesson}</span>
          <ArrowRight size={17} className="shrink-0" aria-hidden="true" />
        </Link>
      ) : null}
      <Link className={SECONDARY_CTA} href={labHref(practice.lab_id)}>
        {LABS.another}
      </Link>
    </div>
  );

  return (
    <>
      {questions.slice(0, calls.length + 1).map((q, i) => (
        <Choose
          key={q.prompt}
          kicker={questions.length > 1 ? `${PROGRESS_COPY.verdictLabel} · ${i + 1} of ${questions.length}` : PROGRESS_COPY.verdictLabel}
          prompt={q.prompt}
          coursePrompt
          options={q.calls}
          picked={calls[i]}
          onPick={(value) => room.decide(i, value)}
          onSay={onSay}
        />
      ))}

      {decided ? (
        <>
          <Choose
            prompt={LABS.mind}
            options={ideas.map((idea) => ({ value: idea.text, ...idea }))}
            picked={ownWords ? undefined : changeMind}
            onPick={room.setMind}
            onSay={onSay}
          />
          <OwnWords room={room} before={ownWords && !shown ? changeMind : null} onClip={onClip} onSay={onSay} />

          <section
            data-testid="saved-decision-brief"
            aria-label={PROGRESS.decided}
            className="lg-glass-card mt-6 space-y-4 rounded-[20px] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16.5px] font-semibold tracking-[-0.012em] text-[var(--ink)]">
                {PROGRESS.decided}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-course-content=""
                  className="fin-pill-glass inline-flex items-center px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-2)]"
                >
                  {company} · {year}
                </span>
                {!room.unsaved ? (
                  <span className="fin-pill-glass inline-flex items-center gap-1 border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--fin-cash-ink)]">
                    <Check size={12} strokeWidth={2.6} aria-hidden="true" />
                    <span>{LABS.done}</span>
                  </span>
                ) : null}
              </div>
            </div>

            <p data-course-content="" className="text-[15px] leading-[1.55] text-[var(--ink-2)]">
              {PROGRESS.decision(company, calls[0], calls[1] ?? null)}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-[var(--ink-2)]">
                {PROGRESS_COPY.verdictLabel}:
              </span>
              {calls.map((call, idx) => (
                <span
                  key={`${idx}-${call}`}
                  data-course-content=""
                  className={cx(
                    "fin-pill-glass inline-flex items-center px-2.5 py-0.5 text-[13px] font-semibold",
                    idx === 0
                      ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                      : "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]",
                  )}
                >
                  {call}
                </span>
              ))}
            </div>

            <div className="lg-glass-divider border-t pt-4">
              <ul className="space-y-2.5" data-course-content="">
                <li className="flex items-start gap-3 text-[15.5px] leading-[1.5] text-[var(--ink)]">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                  >
                    <Check size={15} strokeWidth={2.6} />
                  </span>
                  <span>{canDo}</span>
                </li>
              </ul>
            </div>

            <div className="lg-glass-divider border-t pt-4">
              {actions}
            </div>
          </section>

          <section
            data-testid="decision-report-card"
            aria-label={LABS.report(company)}
            className="lg-glass-card mt-5 space-y-3 rounded-[20px] p-4 sm:p-5"
          >
            {reportHref ? (
              <div>
                <a
                  href={reportHref}
                  target="_blank"
                  rel="noreferrer"
                  className="lg-btn-glass inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-[16px] px-4 py-2.5 text-left text-[14.5px] font-medium leading-[1.35] text-[var(--ink)] motion-reduce:transition-none"
                >
                  <span>{LABS.report(company)}</span>
                  <ExternalLink size={15} className="shrink-0 text-[var(--muted)]" aria-hidden="true" />
                </a>
              </div>
            ) : null}
            <details className={reportHref ? "group lg-glass-divider border-t pt-2" : "group"}>
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 rounded-[12px] py-1 text-[15.5px] font-semibold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] [&::-webkit-details-marker]:hidden">
                <span>{LABS.findIt}</span>
                <Plus
                  size={18}
                  className="shrink-0 text-[var(--muted)] transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </summary>
              <div className="space-y-3 pb-1 pt-2">
                <p className="text-[14px] leading-[1.55] text-[var(--muted)]">{LABS.findHow}</p>
                <dl className="grid gap-2.5">
                  {practice.find_it.map(({ says, means }) => (
                    <div key={says} className="lg-glass-tile rounded-[14px] px-3.5 py-2.5">
                      <dt data-course-content="" className="text-[15px] font-semibold leading-[1.35] text-[var(--ink)]">
                        {says}
                      </dt>
                      <dd data-course-content="" className="mt-1 text-[14.5px] leading-[1.5] text-[var(--ink-2)]">
                        {means}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </details>
          </section>
        </>
      ) : (
        <div className="mt-5">{actions}</div>
      )}

      {room.unsaved ? (
        <p
          role="status"
          className="mt-4 rounded-[14px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-3.5 py-2.5 text-center text-[13.5px] font-medium leading-[1.45] text-[var(--fin-debt-ink)]"
        >
          {LABS.notSaved}
        </p>
      ) : null}
    </>
  );
}
