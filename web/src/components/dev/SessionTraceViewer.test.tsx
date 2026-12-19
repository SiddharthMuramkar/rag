import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type { DevCallsResponse, DevSessionTraceResponse } from "@/generated/api";
import { SessionTraceViewer } from "./SessionTraceViewer";

const MOCK_CALLS: DevCallsResponse = {
  model_calls: [
    {
      call_id: "mcall.demo1",
      call_site: "tutor",
      model_id: "offline/gpt-4o-mini",
      prompt_version: "tutor_v1",
      input_tokens: 120,
      output_tokens: 85,
      latency_ms: 14,
      first_attempt_valid: true,
      error: null,
      session_id: "session.1_1_three_statements",
      provider: null,
      reasoning_effort: null,
      cached_input_tokens: 0,
      ttft_ms: null,
      fallback_used: false,
      created_at: "2026-12-16T08:00:00Z",
    },
  ],
  retrieval_calls: [],
};

const MOCK_TRACE: DevSessionTraceResponse = {
  session_id: "session.1_1_three_statements",
  user_id: "offline-learner",
  progress: null,
  turns: [],
  model_calls: MOCK_CALLS.model_calls,
  retrieval_calls: [],
  widget_events: [],
  remediation_paths: [],
  mastery_evidence: [],
  timeline: [
    {
      timestamp: "2026-12-16T08:00:00Z",
      kind: "model_call",
      ref_id: "mcall.demo1",
      summary: "tutor · offline/gpt-4o-mini (tutor_v1) · valid_1st=True · ok",
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SessionTraceViewer (/dev/traces)", () => {
  it("loads chronological session timeline and SQL model_calls table", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/dev/calls")) {
        return new Response(JSON.stringify(MOCK_CALLS), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify(MOCK_TRACE), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
        <SessionTraceViewer />
      </DiversifiedAuthContext.Provider>,
    );

    const modelMatches = await screen.findAllByText(/offline\/gpt-4o-mini/);
    expect(modelMatches.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("tutor_v1")).toBeInTheDocument();
    expect(screen.getByText("mcall.demo1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    fireEvent.change(screen.getByLabelText("Session"), {
      target: { value: "session.3_3_wacc" },
    });
    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining("session.3_3_wacc/trace"),
        expect.anything(),
      );
    });
  });

  it("displays a visible alert when /api/dev/calls returns an error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("err", { status: 500 }));

    render(
      <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
        <SessionTraceViewer />
      </DiversifiedAuthContext.Provider>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/HTTP 500/i);
  });
});
