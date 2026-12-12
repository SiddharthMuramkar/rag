import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";

export const metadata: Metadata = {
  title: "Terms of Use — Diversified",
  description: "Terms of use for Diversified financial education courses on web and iOS.",
};

const TERMS_SECTIONS = [
  {
    title: "Educational use only",
    body: "Diversified provides structured financial education inspired by Prof. Aswath Damodaran’s publicly available NYU Stern course materials. Nothing on Diversified is investment, financial, tax, or legal advice, and we never recommend buying or selling any security.",
  },
  {
    title: "Your account & deletion",
    body: "You may sign in with Apple, Google, or a 6-digit email verification code so we can save your course progress and lesson checks across sessions on web and iOS. You can permanently delete your account and all saved learning data at any time from your Account menu → Delete account. Please keep your account secure and do not attempt to disrupt, scrape, or abuse the service.",
  },
  {
    title: "iOS notifications & offline features",
    body: "Optional iOS Live Activities, Home Screen widgets, and push notifications are provided solely to display your active lesson progress and alert you when a backgrounded tutor explanation completes. Offline syllabus and calculator tools run locally on your device for personal study.",
  },
  {
    title: "Course content & attribution",
    body: "Original NYU Stern lecture materials remain the intellectual property of Prof. Aswath Damodaran and their respective owners. Interactive lesson visuals, progress tracking, and interface design are provided for your personal, non-commercial study.",
  },
  {
    title: "Service availability",
    body: "We work to keep Diversified reliable and accurate, but lessons and features are provided as-is and may be updated or improved over time without prior notice.",
  },
] as const;

export default function TermsPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 pt-[var(--safe-top)] pb-[var(--safe-bottom)] outline-none"
      >
        <div className="rex-pane-stack">
          <section className="rex-pane pl-[max(var(--pane-inset),var(--safe-left))] pr-[max(var(--pane-inset),var(--safe-right))] py-10 sm:py-14">
            <div className="mx-auto w-full max-w-[740px]">
              <nav
                aria-label="Breadcrumb"
                className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]"
              >
                <Link href="/" className="transition-colors hover:text-[var(--ink)]">
                  Home
                </Link>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
                <span className="font-medium text-[var(--ink)]">Terms of Use</span>
              </nav>

              <h1 className="mt-5 font-display text-[clamp(28px,4vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                Terms of Use
              </h1>
              <p className="mt-3 text-[15px] leading-[1.6] text-[var(--ink-2)]">
                Plain-English terms for studying with Diversified on the web and iOS.
              </p>
              <p className="mt-2 font-mono text-[12px] text-[var(--muted)]">
                Last updated December 2026
              </p>

              <div className="mt-8 space-y-6 border-t border-[var(--rule)] pt-7">
                {TERMS_SECTIONS.map((section) => (
                  <section key={section.title}>
                    <h2 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      {section.title}
                    </h2>
                    <p className="mt-2 text-[14.5px] leading-[1.65] text-[var(--ink-2)]">
                      {section.body}
                    </p>
                  </section>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
