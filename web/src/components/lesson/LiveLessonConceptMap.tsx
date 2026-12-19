"use client";

import { useEffect, useState } from "react";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import type { MasteryOverviewResponse } from "@/generated/api";
import type { WidgetEvent, WidgetMount } from "@/generated/domain";
import { bffGet } from "@/lib/bff";
import { hydrateMountWithSavedState } from "./hydrateMount";

interface LiveLessonConceptMapProps {
  mount: WidgetMount;
  widgetStates: Record<string, Record<string, unknown>>;
  sessionId: string;
  beatId?: string;
  onEventRecorded: (event: WidgetEvent) => void;
}

function readConceptId(props: Record<string, unknown>): string | null {
  const current = props.current_concept_id;
  if (typeof current === "string" && current.trim()) return current.trim();
  const selected = props.selected_concept_id;
  if (typeof selected === "string" && selected.trim()) return selected.trim();
  return null;
}

/**
 * Keeps any in-lesson ConceptMap (such as 7_00) live against GET /api/mastery
 * on mount and window focus so learners never see static fixture mastery.
 */
export function LiveLessonConceptMap({
  mount,
  widgetStates,
  sessionId,
  beatId,
  onEventRecorded,
}: LiveLessonConceptMapProps) {
  const [liveMount, setLiveMount] = useState<WidgetMount | null>(null);
  const focusConceptId = readConceptId(mount.props);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;

    const load = () => {
      controller?.abort();
      controller = new AbortController();
      const path = focusConceptId
        ? `/api/mastery?current_concept_id=${encodeURIComponent(focusConceptId)}`
        : "/api/mastery";
      bffGet<MasteryOverviewResponse>(path, { signal: controller.signal })
        .then((overview) => {
          if (!active) return;
          setLiveMount({
            ...overview.concept_map_mount,
            anchor: mount.anchor,
            interactive: mount.interactive,
            report_events: mount.report_events,
          });
        })
        .catch(() => {
          // Keep the server-hydrated live mount already delivered in LessonState.
        });
    };

    load();
    window.addEventListener("focus", load);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener("focus", load);
    };
  }, [focusConceptId, mount.anchor, mount.interactive, mount.report_events]);

  const effectiveMount = hydrateMountWithSavedState(liveMount ?? mount, widgetStates);
  return (
    <WidgetRenderer
      mount={effectiveMount}
      sessionId={sessionId}
      beatId={beatId}
      onEventRecorded={onEventRecorded}
    />
  );
}
