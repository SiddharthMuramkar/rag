import Link from "next/link";
import { useId, type ReactNode } from "react";
import { DiversifiedAppMark } from "@/components/brand/BrandMark";
import { FOOTER, LOGIN } from "@/copy/landing";

/** Centered Liquid Glass sign-in sheet with the obsidian app mark, copy, actions, and legal links. */
export function SignInCard({ children }: { children: ReactNode }) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="lg-glass-sheet relative w-full max-w-[420px] rounded-[24px] p-7 sm:p-9"
    >
      <div className="flex flex-col items-center text-center">
        <DiversifiedAppMark size={52} />

        <h1
          id={headingId}
          className="mt-5 font-display text-[26px] font-semibold leading-[1.15] tracking-[-0.03em] text-[var(--ink)] sm:text-[28px]"
        >
          {LOGIN.heading}
        </h1>

        <p className="mt-2 max-w-[320px] text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
          {LOGIN.welcome}
        </p>
      </div>

      {children}

      <hr aria-hidden="true" className="lg-glass-divider mt-7" />

      <p className="pt-5 text-center text-[12px] leading-[1.55] text-[var(--muted)]">
        {LOGIN.agree.prefix}{" "}
        <Link
          href="/terms"
          className="inline py-2 font-medium text-[var(--ink-2)] underline decoration-[var(--line-strong)] underline-offset-4 transition-colors duration-150 hover:text-[var(--ink)] hover:decoration-[var(--ink)]"
        >
          {FOOTER.terms}
        </Link>{" "}
        {LOGIN.agree.join}{" "}
        <Link
          href="/privacy"
          className="inline py-2 font-medium text-[var(--ink-2)] underline decoration-[var(--line-strong)] underline-offset-4 transition-colors duration-150 hover:text-[var(--ink)] hover:decoration-[var(--ink)]"
        >
          {FOOTER.privacy}
        </Link>
        .
      </p>
    </section>
  );
}
