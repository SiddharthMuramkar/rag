import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { isMaintainer, isOfflineAuthBypassEnabled } from "@/lib/auth/config";
import { getServerAuthSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/** The second lock. proxy.ts already answers 404 to everyone else; if it is ever skipped, nothing here is drawn either. */
export async function MaintainersOnly({ children }: { children: ReactNode }) {
  if (!isOfflineAuthBypassEnabled() && !isMaintainer((await getServerAuthSession()).user?.id)) notFound();
  return children;
}

export default function DevLayout({ children }: { children: ReactNode }) {
  return <Suspense><MaintainersOnly>{children}</MaintainersOnly></Suspense>;
}
