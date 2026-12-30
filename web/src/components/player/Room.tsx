"use client";

// The page of a lesson or a practice.
// On phones (< 900px): title and story first, then widget, then rest of words, then docked actions.
// On desktop (>= 900px): two 14px-radius Liquid Glass panes with a 6px draggable divider — VisualPane on the left
// (with maximize toggle and optional Sources pill) and scrollable words + docked AskBar on the right.
// SourcesSheet is lazy-loaded at .pl-room root outside .pl-picture so mobile Step 4 hides .pl-picture without hiding SourcesSheet.

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { ResizableSplitPane, type PaneMaximize } from "@/components/lesson/ResizableSplitPane";
import { VisualPane, type VisualPaneProps } from "@/components/lesson/VisualPane";
import type { StageLayer } from "@/components/lesson/VisualStageBar";
import type { SourcesSheetProps } from "@/components/studio/SourcesSheet";
import { PLAYER } from "@/copy/player";
import type { SourceEntry } from "@/lib/citations";
import type { RoomPage } from "./useRoomPage";

export type RoomVisualStage = Omit<
  VisualPaneProps,
  "children" | "sources" | "sourcesOpen" | "onOpenSources" | "maximized" | "onToggleMaximize" | "className"
>;

export interface RoomProps {
  /** Which page this is, for the styles. */
  name: string | number;
  page: RoomPage;
  header: ReactNode;
  /** A small line above the title. */
  eyebrow?: string;
  title: string;
  /** What to read before the widget. */
  story: ReactNode;
  pictureLabel: string;
  /** Changes when there's another widget. */
  pictureKey: string | number;
  picture: ReactNode;
  wordsLabel: string;
  /** Everything to read after the widget. */
  children: ReactNode;
  actions?: ReactNode;
  /** Optional cited lecture/course sources shown in VisualPane's top bar when non-empty. */
  sources?: readonly SourceEntry[] | null;
  /** Active stage layer ("lesson" or "breakdown"); emits data-breakdown="true" on .pl-room for Step 4 mobile reveal. */
  stageLayer?: StageLayer;
  /** Optional VisualPane stage configuration (breakdown switcher, error boundary, progressive Save). */
  visualStage?: RoomVisualStage;
}

export function Room({
  name,
  page: {
    heading,
    picture: pictureBox,
    words,
    sourcesOpen,
    focusedSourceKey,
    openSources,
    closeSources,
    spoken,
    say,
  },
  header,
  eyebrow,
  title,
  story,
  pictureLabel,
  pictureKey,
  picture,
  wordsLabel,
  children,
  actions,
  sources,
  stageLayer = "lesson",
  visualStage,
}: RoomProps) {
  const [maximize, setMaximize] = useState<PaneMaximize>("split");
  const [LoadedSourcesSheet, setLoadedSourcesSheet] =
    useState<ComponentType<SourcesSheetProps> | null>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const shownName = useRef(name);
  const mountedRef = useRef(true);
  const loadingSheetRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Keep the desktop right pane aligned with useRoomPage's window scroll reset on step transitions.
  useEffect(() => {
    if (shownName.current === name) return;
    shownName.current = name;
    if (rightScrollRef.current) rightScrollRef.current.scrollTop = 0;
  }, [name]);

  // Lazily load SourcesSheet only on first request so /learn/[sessionId] stays under its JS bundle budget.
  useEffect(() => {
    if (!sourcesOpen || LoadedSourcesSheet || loadingSheetRef.current) return;
    loadingSheetRef.current = import("@/components/studio/SourcesSheet")
      .then((mod) => {
        if (!mountedRef.current) return;
        setLoadedSourcesSheet(() => mod.SourcesSheet);
      })
      .catch(() => {
        if (!mountedRef.current) return;
        closeSources();
        say(PLAYER.sourcesUnavailable);
      })
      .finally(() => {
        loadingSheetRef.current = null;
      });
  }, [sourcesOpen, LoadedSourcesSheet, closeSources, say]);

  return (
    <div
      className="pl pl-room flex min-h-dvh flex-col bg-[var(--paper)]! min-[900px]:h-dvh min-[900px]:overflow-hidden"
      data-step={name}
      data-breakdown={stageLayer === "breakdown" ? "true" : undefined}
    >
      {header}
      <main
        id="main-content"
        tabIndex={-1}
        className="pl-main outline-none min-[900px]:flex! min-[900px]:min-h-0! min-[900px]:flex-1 min-[900px]:flex-col min-[900px]:overflow-hidden min-[900px]:p-0!"
      >
        <ResizableSplitPane
          maximize={maximize}
          className={
            maximize === "split"
              ? "min-[900px]:mx-auto min-[900px]:w-full min-[900px]:max-w-[1264px]"
              : undefined
          }
          leftRef={pictureBox}
          leftRegionLabel={pictureLabel}
          leftSurface="none"
          leftClassName="pl-picture min-[900px]:static! min-[900px]:top-auto! min-[900px]:mt-0! min-[900px]:px-2"
          leftAlign="start"
          rightRegionLabel={null}
          rightScrollRef={rightScrollRef}
          lead={
            <div className="pl-lead pl-in" key={`lead ${name}`}>
              {eyebrow ? (
                <p className="pl-eyebrow min-[900px]:static! min-[900px]:mb-2! min-[900px]:h-auto! min-[900px]:w-auto! min-[900px]:overflow-visible! min-[900px]:[clip-path:none]!">
                  {eyebrow}
                </p>
              ) : null}
              <h2 ref={heading} tabIndex={-1} className="pl-title">
                {title}
              </h2>
              {story}
            </div>
          }
          left={
            <VisualPane
              stageLayer={stageLayer}
              {...visualStage}
              sources={sources}
              sourcesOpen={sourcesOpen}
              onOpenSources={() => openSources()}
              maximized={maximize === "left"}
              onToggleMaximize={() =>
                setMaximize((prev) => (prev === "left" ? "split" : "left"))
              }
              className="min-[900px]:mx-auto min-[900px]:min-h-0 min-[900px]:max-w-[720px]"
            >
              <div
                key={`picture ${pictureKey}`}
                className="flex min-h-full w-full flex-1 flex-col min-[900px]:min-h-0 min-[900px]:flex-none"
              >
                {picture}
              </div>
            </VisualPane>
          }
          right={
            <section
              ref={words}
              tabIndex={-1}
              className="pl-read pl-in outline-none min-[900px]:pb-4!"
              aria-label={wordsLabel}
              key={`words ${name}`}
            >
              {children}
            </section>
          }
          footer={actions}
        />
        <p className="sr-only" role="status">
          {spoken}
        </p>
      </main>
      {LoadedSourcesSheet ? (
        <LoadedSourcesSheet
          open={sourcesOpen}
          sources={sources ?? []}
          focusedSourceKey={focusedSourceKey}
          onClose={closeSources}
        />
      ) : null}
    </div>
  );
}
