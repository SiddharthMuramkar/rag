import type { Metadata } from "next";
import { StudioPillLink } from "@/components/brand/BrandMark";
import { ClinicPaymentDemo } from "@/components/landing/ClinicPaymentDemo";
import { ClosingCtaBand } from "@/components/landing/ClosingCtaBand";
import { PageHeroBand } from "@/components/landing/PageHeroBand";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import {
  BETA_VALUATOR_HREF,
  COURSE_STATS,
  CURRICULUM_HREF,
  FIRST_LESSON_HREF,
} from "@/lib/curriculum/courseCatalog";

const PAGE_TITLE = "How It Works — Learn Finance by Doing | Diversified";
const PAGE_DESCRIPTION =
  "Follow one clinic from an unpaid invoice to a business valuation. Try an interactive example and see how the guided tutor helps when you get stuck.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/how-it-works" },
  openGraph: {
    siteName: "Diversified",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: "/how-it-works",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function HowItWorksPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          <PageHeroBand
            crumb="How It Works"
            eyebrow="Interactive walkthrough"
            title="Your clinic made a profit."
            titleAccent="Where did the cash go?"
            lead="Start with one unpaid invoice. Change when it gets paid, see what moves, then use the same idea to understand a business."
            primaryAction={{
              label: "Start Course 1: Accounting",
              href: FIRST_LESSON_HREF,
              showBars: true,
            }}
            secondaryAction={{
              label: "Browse All 7 Courses",
              href: CURRICULUM_HREF,
            }}
          />

          <section
            aria-labelledby="clinic-payment-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,3.5rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px] space-y-5">
              <h2
                id="clinic-payment-heading"
                className="font-display text-3xl font-semibold tracking-tight"
              >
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
                <h2
                  id="tutor-practice-heading"
                  className="font-display text-3xl font-semibold tracking-tight"
                >
                  Get help where you get stuck
                </h2>
                <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">
                  Ask your question or tap &ldquo;I don&apos;t understand.&rdquo; The guided tutor
                  can walk through the numbers with an interactive visual, offer a simpler
                  explanation of a term, or take you back to an earlier idea. Then you try a new
                  example before the short test.
                </p>
              </div>
              <div className="space-y-2 self-start rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 text-[15px] leading-relaxed sm:p-5">
                <p className="font-semibold">
                  &ldquo;Does getting paid count as another sale?&rdquo;
                </p>
                <p className="text-[var(--ink-2)]">
                  You already counted the work when you did it. When the payment comes in, the money
                  moves from the amount you&apos;re owed into the bank.
                </p>
              </div>
            </div>
          </section>

          <section
            aria-labelledby="clinic-valuation-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,3.5rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px] space-y-4">
              <h2
                id="clinic-valuation-heading"
                className="font-display text-3xl font-semibold tracking-tight"
              >
                Work out what the clinic could be worth
              </h2>
              <p className="max-w-prose text-[15px] leading-relaxed text-[var(--ink-2)]">
                Next, scale that same clinic scenario up to full annual estimates to see how much
                cash it could earn and what those future payments are worth today. Try a range of
                assumptions, then follow the same steps with your own numbers.
              </p>
              <div className="flex flex-wrap gap-2">
                <StudioPillLink href={BETA_VALUATOR_HREF} variant="primary">
                  Open the valuation workbench
                </StudioPillLink>
              </div>
              <p className="text-sm text-[var(--ink-3)]">
                The lessons draw on Aswath Damodaran&apos;s lectures, slides and practice questions.
              </p>
            </div>
          </section>

          <ClosingCtaBand
            eyebrow="Ready to begin?"
            eyebrowHref={CURRICULUM_HREF}
            title="Learn finance by doing."
            titleGradient="One plain-English step at a time."
            description={
              <p>
                Start with Course 1: Accounting and work your way through {COURSE_STATS.lessons}{" "}
                guided lessons and {COURSE_STATS.tests} short tests across {COURSE_STATS.courses}{" "}
                connected courses.
              </p>
            }
            primaryAction={{
              label: "Start Course 1: Accounting",
              href: FIRST_LESSON_HREF,
              showBars: true,
            }}
            secondaryAction={{
              label: "Browse All 7 Courses",
              href: CURRICULUM_HREF,
            }}
            headingSize="editorial"
          />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
