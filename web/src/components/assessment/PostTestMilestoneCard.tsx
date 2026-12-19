"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import { classLabUnlockBadge, classLabUnlockNote, RESULT_COPY } from "@/copy/assessment";
import type { PostTestMilestoneView } from "@/generated/api";
import { cn } from "@/lib/cn";

export interface PostTestMilestoneCardProps {
  milestone: PostTestMilestoneView;
  isPrimary?: boolean;
}

const CARD_ACCENT = { "--fin-card-accent": "var(--fin-growth)" } as CSSProperties;
const BTN_PRIMARY =
  "lg-btn-primary inline-flex h-10 shrink-0 items-center justify-center gap-2 px-5 text-[14px] font-medium";
const BTN_GLASS =
  "lg-btn-glass inline-flex h-10 shrink-0 items-center justify-center gap-1.5 px-4 text-[14px] font-medium text-[var(--blue)]";

export function PostTestMilestoneCard({ milestone, isPrimary = false }: PostTestMilestoneCardProps) {
  const badgeText =
    milestone.is_class_gate && milestone.unlocks_class_number
      ? classLabUnlockBadge(milestone.unlocks_class_number)
      : RESULT_COPY.optionalLabBadge;
  const noteText =
    milestone.is_class_gate && milestone.unlocks_class_number
      ? classLabUnlockNote(milestone.unlocks_class_number)
      : RESULT_COPY.optionalLabNote;

  return (
    <section
      data-testid="post-test-milestone"
      aria-label={milestone.title}
      style={CARD_ACCENT}
      className="fin-widget-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1.5">
        <span
          className={cn(
            "fin-pill-glass inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11.5px] font-semibold",
            milestone.is_class_gate
              ? "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink"
              : "border-[var(--glass-border)] text-[var(--muted)]",
          )}
        >
          <BriefcaseBusiness aria-hidden="true" className="size-3.5 shrink-0" />
          {badgeText}
        </span>
        <h3
          data-course-content=""
          className="font-display text-[17px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink)]"
        >
          {milestone.title}
        </h3>
        <p data-course-content="" className="text-[14px] leading-[1.55] text-[var(--ink-2)]">
          {milestone.summary}
        </p>
        <p className="text-[13.5px] leading-[1.5] text-[var(--muted)]">{noteText}</p>
      </div>

      <Link href={milestone.href} className={isPrimary ? BTN_PRIMARY : BTN_GLASS}>
        {RESULT_COPY.startLabPrefix}
        <span data-course-content="">{milestone.title}</span>
        <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
      </Link>
    </section>
  );
}
