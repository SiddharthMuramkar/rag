import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";

export const metadata: Metadata = {
  title: "Terms of Use — Diversified",
  description: "Terms of use for Diversified financial education courses.",
};

const TERMS_SECTIONS = [
  {
    title: "Educational use only",
    body: "Diversified provides structured financial education inspired by Prof. Aswath Damodaran’s publicly available NYU Stern course materials. Nothing on Diversified is investment, financial, tax, or legal advice, and we never recommend buying or selling any security.",
  },
  {
    title: "Your account",
    body: "You sign in with your Google account so we can sync your course progress and lesson checks across sessions. Please keep your account credentials secure and do not attempt to disrupt, scrape, or abuse the service.",
  },
  {
    title: "Course content & attribution",
    body: "Original NYU Stern lecture materials remain the intellectual property of Prof. Aswath Damodaran and their respective owners. Interactive lesson tooling, progress tracking, and interface design are provided for your personal, non-commercial study.",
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

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <div className="rex-pane-stack">
          <section className="rex-pane px-[var(--pane-inset)] py-10 sm:py-14">
            <div className="mx-auto w-full max-w-[740px]">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:text-[var(--ink)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to sign in</span>
              </Link>

              <h1 className="mt-5 font-display text-[clamp(28px,4vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                Terms of Use
              </h1>
              <p className="mt-3 text-[15px] leading-[1.6] text-[var(--ink-2)]">
                Plain-English terms for studying with Diversified.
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
