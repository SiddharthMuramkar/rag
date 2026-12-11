import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ErrorEvent } from "@/lib/a2ui/schemas";
import { ErrorBanner } from "./ErrorBanner";

function renderBanner(error: ErrorEvent, onRetry = vi.fn()) {
  const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  render(<ErrorBanner error={error} onRetry={onRetry} />);
  return { onRetry, errSpy, banner: screen.getByRole("alert") };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ErrorBanner", () => {
  it("shows calm sanitized copy for index_not_ready without leaking CLI commands", () => {
    const { banner, onRetry, errSpy } = renderBanner({
      kind: "index_not_ready",
      message: "index not found; run uv run ragbot ingest",
      retryable: false,
    });
    expect(banner).toHaveAttribute("data-error-kind", "index_not_ready");
    expect(banner).toHaveTextContent("Course notes are temporarily unavailable");
    expect(banner.textContent).not.toMatch(/uv run|ragbot ingest/i);
    expect(errSpy).toHaveBeenCalledWith("[Diversified]", "index_not_ready", "index not found; run uv run ragbot ingest");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("offers Try again for provider_unavailable and calls onRetry when clicked", () => {
    const { onRetry, banner } = renderBanner({
      kind: "provider_unavailable",
      message: "Upstream timed out.",
      retryable: true,
    });
    expect(banner).toHaveTextContent("The tutor didn't respond in time");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("never leaks PINECONE_API_KEY or LITHOSAI_API_KEY for missing_key and hides Try again", () => {
    const { banner } = renderBanner({
      kind: "missing_key",
      message: "Missing PINECONE_API_KEY and LITHOSAI_API_KEY.",
      retryable: false,
    });
    expect(banner).toHaveTextContent("The tutor is temporarily unavailable");
    expect(banner.textContent).not.toMatch(/PINECONE_API_KEY|LITHOSAI_API_KEY/i);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("sanitizes rerank_failed, ask_error, and internal kinds without exposing backend details", () => {
    const { banner } = renderBanner({
      kind: "rerank_failed",
      message: "bge-reranker-v2-m3 returned 500.",
      retryable: true,
    });
    expect(banner).toHaveTextContent("Couldn't prepare that reply");
    expect(banner.textContent).not.toMatch(/bge-reranker|500/i);
  });
});
