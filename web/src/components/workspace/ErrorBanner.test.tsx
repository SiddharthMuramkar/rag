import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ErrorBanner } from "./ErrorBanner";
import type { ErrorEvent } from "@/lib/a2ui/schemas";

function renderBanner(error: ErrorEvent, onRetry = vi.fn()) {
  render(<ErrorBanner error={error} onRetry={onRetry} />);
  return { onRetry, banner: screen.getByRole("alert") };
}

describe("ErrorBanner", () => {
  it("tells the owner to run the ingest step for index_not_ready, without a Retry button", () => {
    const { banner } = renderBanner({
      kind: "index_not_ready",
      message: "index not found",
      retryable: false,
    });
    expect(banner).toHaveAttribute("data-error-kind", "index_not_ready");
    expect(banner).toHaveTextContent("not built yet");
    expect(banner).toHaveTextContent("uv run ragbot ingest");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("offers Retry for provider_unavailable and calls onRetry when clicked", () => {
    const { onRetry, banner } = renderBanner({
      kind: "provider_unavailable",
      message: "Upstream timed out.",
      retryable: true,
    });
    expect(banner).toHaveTextContent("did not respond");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("names only the missing env var for missing_key and never prints a value", () => {
    const { banner } = renderBanner({
      kind: "missing_key",
      message: "PINECONE_API_KEY is not set on the server.",
      retryable: false,
    });
    expect(banner).toHaveTextContent("PINECONE_API_KEY");
    expect(banner).not.toHaveTextContent("LITHOSAI_API_KEY");
    expect(banner).toHaveTextContent("then restart the server");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("names both keys when the message mentions both", () => {
    const { banner } = renderBanner({
      kind: "missing_key",
      message: "Missing PINECONE_API_KEY and LITHOSAI_API_KEY.",
      retryable: false,
    });
    expect(banner).toHaveTextContent("PINECONE_API_KEY and LITHOSAI_API_KEY");
  });

  it("shows the server message for generic kinds", () => {
    const { banner } = renderBanner({
      kind: "rerank_failed",
      message: "Reranker returned 500.",
      retryable: true,
    });
    expect(banner).toHaveTextContent("Reranking failed");
    expect(banner).toHaveTextContent("Reranker returned 500.");
  });
});
