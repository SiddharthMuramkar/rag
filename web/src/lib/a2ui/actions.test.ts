import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTION_ENDPOINT, buildActionEnvelope, postActionEnvelope } from "./actions";

describe("a2ui actions", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds a v1.0 action envelope with an ISO timestamp", () => {
    const envelope = buildActionEnvelope({
      name: "inspect_chunk",
      surfaceId: "surf_1",
      sourceComponentId: "src_1",
      context: { chunkId: "chunk-1" },
    });
    expect(envelope.version).toBe("1.0");
    expect(envelope.action.name).toBe("inspect_chunk");
    expect(envelope.action.surfaceId).toBe("surf_1");
    expect(envelope.action.sourceComponentId).toBe("src_1");
    expect(envelope.action.context).toEqual({ chunkId: "chunk-1" });
    expect(Number.isNaN(Date.parse(envelope.action.timestamp))).toBe(false);
  });

  it("posts the envelope and returns a validated ActionResponse", async () => {
    const payload = {
      messages: [],
      follow_up_question: "Explain WACC.",
      filter: null,
    };
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    const envelope = buildActionEnvelope({
      name: "ask_scenario_followup",
      surfaceId: "surf_1",
      sourceComponentId: "calc_1",
      context: { question: "Explain WACC." },
    });

    const result = await postActionEnvelope(envelope);
    expect(result.messages).toEqual([]);
    expect(result.follow_up_question).toBe("Explain WACC.");
    expect(fetchSpy).toHaveBeenCalledWith(
      ACTION_ENDPOINT,
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("throws a clear error on non-2xx responses", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("boom", { status: 503 }));
    const envelope = buildActionEnvelope({
      name: "inspect_chunk",
      surfaceId: "surf_1",
      sourceComponentId: "src_1",
      context: { chunkId: "chunk-1" },
    });

    await expect(postActionEnvelope(envelope)).rejects.toThrow("Action request failed (503).");
  });

  it("throws a clear error when the response body is malformed", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ nope: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const envelope = buildActionEnvelope({
      name: "inspect_chunk",
      surfaceId: "surf_1",
      sourceComponentId: "src_1",
      context: { chunkId: "chunk-1" },
    });

    await expect(postActionEnvelope(envelope)).rejects.toThrow("Action response was malformed.");
  });
});
