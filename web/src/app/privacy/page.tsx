import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";

export const metadata: Metadata = {
  title: "Privacy Policy — Diversified",
  description:
    "How Diversified handles your Apple, Google, or email sign-in details, iOS push tokens, saved course progress, and account deletion.",
};

const PRIVACY_SECTIONS = [
  {
    title: "Information we receive",
    body: "When you sign in with Apple, Google, or a 6-digit email verification code, we receive basic profile details such as your email address (including Apple Hide My Email private relay addresses) and optional name to identify your account. We also store your course progress, interactive scenario completions, and lesson mastery quiz results so you can pick up where you left off across web and iOS.",
  },
  {
    title: "How we use your data",
    body: "We use your account details solely to authenticate you, sync your learning progress across devices, and keep the service secure. We never sell your personal information, never track you across third-party apps or websites, and never send marketing spam.",
  },
  {
    title: "iOS notifications & Dynamic Island Live Activities",
    body: "If you use the Diversified iOS app and enable notifications or Live Activities, we store Apple Push Notification service (APNs) device and Live Activity tokens tied to your account solely to update your Lock Screen and Dynamic Island when a tutor response or lesson step completes while the app is in the background. Push tokens are removed automatically when you sign out, disable notifications, or delete your account.",
  },
  {
    title: "Session cookies & secure tokens",
    body: "Diversified uses essential encrypted HttpOnly cookies on the web and iOS Keychain tokens in the native app to keep you signed in and protect sign-in redirects against tampering. These credentials are strictly required for authentication and are cleared when you sign out.",
  },
  {
    title: "Deleting your account & choices",
    body: "You can sign out at any time or permanently delete your account directly inside the app from your Account menu → Delete account. Permanent deletion immediately erases your saved 7-course learning progress, mastery exam history, APNs push tokens, and account profile, and revokes your Sign in with Apple connection with Apple. You may also revoke access anytime in your Apple ID or Google Account security settings.",
  },
] as const;

export default function PrivacyPage() {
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
                <span className="font-medium text-[var(--ink)]">Privacy Policy</span>
              </nav>

              <h1 className="mt-5 font-display text-[clamp(28px,4vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
                Privacy Policy
              </h1>
              <p className="mt-3 text-[15px] leading-[1.6] text-[var(--ink-2)]">
                How Diversified handles your Apple, Google, or email sign-in details, iOS study
                notifications, and saved learning progress.
              </p>
              <p className="mt-2 font-mono text-[12px] text-[var(--muted)]">
                Last updated December 2026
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
