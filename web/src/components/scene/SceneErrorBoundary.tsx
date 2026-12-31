"use client";

import { Component, type ReactNode } from "react";

export interface SceneErrorBoundaryProps {
  children?: ReactNode;
  /** Change to clear an error when switching scenes or widgets. */
  resetKey?: string | number;
  /** Plain-language message shown when a widget cannot be drawn. */
  message?: string;
  /** Callback for the recovery button (e.g. switch back to the lesson widget). */
  onReturn?: () => void;
  /** Optional custom button label; defaults to "Return to lesson widget". */
  returnLabel?: string;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

export class SceneErrorBoundary extends Component<SceneErrorBoundaryProps, SceneErrorBoundaryState> {
  state: SceneErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Keep failures silent in learner UI; never expose stack traces.
  }

  componentDidUpdate(prevProps: SceneErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private readonly handleReturn = (): void => {
    this.setState({ hasError: false });
    this.props.onReturn?.();
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    const message = this.props.message ?? "This interactive widget could not be displayed right now.";
    const label = this.props.returnLabel ?? "Return to lesson widget";
    return (
      <div className="scene scene-fallback" role="status">
        <p className="scene-fallback-msg">{message}</p>
        <button type="button" className="scene-fallback-btn" onClick={this.handleReturn}>
          {label}
        </button>
      </div>
    );
  }
}
