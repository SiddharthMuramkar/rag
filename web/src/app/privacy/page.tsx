import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export const metadata: Metadata = {
  title: "Privacy Policy — Diversified",
  description: "How Diversified handles your sign-in details and saved learning progress.",
};

const PRIVACY_SECTIONS = [
  {
    title: "Information we receive",
    body: "When you sign in, we receive basic profile details such as your name and email address to identify your account. We also store your lesson progress, widget state, and assessment attempts so you can pick up where you left off.",
  },
  {
    title: "How we use your data",
    body: "We use your account details solely to authenticate you, persist your learning progress across devices, and keep the service secure. We never sell your personal information.",
  },
  {
    title: "Session cookies",
    body: "Diversified uses essential encrypted cookies to keep you signed in and protect sign-in redirects against tampering. These cookies are strictly required for authentication and are cleared when you sign out.",
  },
] as const;

export default function PrivacyPage() {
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
          <span className="font-medium text-[var(--ink)]">Privacy Policy</span>
        </nav>

        <h1 className="mt-5 font-display text-[clamp(28px,4vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em]">
          Privacy Policy
        </h1>

        <div className="mt-8 space-y-6 border-t border-[var(--rule)] pt-7">
          {PRIVACY_SECTIONS.map((section) => (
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
