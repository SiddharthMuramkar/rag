import Link from "next/link";
import { useId, type ReactNode } from "react";
import { DiversifiedAppMark } from "@/components/brand/BrandMark";

export function SignInCard({ children }: { children: ReactNode }) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="relative w-full max-w-[420px] rounded-[20px] border border-[var(--rule)] bg-[var(--paper)] p-7 shadow-[0_24px_60px_-28px_rgba(24,29,22,0.18),0_2px_8px_-2px_rgba(24,29,22,0.06)] dark:bg-[var(--pane)] dark:shadow-[0_28px_72px_-24px_rgba(0,0,0,0.72)] sm:p-9"
    >
      <div className="flex flex-col items-center text-center">
        <DiversifiedAppMark size={52} />

        <h1
          id={headingId}
          className="mt-5 font-display text-[26px] font-semibold leading-[1.15] tracking-[-0.03em] text-[var(--ink)] sm:text-[28px]"
        >
          Sign in to Diversified
        </h1>

        <p className="mt-2 max-w-[320px] text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
          Welcome back. Continue to your finance courses and saved progress.
        </p>
      </div>

      {children}

      <p className="mt-7 border-t border-[var(--rule)] pt-5 text-center text-[12px] leading-[1.55] text-[var(--muted)]">
        By continuing, you agree to our{" "}
        <Link
          href="/terms"
          className="font-medium text-[var(--ink-2)] underline decoration-[var(--line-strong)] underline-offset-4 transition-colors duration-150 hover:text-[var(--ink)] hover:decoration-[var(--ink)]"
        >
          Terms
        </Link>{" "}
        and{" "}
        <Link
          href="/privacy"
          className="font-medium text-[var(--ink-2)] underline decoration-[var(--line-strong)] underline-offset-4 transition-colors duration-150 hover:text-[var(--ink)] hover:decoration-[var(--ink)]"
        >
          Privacy
        </Link>
        .
      </p>
    </section>
  );
}
