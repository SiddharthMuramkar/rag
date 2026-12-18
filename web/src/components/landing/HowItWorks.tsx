import {
  BookOpen,
  Check,
  ClipboardCheck,
  MessageCircleQuestion,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { HOW_IT_WORKS } from "@/copy/landing";
import { cn } from "@/lib/cn";
import { CARD_CLASS, LandingSection } from "./Section";

const STEP_ICONS: readonly LucideIcon[] = [
  BookOpen,
  SlidersHorizontal,
  MessageCircleQuestion,
  ClipboardCheck,
];

export function HowItWorks() {
  return (
    <LandingSection
      id="how-it-works"
      divider
      heading={HOW_IT_WORKS.heading}
      intro={HOW_IT_WORKS.intro}
    >
      <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {HOW_IT_WORKS.steps.map((step, index) => {
          const Icon = STEP_ICONS[index] ?? BookOpen;
          const stepNumber = String(index + 1).padStart(2, "0");
          return (
            <li
              key={step.title}
              data-testid="how-it-works-step"
              className={cn(CARD_CLASS, "flex flex-col")}
            >
              <div className="flex items-center justify-between gap-3">
                <span
                  aria-hidden="true"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--pane)] text-[var(--ink)]"
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span
                  aria-hidden="true"
                  className="public-num font-mono text-[13px] font-medium text-[var(--muted)]"
                >
                  {stepNumber}
                </span>
              </div>
              <h3 className="mt-5 font-display text-[18px] font-semibold leading-[1.25] tracking-[-0.02em] text-[var(--ink)]">
                {step.title}
              </h3>
              <p className="mt-2 text-[15px] leading-[1.6] text-[var(--ink-2)]">{step.body}</p>
            </li>
          );
        })}
      </ol>

      <div className="mt-6 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] px-5 py-4 sm:px-6 sm:py-5">
        <p className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
          {HOW_IT_WORKS.trustHeading}
        </p>
        <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-6">
          {HOW_IT_WORKS.trust.map((point) => (
            <li
              key={point}
              className="flex items-start gap-2.5 text-[14.5px] leading-[1.55] text-[var(--ink-2)]"
            >
              <Check
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--positive)]"
                strokeWidth={2.25}
                aria-hidden="true"
              />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>
    </LandingSection>
  );
}
