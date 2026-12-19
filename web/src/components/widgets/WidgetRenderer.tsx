"use client";

import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { WidgetErrorCard } from "@/components/widgets/WidgetErrorCard";
import { PICTURE } from "@/copy/lesson";
import type { WidgetEventCreateRequest, WidgetEventCreateResponse } from "@/generated/api";
import type { WidgetEvent, WidgetMount } from "@/generated/domain";
import { WIDGET_COMPONENTS } from "@/generated/widgetRegistry";
import {
  isRegisteredWidgetName,
  validateWidgetProps,
  type AnyWidgetEvent,
  type RegisteredWidgetName,
  type WidgetComponentProps,
  type WidgetEventMap,
} from "@/generated/widgets";

interface BoundaryProps {
  widgetName: string;
  children: ReactNode;
}

interface BoundaryState {
  error: Error | null;
}

class WidgetRenderBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch() {
    // Error is surfaced visibly through WidgetErrorCard; never swallowed silently.
  }

  render() {
    if (this.state.error) {
      return (
        <WidgetErrorCard
          widgetName={this.props.widgetName}
          code="RENDER_ERROR"
          summary={`Widget "${this.props.widgetName}" threw while rendering.`}
          details={[this.state.error.message || "Unexpected component exception."]}
        />
      );
    }
    return this.props.children;
  }
}

export interface WidgetRendererProps {
  mount: WidgetMount;
  sessionId?: string;
  beatId?: string;
  onLocalEvent?: (widget: RegisteredWidgetName, event: AnyWidgetEvent) => void;
  onEventRecorded?: (event: WidgetEvent) => void;
}

async function readApiError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown; message?: unknown };
    if (typeof body.detail === "string" && body.detail.trim()) return body.detail;
    if (typeof body.message === "string" && body.message.trim()) return body.message;
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      return JSON.stringify(body.detail[0]);
    }
  } catch {
    // Fall through to HTTP status text below.
  }
  return `Widget event persistence failed (HTTP ${response.status}).`;
}

function ValidatedWidget<K extends RegisteredWidgetName>({
  widget,
  rawProps,
  interactive,
  reportEvents,
  onEmit,
}: {
  widget: K;
  rawProps: unknown;
  interactive: boolean;
  reportEvents: boolean;
  onEmit: (widgetName: K, event: WidgetEventMap[K]) => void;
}) {
  const validation = validateWidgetProps(widget, rawProps);
  if (!validation.ok) {
    return (
      <WidgetErrorCard
        widgetName={widget}
        code="INVALID_PROPS"
        summary={`Props validation failed for "${widget}".`}
        details={validation.errors}
      />
    );
  }

  const ResolvedWidget = WIDGET_COMPONENTS[widget] as ComponentType<WidgetComponentProps<K>>;
  return (
    <WidgetRenderBoundary widgetName={widget}>
      <ResolvedWidget
        props={validation.data}
        interactive={interactive}
        reportEvents={reportEvents}
        onWidgetEvent={(event) => onEmit(widget, event)}
      />
    </WidgetRenderBoundary>
  );
}

/**
 * Validates WidgetMount props against generated Zod schemas, renders the registered React widget,
 * catches render failures visibly, and posts typed WidgetEvents to /api/bff/api/widgets/events.
 */
export function WidgetRenderer({
  mount,
  sessionId,
  beatId,
  onLocalEvent,
  onEventRecorded,
}: WidgetRendererProps) {
  // Technical reason for a failed save; shown to the learner only as plain copy.
  const [eventSyncError, setEventSyncError] = useState<string | null>(null);
  const queueRef = useRef<
    Array<{
      payload: WidgetEventCreateRequest;
      seq: number;
      gen: number;
      onRecorded?: typeof onEventRecorded;
    }>
  >([]);
  const drainingRef = useRef(false);
  const latestSeqRef = useRef(0);
  const generationRef = useRef(0);

  useEffect(() => {
    generationRef.current += 1;
    return () => {
      generationRef.current += 1;
    };
  }, [sessionId, beatId]);

  const drainQueue = useCallback(async () => {
    while (queueRef.current.length > 0) {
      const item = queueRef.current[0];
      if (!item) break;
      try {
        if (generationRef.current !== item.gen) continue;
        const response = await fetch("/api/bff/api/widgets/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(item.payload),
        });
        if (generationRef.current !== item.gen) continue;
        if (!response.ok) {
          const detail = await readApiError(response);
          if (item.seq === latestSeqRef.current) setEventSyncError(detail);
          continue;
        }
        const data = (await response.json()) as WidgetEventCreateResponse;
        if (generationRef.current !== item.gen) continue;
        if (item.seq === latestSeqRef.current) setEventSyncError(null);
        item.onRecorded?.(data.event);
      } catch (err) {
        if (generationRef.current === item.gen && item.seq === latestSeqRef.current) {
          setEventSyncError(
            err instanceof Error ? err.message : "Network error recording widget interaction.",
          );
        }
      } finally {
        queueRef.current.shift();
      }
    }
    drainingRef.current = false;
  }, []);

  const handleWidgetEvent = useCallback(
    <K extends RegisteredWidgetName>(widget: K, event: WidgetEventMap[K]) => {
      onLocalEvent?.(widget, event);
      if (!mount.report_events || !sessionId || !beatId) {
        return;
      }

      const payload: WidgetEventCreateRequest = {
        session_id: sessionId,
        beat_id: beatId,
        widget,
        control: event.control,
        old_value: event.old_value,
        new_value: event.new_value,
        output_snapshot: event.output_snapshot as unknown as Record<string, unknown>,
      };
      const seq = ++latestSeqRef.current;
      const gen = generationRef.current;

      // Serialize persistence per widget so rapid control changes arrive at the
      // server and feed back into onEventRecorded in the exact order emitted.
      queueRef.current.push({ payload, seq, gen, onRecorded: onEventRecorded });
      if (!drainingRef.current) {
        drainingRef.current = true;
        void drainQueue();
      }
    },
    [beatId, drainQueue, mount.report_events, onEventRecorded, onLocalEvent, sessionId],
  );

  if (!isRegisteredWidgetName(mount.widget)) {
    return (
      <WidgetErrorCard
        widgetName={mount.widget}
        code="UNKNOWN_WIDGET"
        summary={`Widget "${mount.widget}" is not registered in widgets/registry.py.`}
        details={["Verify the widget name matches a registered key and regenerate TypeScript types."]}
      />
    );
  }

  return (
    <div className="space-y-2">
      <ValidatedWidget
        widget={mount.widget}
        rawProps={mount.props}
        interactive={mount.interactive}
        reportEvents={mount.report_events}
        onEmit={handleWidgetEvent}
      />

      {eventSyncError ? (
        <p
          role="alert"
          data-sync-error={mount.widget}
          data-error-detail={eventSyncError}
          className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3 py-2 text-[14px] text-[var(--fin-risk-ink)]"
        >
          {PICTURE.saveError}
        </p>
      ) : null}
    </div>
  );
}
