"use client";

// The part of the start button that has to know who is looking.

import Link from "next/link";
import { useDiversifiedAuth } from "@/components/auth/authContext";

interface Way {
  label: string;
  href: string;
}

export function WayIn({ start, back, aside }: { start: Way; back: Way; aside?: string }) {
  const { user } = useDiversifiedAuth();
  return (
    <>
      {user ? (
        <Link href={back.href} className="pl-go site-go" data-ready="true">{back.label}</Link>
      ) : (
        // A plain link, because a Next.js Link would fetch the sign-in page before anyone asked for it.
        <a href={start.href} className="pl-go site-go" data-ready="true">{start.label}</a>
      )}
      {/* Hidden rather than removed for learners, so nothing below it moves. */}
      {aside ? <p className="site-aside" style={user ? { visibility: "hidden" } : undefined}>{aside}</p> : null}
    </>
  );
}
