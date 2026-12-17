import type { Metadata } from "next";
import { StudioPillLink } from "@/components/brand/BrandMark";
import { ClinicPaymentDemo } from "@/components/landing/ClinicPaymentDemo";
import { PageHeroBand } from "@/components/landing/PageHeroBand";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { BETA_VALUATOR_HREF, lessonHref } from "@/lib/course/routes";

export const metadata: Metadata = {
  title: "How It Works — Learn Finance by Doing · Diversified",
  description:
    "Follow one clinic from an unpaid invoice to a business valuation. Try an exercise and see how the tutor helps when you get stuck.",
};

export default function HowItWorksPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          <PageHeroBand
            crumb="How It Works"
            eyebrow="Clinic example"
            title="Your clinic made a profit."
            titleAccent="Where did the cash go?"
            lead="Start with one unpaid invoice. Change when it gets paid, see what moves, then use the same idea to understand a business."
            primaryAction={{
              label: "Start Accounting",
              href: lessonHref("accounting", "acc-01-financial-statements-overview"),
              showBars: true,
            }}
            secondaryAction={{ label: "Browse courses", href: "/curriculum" }}
          />

          <section
            aria-labelledby="clinic-payment-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,3.5rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px] space-y-5">
              <h2 id="clinic-payment-heading" className="font-display text-3xl font-semibold tracking-tight">
                Try the invoice
              </h2>
              <ClinicPaymentDemo />
            </div>
          </section>

          <section
            aria-labelledby="tutor-practice-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,3.5rem)]"
          >
            <div className="mx-auto grid w-full max-w-[1240px] gap-6 lg:grid-cols-2">
              <div className="max-w-prose space-y-3">
                <h2 id="tutor-practice-heading" className="font-display text-3xl font-semibold tracking-tight">
                  Get help where you get stuck
                </h2>
                <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">
                  Ask your question or tap “I don’t understand.” The tutor can walk through the numbers,
                  explain a term or take you back to an earlier idea. Then you try a new example before the lesson test.
                </p>
              </div>
              <div className="space-y-2 self-start rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 text-[15px] leading-relaxed sm:p-5">
                <p className="font-semibold">“Does getting paid count as another sale?”</p>
                <p className="text-[var(--ink-2)]">
                  You already counted the work when you did it. When the payment comes in,
                  the money moves from the amount you’re owed into the bank.
                </p>
              </div>
            </div>
          </section>

          <section
            aria-labelledby="clinic-valuation-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,3.5rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px] space-y-4">
              <h2 id="clinic-valuation-heading" className="font-display text-3xl font-semibold tracking-tight">
                Work out what the clinic could be worth
              </h2>
              <p className="max-w-prose text-[15px] leading-relaxed text-[var(--ink-2)]">
                A few years later, use the clinic’s accounts to estimate how much cash it could earn
                and what those future payments are worth today. Try a range of assumptions, then
                follow the same steps with your own numbers.
              </p>
              <div className="flex flex-wrap gap-2">
                <StudioPillLink href={BETA_VALUATOR_HREF} variant="primary">
                  Open the valuation workbench
                </StudioPillLink>
              </div>
              <p className="text-sm text-[var(--ink-3)]">
                The lessons draw on Aswath Damodaran’s lectures, slides and practice questions.
              </p>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
