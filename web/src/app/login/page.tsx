import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginCardActions } from "@/components/auth/LoginCardActions";
import { SignInCard } from "@/components/auth/SignInCard";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { LOGIN } from "@/copy/landing";
import { BRAND } from "@/copy/strings";
import { sanitizeReturnTo } from "@/lib/auth/config";
import { getServerAuthSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: `Sign in · ${BRAND.name}`,
  description: LOGIN.metaDescription,
  robots: { index: false, follow: false },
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
    <div className="mt-7 w-full" aria-hidden="true">
      <div className="h-[46px] w-full rounded-full bg-[var(--fill-soft)] motion-safe:animate-pulse" />
    </div>
  );
}

async function LoginActionsResolver({ searchParams }: { searchParams: LoginSearchParams }) {
  const params = await searchParams;
  const returnTo = firstParam(params.returnTo);
  const error = firstParam(params.error);

  if (params.error === undefined) {
    const session = await getServerAuthSession();
    if (session.user) {
      redirect(sanitizeReturnTo(returnTo));
    }
  }

  return <LoginCardActions returnTo={returnTo} error={error} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: LoginSearchParams;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 h-[54px] w-full">
        <div className="h-full w-full px-[calc(var(--pane-gap)+var(--pane-inset))]">
          <div className="mx-auto flex h-full w-full max-w-[1240px] items-center justify-between gap-4">
            <Link
              href="/"
              aria-label={BRAND.homeLabel}
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-full py-1 transition-opacity duration-[200ms] hover:opacity-85 motion-reduce:transition-none"
            >
              <DiversifiedLogo compact />
            </Link>
            <ThemeToggle className="after:absolute after:-inset-1.5 after:content-['']" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-10 outline-none sm:px-6 sm:py-14"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[440px] w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-55 blur-3xl dark:opacity-35"
          style={{
            background:
              "radial-gradient(circle at 28% 28%, rgba(138, 176, 255, 0.44), transparent 58%), radial-gradient(circle at 72% 70%, rgba(176, 128, 246, 0.36), rgba(224, 112, 180, 0.24) 50%, transparent 74%)",
          }}
        />

        <SignInCard>
          <Suspense fallback={<LoginActionsSkeleton />}>
            <LoginActionsResolver searchParams={searchParams} />
          </Suspense>
        </SignInCard>
      </main>
    </div>
  );
}
