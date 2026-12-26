import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StudioPillLink } from "@/components/brand/BrandMark";
import {
  ClinicPaymentDemo,
  type ClinicShowcaseItem,
} from "@/components/landing/ClinicPaymentDemo";
import { ClosingCtaBand } from "@/components/landing/ClosingCtaBand";
import { PageHeroBand } from "@/components/landing/PageHeroBand";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { Rich } from "@/components/scene/kit";
import { SceneView } from "@/components/scene/SceneView";
import { BRAND } from "@/copy/glass/strings";
import {
  BETA_VALUATOR_HREF,
  COURSE_STATS,
  CURRICULUM_HREF,
  FIRST_LESSON_HREF,
  lessonHref,
} from "@/lib/curriculum/courseCatalog";
import { loadLesson } from "@/lib/lessons";

const PAGE_TITLE = `How It Works — Learn Finance by Doing | ${BRAND.name}`;
const PAGE_DESCRIPTION =
  "Follow one clinic from an unpaid invoice to a business valuation. Try real interactive lesson pictures and see how the guided tutor helps when you get stuck.";

const CLINIC_LESSON_ID = "1_01_financial_statements_overview";
const VALUATION_CLINIC_LESSON_ID = "5_03_risk_free_rate";

const SCENE_FRAME_CLASS =
  "min-[640px]:[&_.scene]:h-auto! min-[640px]:[&_.scene-canvas]:flex-none! min-[640px]:[&_.scene-canvas]:h-[244px]!";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/how-it-works" },
  openGraph: {
    siteName: BRAND.name,
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: "/how-it-works",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

export default async function HowItWorksPage() {
  const [clinicLesson, valuationLesson] = await Promise.all([
    loadLesson(CLINIC_LESSON_ID),
    loadLesson(VALUATION_CLINIC_LESSON_ID),
  ]);

  const invoiceStep = clinicLesson?.steps[0];
  const statementsStep = clinicLesson?.steps[1];
  const valuationStep = valuationLesson?.steps[0];

  if (!clinicLesson || !invoiceStep || !statementsStep || !valuationLesson || !valuationStep) {
    throw new Error(
      "The How It Works walkthrough requires the clinic overview and valuation lessons to be published.",
    );
  }

  const companionScenes: readonly ClinicShowcaseItem[] = [
    {
      id: "clinic-three-pages",
      label: "Three financial pages",
      badge: "Neighborhood Clinic · Same Month",
      description: [
        "No single page tells the whole story of your clinic's month, so accountants write three: an income statement, a balance sheet, and a cash flow statement.",
        "Switch between the three pages in the picture to see how the exact same month looks from each angle.",
      ],
      scene: statementsStep.scene,
      lessonHref: lessonHref(clinicLesson.session_id, statementsStep.step),
      lessonLabel: "Try this step in the lesson",
    },
  ];

  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader at="how-it-works" />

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
            className="rex-pane px-[var(--pane-inset)] py-[clamp(1.75rem,3vw,2.5rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px] space-y-4">
              <h2
                id="clinic-payment-heading"
                className="font-display text-[clamp(1.5rem,2.4vw,1.875rem)] font-semibold tracking-[-0.02em] [text-wrap:balance]"
              >
                Try the invoice
              </h2>
              <ClinicPaymentDemo scene={invoiceStep.scene} extraScenes={companionScenes} />
            </div>
          </section>

          <section
            aria-labelledby="tutor-practice-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(1.75rem,3vw,2.5rem)]"
          >
            <div className="mx-auto grid w-full max-w-[1240px] gap-6 lg:grid-cols-2 lg:items-start">
              <div className="max-w-prose space-y-3">
                <h2
                  id="tutor-practice-heading"
                  className="font-display text-[clamp(1.5rem,2.4vw,1.875rem)] font-semibold tracking-[-0.02em] [text-wrap:balance]"
                >
                  Get help where you get stuck
                </h2>
                <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
                  Ask your question or tap &ldquo;I don&apos;t understand.&rdquo; The guided tutor
                  can walk through the numbers with an interactive picture, offer a simpler
                  explanation of a term, or take you back to an earlier idea. Then you try a quick
                  check before the 5-question short test.
                </p>
              </div>

              <div className="lg-glass-card space-y-4 self-start rounded-2xl p-5 text-[15px] leading-relaxed sm:p-6">
                <div className="space-y-2">
                  <p className="font-semibold text-[var(--ink)]">
                    &ldquo;Does getting paid count as another sale?&rdquo;
                  </p>
                  <p className="text-[var(--ink-2)]">
                    You already counted the work when you did it. When the payment comes in, the
                    money moves from the amount you&apos;re owed into the bank.
                  </p>
                </div>

                {invoiceStep.simpler ? (
                  <div className="border-t lg-glass-divider pt-3.5">
                    <p className="text-[12px] font-semibold text-[var(--muted)]">
                      Tapped &ldquo;I don&apos;t understand&rdquo;
                    </p>
                    <p
                      data-course-content=""
                      className="mt-1.5 text-[14px] leading-relaxed text-[var(--ink-2)]"
                    >
                      <Rich text={invoiceStep.simpler} />
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          <section
            aria-labelledby="clinic-valuation-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(1.75rem,3vw,2.5rem)]"
          >
            <div className="mx-auto grid w-full max-w-[1240px] gap-6 lg:grid-cols-12 lg:items-start">
              <div className="space-y-4 lg:col-span-5">
                <span className="lg-glass-pill inline-flex items-center gap-2 px-3 py-1 text-[12px] font-medium text-[var(--ink)]">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--fin-equity)]" />
                  <span>Neighborhood Clinic · Valuation</span>
                </span>

                <h2
                  id="clinic-valuation-heading"
                  className="font-display text-[clamp(1.5rem,2.4vw,1.875rem)] font-semibold tracking-[-0.02em] [text-wrap:balance]"
                >
                  Work out what the clinic could be worth
                </h2>

                <p className="max-w-prose text-[14.5px] leading-relaxed text-[var(--ink-2)]">
                  Next, scale that same clinic scenario up to full annual estimates to see how much
                  cash it could earn and what those future payments are worth today. Try a range of
                  assumptions, then follow the same steps with your own numbers.
                </p>

                <p className="max-w-prose text-[14.5px] leading-relaxed text-[var(--ink-2)]">
                  Move the safe rate slider in this live valuation picture to watch how a clinic
                  earning $90,000 a year changes fair value even when nothing inside the clinic
                  changes.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <StudioPillLink href={BETA_VALUATOR_HREF} variant="primary">
                    Open the valuation workbench
                  </StudioPillLink>
                  <Link
                    href={lessonHref(valuationLesson.session_id)}
                    className="group inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink)] transition-opacity hover:opacity-80"
                  >
                    <span>Open this valuation lesson</span>
                    <ArrowRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                    />
                  </Link>
                </div>

                <p className="text-sm text-[var(--ink-3)]">
                  The lessons draw on Prof. Aswath Damodaran&apos;s lectures, slides, and practice
                  questions — including {COURSE_STATS.professorQuestions} of his own questions
                  across {COURSE_STATS.tests} five-question short tests.
                </p>
              </div>

              <div data-course-content="" className={`min-w-0 lg:col-span-7 ${SCENE_FRAME_CLASS}`}>
                <SceneView scene={valuationStep.scene} />
              </div>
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
                guided lessons of {COURSE_STATS.stepsPerLesson} steps, {COURSE_STATS.pictures}{" "}
                interactive pictures across {COURSE_STATS.pictureKinds} kinds, and{" "}
                {COURSE_STATS.tests} five-question short tests ({COURSE_STATS.questions} questions,{" "}
                {COURSE_STATS.professorQuestions} of them Prof. Damodaran&apos;s own) across{" "}
                {COURSE_STATS.courses} connected courses.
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
