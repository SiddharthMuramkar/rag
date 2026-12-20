"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StudioLoadingSkeleton } from "@/app/learn/StudioLoadingSkeleton";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import {
  ResizableSplitPane,
  type MobilePane,
} from "@/components/lesson/ResizableSplitPane";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import { AnchorCompanyPicker } from "./AnchorCompanyPicker";
import { LabTutorPane } from "./LabTutorPane";
import { LabWorkspacePane } from "./LabWorkspacePane";
import { useLabSession } from "./useLabSession";

export interface LabShellProps {
  labId: string;
  renderVisualSurface?: (surface: VisualSurfaceSnapshot) => ReactNode;
}

export function LabShell({ labId, renderVisualSurface }: LabShellProps) {
  const router = useRouter();
  const lab = useLabSession(labId);
  const [mobilePane, setMobilePane] = useState<MobilePane>("left");

  if (lab.stage === "loading") {
    return <StudioLoadingSkeleton />;
  }

  const isLab12 = labId === "lab.1_2";
  const activeCatalogEntry = lab.catalog?.labs.find((item) => item.lab.lab_id === labId) ?? null;
  const activeTicker = lab.workspace?.anchor.ticker ?? lab.catalog?.anchor?.ticker ?? null;
  const nextLessonHref = activeCatalogEntry?.next_lesson_session_id
    ? `/learn/${encodeURIComponent(activeCatalogEntry.next_lesson_session_id)}`
    : isLab12
      ? "/learn/session.2_00_preview"
      : "/learn/session.1_05_accounting_inconsistencies";
  const prerequisiteHref = activeCatalogEntry?.lab.after_session_id
    ? `/learn/${encodeURIComponent(activeCatalogEntry.lab.after_session_id)}`
    : isLab12
      ? "/learn/session.1_06a_financial_ratios_illustrations"
      : "/learn/session.1_04a_cashflow_statements_illustrations";
  const prerequisiteLabel = isLab12 ? "Lesson 1.06a" : "Lesson 1.04a";

  async function handleSkip() {
    const saved = await lab.skipLab();
    if (saved) {
      router.push(nextLessonHref);
    }
  }

  let body: ReactNode;
  if (lab.stage === "locked") {
    body = (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center gap-4 px-5 py-12"
      >
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-6 space-y-4">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--emerald-deep,#106b4f)]">
            Real-World Lab
          </p>
          <h1 className="font-serif text-[24px] font-semibold text-[var(--ink)]">
            {activeCatalogEntry?.lab.title ?? "Real-World Lab"}
          </h1>
          <p className="text-[15px] leading-relaxed text-[var(--ink-muted)]">
            {lab.lockedReason ?? `Finish ${prerequisiteLabel} to open this lab.`}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={prerequisiteHref}
              className="rounded-full bg-[var(--emerald-deep,#106b4f)] px-5 py-2.5 text-[14px] font-semibold text-white hover:opacity-95"
            >
              Open {prerequisiteLabel} →
            </Link>
            <Link
              href={JOURNEY_HREF}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-[14px] font-medium text-[var(--ink)] hover:border-[var(--ink-muted)]"
            >
              Back to lessons
            </Link>
          </div>
        </div>
      </main>
    );
  } else if (lab.stage === "error") {
    body = (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[520px] flex-1 items-center justify-center px-5 py-16"
      >
        <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] p-5">
          <ErrorBanner
            title="Could not open this lab"
            message={lab.loadError ?? "Something went wrong while loading this lab."}
            onRetry={lab.retry}
            retryLabel="Try again"
          />
        </div>
      </main>
    );
  } else if ((lab.stage === "onboarding" || lab.pickerOpen) && lab.catalog) {
    body = (
      <AnchorCompanyPicker
        labId={labId}
        starterCompanies={lab.catalog.starter_companies}
        allCompanies={lab.catalog.all_companies}
        activeTicker={activeTicker}
        busy={lab.busy}
        error={lab.actionError}
        canSkip={!activeCatalogEntry?.lab.is_class_gate}
        nextLessonHref={nextLessonHref}
        onSelect={(ticker) => void lab.selectAnchor(ticker)}
        onSkip={!activeCatalogEntry?.lab.is_class_gate ? () => void handleSkip() : undefined}
        onCancel={lab.pickerOpen && lab.workspace ? lab.closeAnchorPicker : undefined}
      />
    );
  } else if (lab.workspace) {
    const ws = lab.workspace;
    const workspaceKey = `${ws.anchor.ticker}:${ws.session.phase}`;
    body = (
      <main id="main-content" tabIndex={-1} className="flex min-h-0 flex-1 flex-col">
        <ResizableSplitPane
          maximize="split"
          mobileActivePane={mobilePane}
          onMobilePaneChange={setMobilePane}
          leftTabLabel="Filing Lab"
          rightTabLabel="Defense"
          rightHasContent
          left={
            <LabWorkspacePane
              key={workspaceKey}
              workspace={ws}
              busy={lab.busy || lab.streaming}
              onSaveCheckpoint={(inputs) => void lab.saveCheckpoint(inputs)}
              onCommit={(inputs) => void lab.commitBrief(inputs)}
              onSkip={!ws.lab.is_class_gate ? () => void handleSkip() : undefined}
              renderVisualSurface={renderVisualSurface}
            />
          }
          right={
            <LabTutorPane
              workspace={ws}
              busy={lab.busy}
              streaming={lab.streaming}
              pendingStream={lab.pendingStream}
              actionError={lab.actionError}
              onSendTurn={lab.sendTurn}
              onReopenPhase1={lab.reopenPhase1}
            />
          }
        />
      </main>
    );
  } else {
    body = null;
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-30 h-[52px] shrink-0 border-b border-[var(--line)]">
        <div className="mx-auto flex h-full w-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href={JOURNEY_HREF}
              aria-label="Back to lessons"
              className="lg-btn-glass inline-flex h-8 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink)]"
            >
              <ArrowLeft aria-hidden="true" className="size-3.5 shrink-0" />
              <span>Lessons</span>
            </Link>
            <span className="truncate text-[14px] font-semibold text-[var(--ink)]">
              {lab.workspace?.lab.title ?? activeCatalogEntry?.lab.title ?? "Real-World Lab"}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeTicker ? (
              <button
                type="button"
                disabled={lab.busy || lab.streaming}
                onClick={lab.openAnchorPicker}
                className="rounded-full border border-[var(--line)] px-3 py-1 text-[12.5px] font-medium text-[var(--ink)] hover:border-[var(--ink-muted)] disabled:opacity-60"
              >
                Company: {activeTicker}
              </button>
            ) : null}
            <AuthOrThemeSlot variant="studio" returnTo={`/learn/lab/${encodeURIComponent(labId)}`} />
          </div>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
    </div>
  );
}
