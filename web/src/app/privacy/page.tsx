import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";

export const metadata: Metadata = {
  title: "Privacy Policy — Diversified",
  description: "How Diversified handles your sign-in details and course progress.",
};

const PRIVACY_SECTIONS = [
  {
    title: "Information we receive",
    body: "When you sign in with Google, we receive basic profile details such as your name and email address to identify your account. We also store your course progress and lesson quiz completions so you can pick up where you left off.",
  },
  {
    title: "How we use your data",
    body: "We use your account details solely to authenticate you, save your learning progress across devices, and keep the service secure. We never sell your personal information or send marketing spam.",
  },
  {
    title: "Session cookies",
    body: "Diversified uses essential encrypted cookies to keep you signed in and protect sign-in redirects against tampering. These cookies are strictly required for authentication and are cleared when you sign out.",
  },
  {
    title: "Your choices",
    body: "You can sign out at any time from your account menu. If you want your saved course progress removed, reach out through the support channel for your Diversified workspace.",
  },
] as const;

export default function PrivacyPage() {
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
                Privacy Policy
              </h1>
              <p className="mt-3 text-[15px] leading-[1.6] text-[var(--ink-2)]">
                How Diversified handles your account details and learning progress.
              </p>

              <div className="mt-8 space-y-6 border-t border-[var(--rule)] pt-7">
                {PRIVACY_SECTIONS.map((section) => (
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
