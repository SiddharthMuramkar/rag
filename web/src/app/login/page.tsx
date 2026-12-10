import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { LoginCardActions } from "@/components/auth/LoginCardActions";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export const metadata: Metadata = {
  title: "Sign in — Diversified",
  description:
    "Sign in to Diversified Lesson Studio with your email and a 6-digit one-time code.",
};

type LoginSearchParams = Promise<{
  returnTo?: string | string[];
  error?: string | string[];
}>;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function LoginActionsSkeleton() {
  return (
    <div className="mt-7 flex flex-col gap-3" aria-hidden="true">
      <div className="h-[48px] w-full animate-pulse rounded-full bg-[var(--fill-soft)]" />
      <div className="h-[44px] w-full animate-pulse rounded-full bg-[var(--fill-soft)] opacity-70" />
    </div>
  );
}

async function LoginActionsResolver({ searchParams }: { searchParams: LoginSearchParams }) {
  const params = await searchParams;
  return (
    <LoginCardActions
      returnTo={firstParam(params.returnTo)}
      error={firstParam(params.error)}
    />
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: LoginSearchParams;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="flex h-[54px] items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[13.5px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to home</span>
        </Link>
        <ThemeToggle />
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-10 outline-none sm:px-6"
      >
        <section
          aria-labelledby="login-heading"
          className="w-full max-w-[440px] rounded-[22px] border border-[var(--rule)] bg-[var(--pane)] p-7 shadow-[0_18px_50px_-28px_rgba(16,18,15,0.22)] sm:p-8 dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.65)]"
        >
          <DiversifiedLogo orientation="vertical" compact />

          <p className="mt-6 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--muted)]">
            Passwordless sign-in · Email + 6-digit code
          </p>

          <h1
            id="login-heading"
            className="mt-2 font-display text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] text-[var(--ink)]"
          >
            Sign in to Lesson Studio
          </h1>

          <p className="mt-2.5 text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
            Enter your email address and confirm the one-time code to unlock all 13 interactive
            finance courses and the grounded RAG tutor.
          </p>

          <Suspense fallback={<LoginActionsSkeleton />}>
            <LoginActionsResolver searchParams={searchParams} />
          </Suspense>
        </section>
      </main>
    </div>
  );
}
