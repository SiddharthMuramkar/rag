import { COURSE_TOTALS } from "@/generated/courseOutline";
import { FAQ_HEADING, faqItems } from "@/copy/landing";
import { LandingSection } from "./Section";

export function Faq() {
  const items = faqItems(COURSE_TOTALS);
  return (
    <LandingSection id="faq" heading={FAQ_HEADING}>
      <div className="divide-y divide-[var(--rule)] rounded-[16px] border border-[var(--rule)] bg-[var(--paper)]">
        {items.map((item) => (
          <details key={item.question} className="group" data-testid="faq-item">
            <summary className="block cursor-pointer list-none px-5 py-4 text-[17px] font-semibold leading-[1.4] text-[var(--ink)] [&::-webkit-details-marker]:hidden">
              <span className="flex items-start justify-between gap-4">
                <span>{item.question}</span>
                <span
                  aria-hidden="true"
                  className="mt-0.5 text-[20px] leading-none text-[var(--muted)] transition-transform group-open:rotate-45 motion-reduce:transition-none"
                >
                  +
                </span>
              </span>
            </summary>
            <p className="max-w-[48rem] px-5 pb-4 text-[16px] leading-[1.65] text-[var(--ink-2)]">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </LandingSection>
  );
}
