import { FAQ_HEADING, FAQ_INTRO, faqItems } from "@/copy/landing";
import { COURSE_TOTALS } from "@/generated/courseOutline";

export function Faq() {
  const items = faqItems(COURSE_TOTALS);
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="scroll-mt-20 px-4 py-14 sm:px-6 sm:py-20"
    >
      <div className="mx-auto w-full max-w-[1160px] border-t border-[var(--rule)] pt-14 sm:pt-16">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,0.36fr)_minmax(0,0.64fr)] lg:gap-12">
          <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            <h2
              id="faq-heading"
              className="font-display text-[clamp(26px,3.2vw,40px)] font-semibold leading-[1.1] tracking-[-0.03em] text-[var(--ink)]"
            >
              {FAQ_HEADING}
            </h2>
            <p className="mt-3 max-w-[36ch] text-[16px] leading-[1.6] text-[var(--ink-2)]">
              {FAQ_INTRO}
            </p>
          </div>

          <div className="min-w-0 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
            {items.map((item) => (
              <details key={item.question} className="group" data-testid="faq-item">
                <summary className="flex min-h-[56px] w-full cursor-pointer list-none items-center justify-between gap-4 rounded-md py-4 text-left text-[17px] font-semibold leading-[1.38] text-[var(--ink)] transition-colors hover:text-[var(--blue)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0">{item.question}</span>
                  <span
                    aria-hidden="true"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] text-[18px] leading-none text-[var(--muted)] transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none"
                  >
                    +
                  </span>
                </summary>
                <p className="max-w-[60ch] pb-5 pr-8 text-[15.5px] leading-[1.65] text-[var(--ink-2)]">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
