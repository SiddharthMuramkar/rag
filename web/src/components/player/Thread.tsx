"use client";

// The conversation with the tutor about the step on screen.

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { ClassroomTurn, PictureRef } from "@/generated/classroom";
import type { StepNumber } from "@/generated/lesson-steps";
import { SceneView } from "@/components/scene/SceneView";
import { PLAYER } from "@/copy/player";
import { normalizeSourceRefs } from "@/lib/citations";
import { lessonHref } from "@/lib/links";
import { spokenText } from "@/lib/spokenText";
import type { Conversation } from "./useAsking";
import { useOtherStep } from "./useOtherStep";
import { bringIntoView } from "./useRoomPage";
import { Words } from "./Words";

/** A live picture from another lesson, brought into the chat because it fits the question. */
function GuestPicture({ picture }: { picture: PictureRef }) {
  const other = useOtherStep(picture);
  if (!other) return null;
  return (
    <div className="pl-guest lg-glass-card min-w-0 overflow-hidden rounded-[18px] p-2.5 sm:p-3">
      <SceneView scene={other.step.scene} />
      <small className="mt-2 block px-1 text-[13px] leading-[1.45] text-[var(--muted)]">
        {PLAYER.fromPicture}{" "}
        <Link
          href={lessonHref(picture.session_id)}
          data-course-content=""
          className="font-medium text-[var(--blue)] underline underline-offset-[3px] transition-colors hover:text-[var(--ink)] motion-reduce:transition-none"
        >
          {other.course ? `${other.course}: ` : ""}
          {other.step.title}
        </Link>
      </small>
    </div>
  );
}

export interface TutorMessageProps {
  turn: ClassroomTurn;
  last?: boolean;
  onAsk?: (q: string) => void;
  onOpenSources?: (focusedKey?: string) => void;
  onLook?: () => void;
  onOpenBreakdown?: (turnId: string) => void;
}

function BreakdownIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
      <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
    </svg>
  );
}

/** What they asked, with who's speaking said aloud, because only its place on the page shows that. */
export function LearnerBubble({ children }: { children: string }) {
  return (
    <p
      data-testid="learner-message"
      className="pl-mine lg-glass-tint max-w-[85%] justify-self-end whitespace-pre-wrap break-words rounded-[18px] rounded-br-[6px] px-4 py-2.5 text-[15px] leading-[1.52] text-[var(--ink)] shadow-[var(--glass-inner-glow),var(--glass-shadow-sm)]"
    >
      <span className="sr-only">{PLAYER.youAsked}</span>
      <span data-course-content="">{children}</span>
    </p>
  );
}

function Reply({ turn, last = false, onAsk, onOpenSources, onLook, onOpenBreakdown }: TutorMessageProps) {
  const { answer, sources } = turn;
  const turnSources = normalizeSourceRefs(sources);
  const primary = turnSources[0];
  return (
    <article
      data-testid="tutor-message"
      className="pl-tutor min-w-0 rounded-[14px] border border-[var(--rule)] bg-[var(--fill-soft)] p-3.5 forced-colors:border-[CanvasText] sm:px-4 sm:py-3.5"
    >
      <span className="sr-only">{PLAYER.tutorSaid}</span>
      <div data-course-content="" className="grid min-w-0 gap-2.5">
        <Words paragraphs={answer.say} />
      </div>
      {answer.breakdown && onOpenBreakdown ? (
        <button
          type="button"
          data-testid="open-breakdown-button"
          data-action="breakdown"
          onClick={() => onOpenBreakdown(turn.turn_id)}
          className="pl-look lg-glass-pill lg-pill lg-glass-tint inline-flex min-h-[44px] min-w-[44px] max-w-full cursor-pointer items-center gap-2 justify-self-start px-4 py-2 text-left text-[14px] font-medium leading-[1.35] text-[var(--blue-deep)] transition-[background,color,box-shadow,transform] duration-150 hover:text-[var(--ink)] active:scale-[0.985] forced-colors:border-[1.5px] forced-colors:border-[ButtonText] motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          <BreakdownIcon />
          <span>{PLAYER.openBreakdown}</span>
        </button>
      ) : null}
      {last && onLook && answer.moves.length ? (
        <button
          type="button"
          onClick={onLook}
          className="pl-look lg-glass-pill lg-pill lg-glass-tint inline-flex min-h-[44px] min-w-[44px] max-w-full cursor-pointer items-center gap-2 justify-self-start px-4 py-2 text-left text-[14px] font-medium leading-[1.35] text-[var(--blue-deep)] transition-[background,color,box-shadow,transform] duration-150 hover:text-[var(--ink)] active:scale-[0.985] forced-colors:border-[1.5px] forced-colors:border-[ButtonText] motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <path d="M8 12.5V3.5M4 7.5 8 3.5l4 4" />
          </svg>
          {PLAYER.seePicture}
        </button>
      ) : null}
      {answer.picture ? <GuestPicture picture={answer.picture} /> : null}
      {primary ? (
        onOpenSources ? (
          <button
            type="button"
            data-testid="turn-source-trigger"
            onClick={() => onOpenSources(primary.key)}
            className="lg-glass-pill inline-flex min-h-[44px] min-w-[44px] max-w-full cursor-pointer items-center gap-1.5 justify-self-start px-3.5 py-2 text-left text-[13px] font-medium leading-[1.35] text-[var(--muted)] transition-[background,color,box-shadow] duration-150 hover:[background:var(--glass-bg-hover)] hover:text-[var(--ink)] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none"
          >
            <span className="shrink-0 font-semibold text-[var(--blue-deep)]">
              {turnSources.length > 1 ? PLAYER.sourcesLabel(turnSources.length) : PLAYER.sourceLabel}
            </span>
            <span aria-hidden="true" className="shrink-0 text-[var(--line-strong)]">
              ·
            </span>
            <span data-course-content="" className="truncate">
              {primary.title}
            </span>
          </button>
        ) : (
          <small className="text-[13px] leading-[1.45] text-[var(--muted)]">
            {turnSources.length > 1 ? PLAYER.sourcesLabel(turnSources.length) : PLAYER.sourceLabel}
            {" · "}
            <span data-course-content="">{primary.title}</span>
          </small>
        )
      ) : null}
      {last && onAsk && answer.next_questions.length ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {answer.next_questions.map((q) => (
            <button
              key={q}
              type="button"
              data-course-content=""
              onClick={() => onAsk(q)}
              className="lg-glass-pill lg-pill inline-flex min-h-[44px] min-w-[44px] max-w-full cursor-pointer items-center px-4 py-2 text-left text-[14.5px] font-medium leading-[1.35] text-[var(--ink)] transition-[background,color,box-shadow,transform] duration-150 hover:[background:var(--glass-bg-hover)] hover:text-[var(--blue-deep)] hover:shadow-[var(--glass-inner-glow),var(--glass-shadow-md)] active:scale-[0.985] [unicode-bidi:plaintext] forced-colors:border-[1.5px] forced-colors:border-[ButtonText] motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              {q}
            </button>
          ))}
        </div>
      ) : null}
    </article>
  );
}

/** One completed learner-tutor exchange styled in Liquid Glass. */
export function TutorMessage({ turn, last = false, onAsk, onOpenSources, onLook, onOpenBreakdown }: TutorMessageProps) {
  return (
    <div className="grid min-w-0 gap-3">
      {turn.question.trim() ? <LearnerBubble>{turn.question}</LearnerBubble> : null}
      <Reply
        turn={turn}
        last={last}
        onAsk={onAsk}
        onOpenSources={onOpenSources}
        onLook={onLook}
        onOpenBreakdown={onOpenBreakdown}
      />
    </div>
  );
}

export interface ThreadProps {
  room: Conversation;
  step: StepNumber;
  onOpenSources?: (focusedKey?: string) => void;
  /** Goes back up to the widget, for when the tutor has moved it. */
  onLook?: () => void;
  /** Opens a specific breakdown turn inside VisualPane and scrolls it into view on phones. */
  onOpenBreakdown?: (turnId: string) => void;
  onSay: (words: string) => void;
}

export function Thread({ room, step, onOpenSources, onLook, onOpenBreakdown, onSay }: ThreadProps) {
  const turns = room.turns.filter((t) => t.step === step);
  const asking = room.asking?.step === step ? room.asking : null;
  const trouble = room.trouble?.step === step ? room.trouble : null;
  const end = useRef<HTMLDivElement>(null);
  const count = turns.length;
  const newest = turns.at(-1);
  // What the conversation ends with: a question on its way, one that went wrong, or a reply.
  const last = asking ? `asking ${asking.id}` : trouble ? `trouble ${trouble.id}` : `said ${newest?.client_turn_id}`;
  const isTheirs = room.latest !== null && last.endsWith(` ${room.latest}`);
  const seen = useRef(last);
  useEffect(() => {
    if (seen.current === last) return;
    seen.current = last;
    // Only what they've just asked moves the page. What was said on an earlier visit is simply there.
    if (!isTheirs) return;
    bringIntoView(end.current, "center");
    // A reply grows word by word. Someone who listens gets it once, when it's whole.
    if (trouble) onSay(spokenText(trouble.simpler));
    else if (!asking && newest) {
      const prose = spokenText(newest.answer.say.join(" "));
      onSay(newest.answer.breakdown ? `${PLAYER.breakdownReady} ${prose}`.trim() : prose);
    }
  }, [asking, isTheirs, last, newest, onSay, trouble]);
  const status = asking?.status;
  useEffect(() => { if (status) onSay(status); }, [onSay, status]);
  if (!count && !asking && !trouble) return null;
  return (
    <section className="pl-thread min-w-0" aria-label={PLAYER.talk}>
      {turns.map((t, i) => (
        <TutorMessage
          key={t.turn_id}
          turn={t}
          last={i === count - 1 && !asking}
          onAsk={(q) => room.ask("ask", q)}
          onOpenSources={onOpenSources}
          onLook={onLook}
          onOpenBreakdown={onOpenBreakdown}
        />
      ))}
      {asking ? (
        <div className="grid min-w-0 gap-3" data-testid="pending-turn">
          <LearnerBubble>{asking.question}</LearnerBubble>
          <article
            data-testid={asking.say.length ? "streaming-tutor-message" : undefined}
            className="pl-tutor min-w-0 rounded-[14px] border border-[var(--rule)] bg-[var(--fill-soft)] p-3.5 forced-colors:border-[CanvasText] sm:px-4 sm:py-3.5"
          >
            {asking.say.length ? (
              <div className="grid min-w-0 gap-2.5">
                <div data-course-content="" className="grid min-w-0 gap-2.5">
                  <Words paragraphs={asking.say} />
                </div>
                {asking.status ? (
                  <span
                    data-testid="tutor-secondary-status"
                    className="pl-wait text-[13px] leading-[1.45] text-[var(--muted)]"
                  >
                    <i aria-hidden="true" className="shrink-0 motion-reduce:animate-none" />
                    {asking.status}
                  </span>
                ) : null}
              </div>
            ) : (
              <span data-testid="tutor-thinking" className="pl-wait text-[14.5px] leading-[1.45] text-[var(--muted)]">
                <i aria-hidden="true" className="shrink-0 motion-reduce:animate-none" />
                {asking.status}
              </span>
            )}
          </article>
        </div>
      ) : null}
      {trouble ? (
        <div className="grid min-w-0 gap-3">
          <LearnerBubble>{trouble.question}</LearnerBubble>
          <article
            data-testid="tutor-message"
            className="pl-tutor min-w-0 rounded-[14px] border border-[var(--rule)] bg-[var(--fill-soft)] p-3.5 forced-colors:border-[CanvasText] sm:px-4 sm:py-3.5"
          >
            <span className="sr-only">{PLAYER.tutorSaid}</span>
            <p data-course-content="">{trouble.simpler}</p>
          </article>
          <p
            className="pl-note lg-glass-tint rounded-[16px] shadow-[var(--glass-inner-glow),var(--glass-shadow-sm)] [--glass-tint:var(--fin-debt)] [--glass-tint-ink:var(--fin-debt-ink)]"
            role="alert"
          >
            {trouble.message}
            {trouble.again ? (
              <>
                {" "}
                <button type="button" onClick={room.retryAsk}>
                  {PLAYER.retry}
                </button>
              </>
            ) : null}
          </p>
        </div>
      ) : null}
      <div ref={end} />
    </section>
  );
}
