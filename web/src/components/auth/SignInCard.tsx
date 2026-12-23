import Link from "next/link";
import type { ReactNode } from "react";
import { FOOTER, LOGIN } from "@/copy/landing";

/** The sign-in page's one job: what signing in is for, the button, and what pressing it agrees to. */
export function SignInCard({ children }: { children: ReactNode }) {
  return (
    <section className="site-sign" aria-labelledby="sign-in-title">
      <h1 id="sign-in-title" className="pl-title">{LOGIN.heading}</h1>
      <p className="pl-text">{LOGIN.welcome}</p>
      {children}
      <p className="site-agree">
        {LOGIN.agree.prefix} <Link href="/terms">{FOOTER.terms}</Link> {LOGIN.agree.join} <Link href="/privacy">{FOOTER.privacy}</Link>.
      </p>
    </section>
  );
}
