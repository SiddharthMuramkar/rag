"use client";

import {
  Component,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  DataModelEntry,
  DataModelValue,
  VisualAction,
  VisualEnvelope,
  VisualStage as VisualStageSpec,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { VisualErrorCard } from "./VisualErrorCard";
import { VisualStage } from "./primitives/VisualStage";
import { renderChildPrimitive } from "./primitives/registry";
import {
  applyComputedEntries,
  applyLocalInputChange,
  applyVisualEnvelope,
  buildVisualAction,
  createInitialSurfaceState,
  snapshotToSurfaceState,
  surfaceStateToSnapshot,
  type VisualSurfaceState,
} from "./reducer";
import type { PrimitiveRenderContext } from "./types";
import {
  useVisualMathSync,
  type LocalVisualCalculator,
  type RemoteComputeConfig,
} from "./useVisualMathSync";

interface BoundaryProps {
  surfaceId: string | null;
  children: ReactNode;
}

interface BoundaryState {
  error: Error | null;
}

class VisualRenderBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch() {
    // Surfaced cleanly via VisualErrorCard; never swallowed silently.
  }

  render() {
    if (this.state.error) {
      return (
        <VisualErrorCard
          code="RENDER_ERROR"
          surfaceId={this.props.surfaceId}
          details={[this.state.error.message || "Unexpected render exception."]}
        />
      );
    }
    return this.props.children;
  }
}

export interface VisualRendererProps {
  /** Complete VisualSurfaceSnapshot to hydrate and render. */
  snapshot?: VisualSurfaceSnapshot | null;
  /** Ordered A2UI v1.0 wire envelopes (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`). */
  envelopes?: readonly VisualEnvelope[];
  /** Enforce that every bound /computed/* path is present on initial snapshot hydration (default true). */
  requireBoundPaths?: boolean;
  /** Toggle interactive learner controls (false for static Mastery Test exhibits). */
  interactive?: boolean;
  /** Optional local parity-tested TS calculator for 60 fps 0-network slider responsiveness. */
  localCalculator?: LocalVisualCalculator;
  /** Optional debounced non-LLM POST /api/bff/api/finance/compute RPC config. */
  remoteCompute?: RemoteComputeConfig;
  /** Called immediately on local /inputs/* changes (never triggers LLM turns). */
  onInputChange?: (path: string, value: DataModelValue, snapshot: VisualSurfaceSnapshot | null) => void;
  /** Called when a learner triggers a validated A2UI `action` (e.g. DecisionPrompt commit). */
  onAction?: (action: VisualAction, snapshot: VisualSurfaceSnapshot | null) => void;
}

function buildStateFromProps(
  snapshot: VisualSurfaceSnapshot | null | undefined,
  envelopes: readonly VisualEnvelope[] | undefined,
  requireBoundPaths: boolean,
): VisualSurfaceState {
  if (envelopes && envelopes.length > 0) {
    let state = createInitialSurfaceState();
    for (const envelope of envelopes) {
      state = applyVisualEnvelope(state, envelope);
    }
    return state;
  }
  if (snapshot) {
    return snapshotToSurfaceState(snapshot, { requireBoundPaths });
  }
  return createInitialSurfaceState();
}

/**
 * Thin native React 19 A2UI v1.0 Visual renderer:
 * validates wire envelopes & snapshots with generated Zod 3 schemas, resolves RFC 6901 @path
 * bindings, enforces parent/child and /computed/* constraints, runs local-first 60fps math sync
 * with debounced /api/finance/compute fallback, and stays compatible with Next.js 16 cacheComponents
 * and React 19 <Activity mode="hidden">.
 */
export function VisualRenderer({
  snapshot,
  envelopes,
  requireBoundPaths = true,
  interactive = true,
  localCalculator,
  remoteCompute,
  onInputChange,
  onAction,
}: VisualRendererProps) {
  const derivedState = useMemo(
    () => buildStateFromProps(snapshot, envelopes, requireBoundPaths),
    [snapshot, envelopes, requireBoundPaths],
  );

  const [override, setOverride] = useState<{
    base: VisualSurfaceState;
    state: VisualSurfaceState;
  }>({ base: derivedState, state: derivedState });

  const state = override.base === derivedState ? override.state : derivedState;
  const effectiveInteractive = interactive && state.mode !== "assessment";

  const handleComputedEntries = useCallback(
    (entries: DataModelEntry[]) => {
      setOverride((prev) => {
        const current = prev.base === derivedState ? prev.state : derivedState;
        return { base: derivedState, state: applyComputedEntries(current, entries) };
      });
    },
    [derivedState],
  );

  const { recompute, computeError } = useVisualMathSync({
    surfaceId: state.surfaceId,
    localCalculator: effectiveInteractive ? localCalculator : undefined,
    remoteCompute: effectiveInteractive ? remoteCompute : undefined,
    onComputedEntries: handleComputedEntries,
  });

  const handleInputChange = useCallback(
    (path: string, value: DataModelValue) => {
      if (!effectiveInteractive) return;
      const withInput = applyLocalInputChange(state, path, value);
      setOverride({ base: derivedState, state: withInput });
      const localEntries = recompute(withInput.dataModel);
      const finalState = localEntries
        ? applyComputedEntries(withInput, localEntries)
        : withInput;
      onInputChange?.(path, value, surfaceStateToSnapshot(finalState));
    },
    [derivedState, effectiveInteractive, onInputChange, recompute, state],
  );

  const handleEmitAction = useCallback(
    (componentId: string, actionName: string) => {
      if (!effectiveInteractive) return;
      const result = buildVisualAction(state, {
        componentId,
        actionName,
        sendDataModel: true,
      });
      if (result.ok) {
        onAction?.(result.action, surfaceStateToSnapshot(state));
      }
    },
    [effectiveInteractive, onAction, state],
  );

  if (state.errors.length > 0) {
    return (
      <VisualErrorCard
        code="VALIDATION_FAILED"
        surfaceId={state.surfaceId}
        details={state.errors}
      />
    );
  }

  if (state.deleted || !state.surfaceId) {
    return null;
  }
  if (!state.rootId) {
    if (state.components.size === 0) return null;
    return (
      <VisualErrorCard
        code="COMPOSITION_ERROR"
        surfaceId={state.surfaceId}
        details={["Surface root is missing or not a VisualStage."]}
      />
    );
  }

  const rootComponent = state.components.get(state.rootId);
  if (!rootComponent || rootComponent.component !== "VisualStage") {
    return (
      <VisualErrorCard
        code="COMPOSITION_ERROR"
        surfaceId={state.surfaceId}
        details={["Surface root is missing or not a VisualStage."]}
      />
    );
  }

  const stage: VisualStageSpec = rootComponent;
  const ctx: PrimitiveRenderContext = {
    surfaceId: state.surfaceId,
    mode: state.mode,
    dataModel: state.dataModel,
    interactive: effectiveInteractive,
    onInputChange: handleInputChange,
    onEmitAction: handleEmitAction,
  };

  return (
    <VisualRenderBoundary surfaceId={state.surfaceId}>
      <div className="space-y-2" data-visual-surface-id={state.surfaceId}>
        <VisualStage component={stage} interactive={effectiveInteractive}>
          {stage.children.map((childId) => {
            const child = state.components.get(childId);
            if (!child) return null;
            return renderChildPrimitive(child, ctx);
          })}
        </VisualStage>

        {computeError ? (
          <p
            role="alert"
            data-visual-compute-error={computeError}
            className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2 text-[13px] text-[var(--fin-risk-ink)]"
          >
            Numbers couldn&apos;t update just now. Try adjusting the control again.
          </p>
        ) : null}
      </div>
    </VisualRenderBoundary>
  );
}
