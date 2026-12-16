"use client";

import {
  Component,
  useCallback,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { WidgetErrorCard } from "@/components/widgets/WidgetErrorCard";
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

function renderValidatedWidget<K extends RegisteredWidgetName>(
  widget: K,
  rawProps: unknown,
  interactive: boolean,
  reportEvents: boolean,
  onEmit: (widgetName: K, event: WidgetEventMap[K]) => void,
): ReactNode {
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
  const [eventSyncError, setEventSyncError] = useState<string | null>(null);
  const [lastSyncedControl, setLastSyncedControl] = useState<string | null>(null);

  const handleWidgetEvent = useCallback(
    async <K extends RegisteredWidgetName>(widget: K, event: WidgetEventMap[K]) => {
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

      try {
        const response = await fetch("/api/bff/api/widgets/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          setEventSyncError(await readApiError(response));
          return;
        }
        const data = (await response.json()) as WidgetEventCreateResponse;
        setEventSyncError(null);
        setLastSyncedControl(`${widget}.${data.event.control}`);
        onEventRecorded?.(data.event);
      } catch (err) {
        setEventSyncError(
          err instanceof Error ? err.message : "Network error recording widget interaction.",
        );
      }
    },
    [beatId, mount.report_events, onEventRecorded, onLocalEvent, sessionId],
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
      {renderValidatedWidget(
        mount.widget,
        mount.props,
        mount.interactive,
        mount.report_events,
        (widgetName, event) => {
          void handleWidgetEvent(widgetName, event);
        },
      )}

      {eventSyncError ? (
        <p
          role="alert"
          className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3 py-2 font-mono text-[11.5px] text-[var(--fin-risk-ink)]"
        >
          Event sync failed ({mount.widget}): {eventSyncError}
        </p>
      ) : lastSyncedControl ? (
        <p className="text-right font-mono text-[11px] text-[var(--muted)]">
          Recorded event: {lastSyncedControl}
        </p>
      ) : null}
    </div>
  );
}
