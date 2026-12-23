import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginCardActions } from "@/components/auth/LoginCardActions";
import { SignInCard } from "@/components/auth/SignInCard";
import { SiteHeader } from "@/components/landing/SiteHeader";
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
    <div className="pl site">
      <SiteHeader at="login" />
      <main id="main-content" tabIndex={-1} className="site-signin outline-none">
        <SignInCard>
          <Suspense fallback={<div className="site-google" aria-hidden="true" />}>
            <LoginActionsResolver searchParams={searchParams} />
          </Suspense>
        </SignInCard>
      </main>
    </div>
  );
}
