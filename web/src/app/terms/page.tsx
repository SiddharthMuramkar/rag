import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export const metadata: Metadata = {
  title: "Terms of Use — Diversified",
  description: "Terms of use for Diversified financial education.",
};

const TERMS_SECTIONS = [
  {
    title: "Educational use only",
    body: "Diversified provides structured financial education. Nothing on Diversified is investment, financial, tax, or legal advice, and we never recommend buying or selling any security.",
  },
  {
    title: "Your account",
    body: "You sign in so we can save your progress, mastery records, and assessments across sessions. Please keep your account secure and do not attempt to disrupt or abuse the service.",
  },
  {
    title: "Service availability",
    body: "We work to keep Diversified reliable and accurate; lessons and features are provided as-is and may be updated over time.",
  },
] as const;

export default function TermsPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 h-[54px] w-full">
        <div className="mx-auto flex h-full w-full max-w-[1120px] items-center justify-between gap-4 px-5">
          <Link href="/" className="inline-flex items-center">
            <DiversifiedLogo compact />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[740px] flex-1 px-5 py-12 outline-none">
        <nav aria-label="Breadcrumb" className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]">
          <Link href="/" className="transition-colors hover:text-[var(--ink)]">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
          <span className="font-medium text-[var(--ink)]">Terms of Use</span>
        </nav>

        <h1 className="mt-5 font-display text-[clamp(28px,4vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em]">
          Terms of Use
        </h1>

        <div className="mt-8 space-y-6 border-t border-[var(--rule)] pt-7">
          {TERMS_SECTIONS.map((section) => (
            <section key={section.title}>
              <h2 className="font-display text-[19px] font-semibold tracking-[-0.02em]">
                {section.title}
              </h2>
              <p className="mt-2 text-[14.5px] leading-[1.65] text-[var(--ink-2)]">
                {section.body}
              </p>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
