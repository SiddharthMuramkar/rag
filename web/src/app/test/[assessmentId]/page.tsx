"use client";

import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { AssessmentSurface } from "@/components/assessment/AssessmentSurface";
import { TEST_COPY } from "@/copy/assessment";
import { BRAND, NAV } from "@/copy/strings";

function ShellFallback({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-30 h-[52px] shrink-0">
        <div className="mx-auto flex h-full w-full max-w-[1160px] items-center justify-between gap-3 px-4 sm:px-6">
          <nav aria-label={NAV.mainLabel} className="flex min-w-0 items-center gap-3">
            <Link href="/learn" className="lg-btn-glass inline-flex h-8 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink)]">
              <ArrowLeft aria-hidden="true" className="size-3.5 shrink-0" />
              <span>{NAV.backToLessons}</span>
            </Link>
            <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--glass-border)]" />
            <Link href="/" aria-label={BRAND.homeLabel} className="inline-flex min-w-0 items-center">
              <DiversifiedLogo compact />
            </Link>
          </nav>
          <span aria-hidden="true" className="h-7 w-7 rounded-full bg-[var(--wash)]" />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[780px] flex-1 px-4 py-8 outline-none sm:px-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}

function TestPageInner() {
  const params = useParams<{ assessmentId: string }>();
  const assessmentId = typeof params?.assessmentId === "string" ? decodeURIComponent(params.assessmentId) : "";
  if (!assessmentId) {
    return (
      <ShellFallback>
        <div className="lg-glass-card space-y-4 rounded-[20px] p-6">
          <p role="alert" className="text-[16px] text-[var(--ink-2)]">{TEST_COPY.missing}</p>
          <Link href="/learn" className="lg-btn-glass inline-flex h-10 items-center justify-center px-5 text-[14px] font-medium">{TEST_COPY.backToLessons}</Link>
        </div>
      </ShellFallback>
    );
  }
  return <AssessmentSurface key={assessmentId} assessmentId={assessmentId} />;
}

export default function TestPage() {
  const fallback = <ShellFallback><div className="lg-glass-card rounded-[20px] p-6"><p role="status" className="text-[15.5px] text-[var(--ink-2)]">{TEST_COPY.loading}</p></div></ShellFallback>;
  return <Suspense fallback={fallback}><TestPageInner /></Suspense>;
}
