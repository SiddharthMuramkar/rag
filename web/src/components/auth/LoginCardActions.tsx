import { AlertCircle, Mail, ShieldCheck } from "lucide-react";
import { InlineMagicAuthForm } from "@/components/auth/InlineMagicAuthForm";
import { swissButtonClass } from "@/components/brand/BrandMark";
import { DEFAULT_POST_LOGIN_PATH, sanitizeReturnTo } from "@/lib/auth/config";

export function LoginCardActions({
  returnTo: rawReturnTo,
  error,
  mode = "redirect",
}: {
  returnTo?: string | null;
  error?: string | null;
  mode?: "inline" | "redirect";
}) {
  if (mode === "inline") {
    return <InlineMagicAuthForm returnTo={rawReturnTo} error={error} />;
  }

  const returnTo = sanitizeReturnTo(rawReturnTo);
  const encodedReturnTo = encodeURIComponent(returnTo);
  const signInHref = `/sign-in?returnTo=${encodedReturnTo}`;
  const signUpHref = `/sign-up?returnTo=${encodedReturnTo}`;

  return (
    <>
      {error === "auth_unconfigured" ? (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2.5 rounded-[14px] border border-[var(--rule)] bg-[var(--fill-soft)] px-3.5 py-3 text-[13px] leading-[1.45] text-[var(--ink)]"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fin-debt-ink)]"
            aria-hidden="true"
          />
          <span>
            Authentication is not configured in this environment yet. Set{" "}
            <code className="font-mono text-[12px]">WORKOS_CLIENT_ID</code>,{" "}
            <code className="font-mono text-[12px]">WORKOS_COOKIE_PASSWORD</code>, and{" "}
            <code className="font-mono text-[12px]">NEXT_PUBLIC_WORKOS_REDIRECT_URI</code>.
          </span>
        </div>
      ) : null}

      <div className="mt-7 flex flex-col gap-2.5">
        {/* Native <a> so Next.js Link hover-prefetch never mints PKCE cookies before the user clicks. */}
        <a href={signInHref} className={swissButtonClass("primary-lg", "w-full")}>
          <Mail className="h-4 w-4" aria-hidden="true" />
          <span>Continue with Email</span>
        </a>

        <a
          href={signUpHref}
          className={swissButtonClass(
            "quiet-lg",
            "h-auto min-h-[48px] w-full whitespace-normal px-4 py-3 text-center sm:px-6 sm:whitespace-nowrap",
          )}
        >
          <span>New to Diversified? Create an account</span>
        </a>
      </div>

      <p className="mt-5 flex items-center gap-2 text-[12.5px] leading-[1.45] text-[var(--muted)]">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--positive)]" aria-hidden="true" />
        <span>
          {returnTo !== DEFAULT_POST_LOGIN_PATH
            ? `After verifying your 6-digit code, you’ll return to ${returnTo}.`
            : "Passwordless 6-digit code sent to your email via WorkOS AuthKit."}
        </span>
      </p>
    </>
  );
}
