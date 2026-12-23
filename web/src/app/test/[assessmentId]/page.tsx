// A lesson's short test. The page itself is the same for everyone; the questions arrive from the server.

import type { Metadata } from "next";
import { Suspense } from "react";
import { ShortTestPage, ShortTestSoon } from "@/components/shorttest/ShortTestPage";
import { SHORT_TEST } from "@/copy/shortTest";

export const metadata: Metadata = {
  title: `${SHORT_TEST.title} · Diversified`,
  robots: { index: false, follow: false },
};

export default function TestPage() {
  return <Suspense fallback={<ShortTestSoon />}><ShortTestPage /></Suspense>;
}
