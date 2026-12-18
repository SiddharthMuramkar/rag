import { BookOpen, ClipboardCheck, MessageCircleQuestion, SlidersHorizontal, SquareCheck, type LucideIcon } from "lucide-react";
import { HOW_IT_WORKS } from "@/copy/landing";
import { LandingSection } from "./Section";

// Ported from aed6411 GoldenLoopStrip: the same calm numbered strip, five plain steps.
const STEP_ICONS: readonly LucideIcon[] = [
  BookOpen,
  SlidersHorizontal,
  MessageCircleQuestion,
  SquareCheck,
  ClipboardCheck,
];

export function HowItWorks() {
  return (
    <LandingSection id="how-it-works" heading={HOW_IT_WORKS.heading} intro={HOW_IT_WORKS.intro}>
      <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {HOW_IT_WORKS.steps.map((step, index) => {
          const Icon = STEP_ICONS[index] ?? BookOpen;
          return (
            <li key={step.title} className="flex flex-col gap-3">
              <div className="inline-flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--pane)] text-[var(--ink)]"
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="text-[13.5px] font-semibold text-[var(--muted)]">{index + 1}</span>
              </div>
              <div className="flex flex-1 flex-col rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5">
                <h3 className="font-display text-[17.5px] font-semibold leading-[1.25] text-[var(--ink)]">
                  {step.title}
                </h3>
                <p className="mt-2 text-[15px] leading-[1.58] text-[var(--ink-2)]">{step.body}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </LandingSection>
  );
}
