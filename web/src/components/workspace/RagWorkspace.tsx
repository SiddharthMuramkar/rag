"use client";

import { useEffect, useRef, useState } from "react";
import {
  ResizableSplitPane,
  useSplitRatio,
  type MobilePane,
  type PaneMaximize,
} from "@/components/studio/ResizableSplitPane";
import { StudioHeader } from "@/components/studio/StudioHeader";
import { SyllabusDrawer } from "@/components/studio/SyllabusDrawer";
import {
  WidgetStageBody,
  WidgetStageHeader,
  type RightPaneTab,
} from "@/components/studio/WidgetStagePane";
import { WIDGETS_SURFACE_ID } from "@/lib/a2ui/schemas";
import { useRagChat } from "@/lib/a2ui/useRagChat";
import {
  getCourseBySlug,
  getNextUnit,
  getUnitById,
  type LessonUnit,
} from "@/lib/curriculum/curriculum";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";
import { Composer } from "./Composer";
import { FilterStrip } from "./FilterStrip";
import { StarterGallery } from "./StarterGallery";
import { TurnView } from "./TurnView";

type TabChoice = { turnKey: string; tab: RightPaneTab };

type Props = {
  initialModule?: string | null;
  initialPrompt?: string | null;
  onNavigateCourse?: (slug: string | null) => void;
};

/**
 * Diversified full-viewport 2-pane Lesson Studio.
 * Left pane = RAG Tutor chatbot (conversation, filters, syllabus prompts, composer).
 * Right pane = Resizable A2UI Widget Stage + Grounded Sources (evidence drawer).
 */
export function RagWorkspace({
  initialModule = null,
  initialPrompt = null,
  onNavigateCourse,
}: Props) {
  const chat = useRagChat({ initialModule });
  const {
    turns,
    busy,
    inspect,
    send,
    retry,
    reset,
    facets,
    facetsError,
    filters,
    setFilters,
  } = chat;

  const progress = useCourseProgress();
  const activeCourse = getCourseBySlug(filters.module);

  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [splitRatio, setSplitRatio] = useSplitRatio();
  const [maximize, setMaximize] = useState<PaneMaximize>("split");
  const [mobilePane, setMobilePane] = useState<MobilePane>("left");
  const [activeUnitId, setActiveUnitId] = useState<string | null>(null);
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [tabChoice, setTabChoice] = useState<TabChoice | null>(null);
  const [handledInspect, setHandledInspect] = useState<number | null>(null);

  const sourceTurns = turns.filter((turn) => turn.sources !== null);
  const widgetTurns = turns.filter((turn) => turn.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const latestTurn = turns.at(-1) ?? null;

  // Resolve which turn is shown in the Right Pane (defaults to latest turn).
  const selectedTurn =
    (selectedTurnId ? turns.find((t) => t.id === selectedTurnId) : null) ?? latestTurn;

  const selectedHasWidgets = Boolean(selectedTurn?.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const selectedHasSources = Boolean(selectedTurn?.sources !== null);
  const turnKey = `${selectedTurn?.id ?? "none"}:${selectedHasWidgets ? "w" : ""}:${
    selectedHasSources ? "s" : ""
  }`;

  // Default Right Pane tab: Widgets when widgets exist or empty/streaming, Sources when a turn only has sources.
  const defaultRightTab: RightPaneTab =
    selectedHasWidgets || !selectedHasSources ? "widgets" : "sources";

  const rightTab: RightPaneTab =
    tabChoice !== null && tabChoice.turnKey === turnKey ? tabChoice.tab : defaultRightTab;

  // An inspect_chunk action switches Right Pane to Sources and brings it into view.
  const inspectNonce = inspect?.nonce ?? null;
  if (inspectNonce !== null && inspectNonce !== handledInspect) {
    setHandledInspect(inspectNonce);
    setTabChoice({ turnKey, tab: "sources" });
    if (maximize === "left") setMaximize("split");
    setMobilePane("right");
  }

  const threadEndRef = useRef<HTMLDivElement>(null);
  const turnCount = turns.length;
  useEffect(() => {
    if (turnCount === 0) return;
    threadEndRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
  }, [turnCount]);

  const activeUnit =
    activeCourse && activeUnitId ? getUnitById(activeCourse.slug, activeUnitId) : null;
  const nextUnitTarget =
    activeCourse && activeUnit ? getNextUnit(activeCourse.slug, activeUnit.id) : null;

  const activeFilterCount = (filters.module ? 1 : 0) + (filters.sourceKind ? 1 : 0);

  function handleSelectCourse(slug: string | null) {
    setActiveUnitId(null);
    setFilters({ module: slug });
    onNavigateCourse?.(slug);
  }

  function handleLaunchUnit(courseSlug: string, unit: LessonUnit) {
    setFilters({ module: courseSlug });
    setActiveUnitId(unit.id);
    progress.recordVisit(courseSlug, unit.id);
    setSelectedTurnId(null);
    setTabChoice(null);
    send(unit.prompt);
    setSyllabusOpen(false);
    setMobilePane("left");
  }

  function handleNextUnit() {
    if (!nextUnitTarget) return;
    if (activeUnit) {
      progress.markCompleted(activeUnit.id);
    }
    if (nextUnitTarget.courseSlug !== activeCourse?.slug) {
      onNavigateCourse?.(nextUnitTarget.courseSlug);
    }
    handleLaunchUnit(nextUnitTarget.courseSlug, nextUnitTarget.unit);
  }

  function handleSend(question: string) {
    setSelectedTurnId(null);
    setTabChoice(null);
    send(question);
  }

  function handleReset() {
    setSelectedTurnId(null);
    setTabChoice(null);
    setActiveUnitId(null);
    reset();
  }

  function handleFocusTurnWidgets(turnId: string) {
    setSelectedTurnId(turnId);
    const target = turns.find((t) => t.id === turnId);
    const key = `${turnId}:${target?.surfaceIds.includes(WIDGETS_SURFACE_ID) ? "w" : ""}:${
      target?.sources !== null ? "s" : ""
    }`;
    setTabChoice({ turnKey: key, tab: "widgets" });
    if (maximize === "left") setMaximize("split");
    setMobilePane("right");
  }

  function handleFocusTurnSources(turnId: string) {
    setSelectedTurnId(turnId);
    const target = turns.find((t) => t.id === turnId);
    const key = `${turnId}:${target?.surfaceIds.includes(WIDGETS_SURFACE_ID) ? "w" : ""}:${
      target?.sources !== null ? "s" : ""
    }`;
    setTabChoice({ turnKey: key, tab: "sources" });
    if (maximize === "left") setMaximize("split");
    setMobilePane("right");
  }

  const scopeParts: string[] = [];
  scopeParts.push(activeCourse ? activeCourse.title : "All 13 courses");
  if (filters.sourceKind) {
    scopeParts.push(`${filters.sourceKind}s only`);
  }
  const scopeSummary = `Scope: ${scopeParts.join(" · ")}`;

  return (
    <div className="flex h-dvh min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      <StudioHeader
        activeCourse={activeCourse}
        activeUnit={activeUnit}
        activeUnitCompleted={activeUnit ? progress.isCompleted(activeUnit.id) : false}
        onToggleActiveUnitComplete={
          activeUnit ? () => progress.toggleUnit(activeUnit.id) : undefined
        }
        onNextUnit={handleNextUnit}
        hasNextUnit={nextUnitTarget !== null}
        onSelectCourse={handleSelectCourse}
        syllabusOpen={syllabusOpen}
        onToggleSyllabus={() => setSyllabusOpen((open) => !open)}
        filtersOpen={filtersOpen}
        activeFilterCount={activeFilterCount}
        onToggleFilters={() => setFiltersOpen((open) => !open)}
        splitRatio={splitRatio}
        maximize={maximize}
        onSelectSplitPreset={(preset) => {
          setMaximize("split");
          setSplitRatio(preset);
        }}
        onReset={handleReset}
      />

      {filtersOpen ? (
        <FilterStrip
          facets={facets}
          facetsError={facetsError}
          filters={filters}
          onChange={(patch) => {
            setFilters(patch);
            if (patch.module !== undefined) {
              setActiveUnitId(null);
            }
          }}
        />
      ) : null}

      <div
        id="main-content"
        tabIndex={-1}
        className="flex min-h-0 min-w-0 flex-1 overflow-hidden outline-none"
      >
        <SyllabusDrawer
          open={syllabusOpen}
          activeCourse={activeCourse}
          activeUnitId={activeUnitId}
          isCompleted={progress.isCompleted}
          onToggleComplete={progress.toggleUnit}
          courseProgress={progress.courseProgress}
          overallProgress={progress.overallProgress()}
          onSelectUnit={handleLaunchUnit}
          onSelectCourse={(slug) => handleSelectCourse(slug)}
          onClose={() => setSyllabusOpen(false)}
        />

        <ResizableSplitPane
          ratio={splitRatio}
          onRatioChange={setSplitRatio}
          maximize={maximize}
          onMaximizeChange={setMaximize}
          mobileActivePane={mobilePane}
          onMobilePaneChange={setMobilePane}
          leftLabel="RAG Tutor"
          rightLabel="Widgets & Sources"
          leftBadge={turns.length || null}
          rightBadge={widgetTurns.length + sourceTurns.length || null}
          leftHeader={
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-[var(--logo-blue)]"
                aria-hidden="true"
              />
              <span className="truncate font-mono text-[11.5px] font-medium uppercase tracking-[0.06em] text-[var(--ink)]">
                RAG Tutor
              </span>
              {activeCourse ? (
                <span className="hidden truncate rounded-[5px] border border-[var(--rule)] bg-[var(--wash)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--muted)] sm:inline">
                  {activeCourse.code}
                </span>
              ) : null}
            </div>
          }
          rightHeader={
            <WidgetStageHeader
              activeTab={rightTab}
              onChangeTab={(nextTab) => setTabChoice({ turnKey, tab: nextTab })}
              widgetTurnCount={widgetTurns.length}
              sourceTurnCount={sourceTurns.length}
              turns={turns}
              selectedTurnId={selectedTurn?.id ?? null}
              onSelectTurn={(id) => {
                setSelectedTurnId(id);
              }}
            />
          }
          left={
            <main aria-label="Conversation" className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 @md:px-5">
                {turns.length === 0 ? (
                  <StarterGallery
                    onPick={handleSend}
                    course={activeCourse}
                    isUnitCompleted={progress.isCompleted}
                    onPickUnit={handleLaunchUnit}
                  />
                ) : (
                  <div className="flex min-w-0 flex-col gap-7">
                    {turns.map((turn) => (
                      <TurnView
                        key={turn.id}
                        turn={turn}
                        onRetry={retry}
                        selected={turn.id === selectedTurn?.id}
                        onFocusWidgets={handleFocusTurnWidgets}
                        onFocusSources={handleFocusTurnSources}
                      />
                    ))}
                  </div>
                )}
                <div ref={threadEndRef} />
              </div>

              <Composer
                key={initialPrompt ?? "default-composer"}
                onSend={handleSend}
                scopeSummary={scopeSummary}
                initialDraft={initialPrompt}
                busy={busy}
              />
            </main>
          }
          right={
            <WidgetStageBody
              activeTab={rightTab}
              onChangeTab={(nextTab) => setTabChoice({ turnKey, tab: nextTab })}
              selectedTurn={selectedTurn}
              sourceTurns={sourceTurns}
              inspect={inspect}
              activeCourse={activeCourse}
              onTriggerPrompt={handleSend}
            />
          }
        />
      </div>
    </div>
  );
}
